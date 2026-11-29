import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it, vi } from "vitest";

// US-135.2: Next loads auth-core once per server bundle. Every copy must use
// the same Better Auth, or two copies' transactions overlap on the shared
// connection ("cannot start a transaction within a transaction").
const directory = mkdtempSync(join(tmpdir(), "asterism-bundles-"));
const SYSTEM_KEY = "bundles-test-system-key-000000000000";
const PASSPHRASE = "bundles-test-admin-passphrase";

vi.mock("./server-config-core", () => ({
  getFrontendServerConfig: () => ({
    profile: "test",
    publicUrl: "https://asterism.example",
    betterAuthSecret: "bundles-test-secret-00000000000000000",
    systemKey: SYSTEM_KEY,
    adminPassphrase: PASSPHRASE,
    authDbPath: join(directory, "users.db"),
  }),
}));

afterAll(() => rmSync(directory, { recursive: true, force: true }));

async function loadBundle() {
  vi.resetModules();
  const { getAuth } = await import("./auth-core");
  return getAuth();
}

it("shares one Better Auth between module copies, so concurrent sign-ups don't collide", async () => {
  const routes = await loadBundle();
  const actions = await loadBundle();
  expect(actions).toBe(routes);
  await (await routes.$context).runMigrations();
  const signUp = (auth: typeof routes, n: number) =>
    auth.handler(
      new Request(
        `https://asterism.example/api/auth/sign-up/email?${new URLSearchParams({ adminKey: PASSPHRASE, systemKey: SYSTEM_KEY, role: "user" })}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://asterism.example",
          },
          body: JSON.stringify({
            name: `Person ${n}`,
            email: `person-${n}@example.test`,
            password: "Orbital-283!",
          }),
        },
      ),
    );
  const responses = await Promise.all(
    Array.from({ length: 12 }, (_, n) => signUp(n % 2 ? routes : actions, n)),
  );
  expect(responses.map((response) => response.status)).toEqual(
    Array(12).fill(200),
  );
});
