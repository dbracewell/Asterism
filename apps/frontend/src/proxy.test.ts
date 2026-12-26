// Next 16.2 still exports this helper under its pre-Proxy name.
import { unstable_doesMiddlewareMatch as unstable_doesProxyMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: vi.fn(async () => null),
    },
  }),
}));

vi.mock("@/lib/server-config-core", () => ({
  getFrontendServerConfig: () => ({
    publicUrl: "http://localhost:3000",
  }),
}));

it.each([
  "/api/py",
  "/api/py/settings/user",
  "/api/py/chat/stream/test?token=test",
])("leaves backend authentication to FastAPI for %s", (url) =>
  expect(unstable_doesProxyMatch({ config, nextConfig: {}, url })).toBe(false),
);

it.each(["/", "/settings", "/api/pyramid"])("still guards %s", (url) => {
  expect(unstable_doesProxyMatch({ config, nextConfig: {}, url })).toBe(true);
});

it("ignores spoofed x-forwarded-host headers when building sign-in redirects", async () => {
  const req = new NextRequest("http://localhost:3000/settings", {
    headers: {
      "x-forwarded-proto": "https",
      "x-forwarded-host": "evil.example",
    },
  });
  const res = await proxy(req);
  expect(res.headers.get("location")).toBe(
    "http://localhost:3000/sign-in?redirect=%2Fsettings",
  );
});

it("lets signed-out visitors open an invite link, and nothing below it", async () => {
  const open = await proxy(
    new NextRequest("http://localhost:3000/invite/abc_DEF-123"),
  );
  expect(open.headers.get("location")).toBeNull();
  for (const path of ["/invite", "/invite/abc/extra"]) {
    const guarded = await proxy(
      new NextRequest(`http://localhost:3000${path}`),
    );
    expect(guarded.headers.get("location")).toContain("/sign-in");
  }
});

it("keeps the query string in the sign-in redirect", async () => {
  const res = await proxy(
    new NextRequest("http://localhost:3000/chat/abc?tab=files&q=a%20b"),
  );
  const location = new URL(res.headers.get("location")!);
  expect(location.pathname).toBe("/sign-in");
  expect(location.searchParams.get("redirect")).toBe(
    "/chat/abc?tab=files&q=a%20b",
  );
});

it("serves the sign-in page signed out, under the page CSP", async () => {
  for (const url of ["/sign-in", "/sign-in?redirect=%2Fsettings"]) {
    expect(unstable_doesProxyMatch({ config, nextConfig: {}, url })).toBe(true);
    const response = await proxy(
      new NextRequest(`http://localhost:3000${url}`),
    );
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
  }
});

function nonceOf(policy: string | null) {
  return /'nonce-([^']+)'/.exec(policy ?? "")?.[1];
}

it("gives each page a fresh nonce and hands the policy to the renderer", async () => {
  const first = await proxy(new NextRequest("http://localhost:3000/sign-in"));
  const second = await proxy(new NextRequest("http://localhost:3000/sign-in"));
  const policy = first.headers.get("content-security-policy");
  expect(nonceOf(policy)).toMatch(/^[A-Za-z0-9+/]{40,}={0,2}$/);
  expect(nonceOf(policy)).not.toBe(
    nonceOf(second.headers.get("content-security-policy")),
  );
  expect(policy).toContain("'strict-dynamic'");
  expect(first.headers.get("x-frame-options")).toBe("DENY");
  // Next.js reads the nonce from the forwarded request's CSP header.
  expect(
    first.headers.get("x-middleware-request-content-security-policy"),
  ).toBe(policy);
});

it("leaves static files, including the canvas preview frame, to their own headers", () => {
  for (const url of ["/canvas-preview.html", "/sse-worker.js", "/icon.svg"]) {
    expect(unstable_doesProxyMatch({ config, nextConfig: {}, url })).toBe(
      false,
    );
  }
});

it("lets signed-out visitors open a password reset link, and nothing below it", async () => {
  const open = await proxy(
    new NextRequest("http://localhost:3000/reset-password?token=abc_DEF-123"),
  );
  expect(open.headers.get("location")).toBeNull();
  const guarded = await proxy(
    new NextRequest("http://localhost:3000/reset-password/extra"),
  );
  expect(guarded.headers.get("location")).toContain("/sign-in");
});

it("lets signed-out visitors open the invite code page, and nothing below it", async () => {
  const open = await proxy(new NextRequest("http://localhost:3000/sign-up"));
  expect(open.headers.get("location")).toBeNull();
  const guarded = await proxy(
    new NextRequest("http://localhost:3000/sign-up/extra"),
  );
  expect(guarded.headers.get("location")).toContain("/sign-in");
});
