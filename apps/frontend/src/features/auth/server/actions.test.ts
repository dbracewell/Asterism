import { beforeEach, describe, expect, it, vi } from "vitest";
import { BaseUserSchema } from "@/features/auth/schemas";
import { decideSignupRole, hashMatch } from "@/lib/auth-core";
import { installApp, signUpWithInvite, signUpWithInviteCode } from "./actions";
import { APIError } from "better-auth/api";
import { INVALID_INVITE, INVALID_INVITE_CODE, UNREACHABLE } from "./invites";
import { clearSignupLimits, inviteTokenLimiter } from "./signup-limit";

const { countMock, deleteUserMock, getSessionMock, signUpEmailMock } =
  vi.hoisted(() => ({
    countMock: vi.fn(),
    deleteUserMock: vi.fn(),
    getSessionMock: vi.fn(),
    signUpEmailMock: vi.fn(),
  }));

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/api-server", () => ({
  getApiClient: vi.fn(),
}));

vi.mock("@/lib/server-config", () => ({
  getFrontendServerConfig: () => ({
    systemKey: "test-system-key",
  }),
}));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    api: {
      signUpEmail: signUpEmailMock,
      getSession: getSessionMock,
    },
    $context: Promise.resolve({
      adapter: {
        count: countMock,
      },
      internalAdapter: {
        deleteUser: deleteUserMock,
      },
    }),
  }),
}));

describe("BaseUserSchema password validation", () => {
  it("rejects all-lowercase and all-uppercase passwords", () => {
    expect(
      BaseUserSchema.safeParse({
        name: "User",
        email: "user@example.test",
        password: "alllowercase123!",
      }).success,
    ).toBe(false);

    expect(
      BaseUserSchema.safeParse({
        name: "User",
        email: "user@example.test",
        password: "ALLUPPERCASE123!",
      }).success,
    ).toBe(false);

    expect(
      BaseUserSchema.safeParse({
        name: "User",
        email: "user@example.test",
        password: "MixedCase123!",
      }).success,
    ).toBe(true);
  });
});

describe("hashMatch", () => {
  it("rejects empty passphrases and mismatched candidates", () => {
    expect(hashMatch("", "")).toBe(false);
    expect(hashMatch("", "valid-passphrase")).toBe(false);
    expect(hashMatch("valid-passphrase", "")).toBe(false);
    expect(hashMatch(undefined, "valid-passphrase")).toBe(false);
    expect(hashMatch("wrong", "valid-passphrase")).toBe(false);
  });

  it("accepts matching non-empty passphrases", () => {
    expect(hashMatch("valid-passphrase", "valid-passphrase")).toBe(true);
  });
});

describe("installApp", () => {
  const validPayload = {
    name: "Admin User",
    email: "admin@example.test",
    password: "ValidPassword123!",
    adminKey: "secret-passphrase",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    clearSignupLimits();
  });

  it("limits install attempts from one address", async () => {
    countMock.mockResolvedValue(1);
    for (let attempt = 0; attempt < 10; attempt++) {
      await expect(installApp(validPayload)).resolves.toEqual({
        ok: false,
        error: "Application is already installed",
      });
    }
    await expect(installApp(validPayload)).resolves.toEqual({
      ok: false,
      error: "Too many sign-up attempts. Try again in a few minutes.",
    });
    expect(countMock).toHaveBeenCalledTimes(10);
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });

  it("rejects installation when at least one user already exists", async () => {
    countMock.mockResolvedValueOnce(1);

    await expect(installApp(validPayload)).resolves.toEqual({
      ok: false,
      error: "Application is already installed",
    });
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });

  // Production builds hide thrown server action messages (React #441), so
  // every failure the form shows must come back as a result (US-139.1).
  it("returns a wrong admin key as a result instead of throwing", async () => {
    countMock.mockResolvedValueOnce(0);
    signUpEmailMock.mockRejectedValueOnce(new Error("Invalid admin key"));

    await expect(installApp(validPayload)).resolves.toEqual({
      ok: false,
      error: "Invalid admin key",
    });
  });

  it("returns the first validation message, not the whole issue list", async () => {
    const result = await installApp({ ...validPayload, email: "not-an-email" });
    expect(result.ok).toBe(false);
    // Zod's error.message is a JSON dump of every issue.
    expect(result.ok ? "" : result.error).not.toMatch(/^\[/);
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });

  it("rolls back and returns a result when the backend can't be reached", async () => {
    countMock.mockResolvedValueOnce(0);
    signUpEmailMock.mockResolvedValueOnce({
      token: "jwt-token",
      user: { id: "user-123" },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")),
    );

    await expect(installApp(validPayload)).resolves.toEqual({
      ok: false,
      error: "Couldn't reach Asterism. Try again in a moment.",
    });
    expect(deleteUserMock).toHaveBeenCalledWith("user-123");
  });

  it("provisions the backend user with their name and email", async () => {
    countMock.mockResolvedValueOnce(0);
    signUpEmailMock.mockResolvedValueOnce({
      token: "jwt-token",
      user: { id: "user-123", name: "Admin", email: "admin@example.test" },
    });
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await expect(installApp(validPayload)).resolves.toEqual({ ok: true });
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      user_id: "user-123",
      name: "Admin",
      email: "admin@example.test",
      system_key: "test-system-key",
    });
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  it("rolls back the BetterAuth user when backend provisioning fails", async () => {
    countMock.mockResolvedValueOnce(0);
    signUpEmailMock.mockResolvedValueOnce({
      token: "jwt-token",
      user: { id: "user-123" },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({ detail: "Backend database unavailable" }),
      }),
    );

    await expect(installApp(validPayload)).resolves.toEqual({
      ok: false,
      error: "Backend database unavailable",
    });
    expect(deleteUserMock).toHaveBeenCalledWith("user-123");
  });
});

describe("decideSignupRole", () => {
  const base = {
    query: {},
    sessionRole: undefined,
    requestedRole: undefined,
    adminPassphrase: "admin-pass",
    systemKey: "system-key",
    installed: false,
  };

  it("needs the admin key or a signed-in admin", () => {
    expect(() => decideSignupRole(base)).toThrow("Invalid admin key");
    // Better Auth's sign-up passes only an APIError's message through.
    expect(() => decideSignupRole(base)).toThrow(
      expect.objectContaining({ status: "FORBIDDEN" }),
    );
    expect(
      decideSignupRole({ ...base, query: { adminKey: "admin-pass" } }),
    ).toBe("admin");
    expect(decideSignupRole({ ...base, sessionRole: "admin" })).toBe("user");
    expect(
      decideSignupRole({
        ...base,
        sessionRole: "admin",
        requestedRole: "admin",
      }),
    ).toBe("admin");
  });

  it("needs the system key with the admin key once installed", () => {
    const installed = { ...base, installed: true };
    expect(() =>
      decideSignupRole({ ...installed, query: { adminKey: "admin-pass" } }),
    ).toThrow("Invalid admin key");
    expect(() =>
      decideSignupRole({
        ...installed,
        query: { adminKey: "admin-pass", systemKey: "guess" },
      }),
    ).toThrow("Invalid admin key");
    expect(
      decideSignupRole({
        ...installed,
        query: { adminKey: "admin-pass", systemKey: "system-key" },
      }),
    ).toBe("admin");
    expect(
      decideSignupRole({
        ...installed,
        query: {
          adminKey: "admin-pass",
          systemKey: "system-key",
          role: "user",
        },
      }),
    ).toBe("user");
    // A signed-in administrator still needs no key.
    expect(decideSignupRole({ ...installed, sessionRole: "admin" })).toBe(
      "user",
    );
  });

  it("makes invite signups ordinary users, and only with the system key", () => {
    expect(
      decideSignupRole({
        ...base,
        query: { inviteToken: "t", systemKey: "system-key", role: "admin" },
        requestedRole: "admin",
      }),
    ).toBe("user");
    expect(() =>
      decideSignupRole({
        ...base,
        query: { inviteToken: "t", systemKey: "guess" },
      }),
    ).toThrow("Invalid admin key");
  });
});

describe("signUpWithInvite", () => {
  const payload = {
    token: "invite-token",
    name: "Student",
    email: "student@example.test",
    password: "ValidPassword123!",
  };
  const ok = (body: unknown) => ({
    ok: true,
    status: 200,
    json: async () => body,
  });
  const refused = { ok: false, status: 400, json: async () => ({}) };
  const preview = { class_name: "Biology", educator_name: "Dr T" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    clearSignupLimits();
    countMock.mockResolvedValue(1);
  });

  it("creates an ordinary account and claims the invite", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok(preview))
      .mockResolvedValueOnce(ok(preview));
    vi.stubGlobal("fetch", fetchMock);
    signUpEmailMock.mockResolvedValueOnce({
      user: {
        id: "new-user",
        name: "Student",
        email: "student@example.test",
      },
    });

    await expect(signUpWithInvite(payload)).resolves.toEqual({
      ok: true,
      className: "Biology",
    });
    expect(signUpEmailMock.mock.calls[0]?.[0].query).toEqual({
      inviteToken: "invite-token",
      systemKey: "test-system-key",
    });
    const redeemBody = JSON.parse(fetchMock.mock.calls[1]?.[1].body);
    expect(redeemBody).toEqual({
      token: "invite-token",
      user_id: "new-user",
      display_name: "Student",
      email: "student@example.test",
      system_key: "test-system-key",
    });
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  it("refuses before setup without creating an account", async () => {
    countMock.mockResolvedValueOnce(0);
    vi.stubGlobal("fetch", vi.fn());
    await expect(signUpWithInvite(payload)).resolves.toEqual({
      ok: false,
      error: "Asterism hasn't been set up yet.",
    });
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });

  it("refuses an unusable invite without creating an account", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(refused));
    await expect(signUpWithInvite(payload)).resolves.toEqual({
      ok: false,
      error: INVALID_INVITE,
    });
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });

  it("deletes the new account when the claim fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(ok(preview)).mockResolvedValueOnce(refused),
    );
    signUpEmailMock.mockResolvedValueOnce({
      user: { id: "loser", name: "Student", email: "student@example.test" },
    });
    await expect(signUpWithInvite(payload)).resolves.toEqual({
      ok: false,
      error: INVALID_INVITE,
    });
    expect(deleteUserMock).toHaveBeenCalledWith("loser");
  });

  it("lets a class of 30 on one network join, then limits the address", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(refused));
    for (let student = 0; student < 60; student++) {
      await expect(
        signUpWithInvite({ ...payload, token: `invite-${student}` }),
      ).resolves.toEqual({ ok: false, error: INVALID_INVITE });
    }
    await expect(
      signUpWithInvite({ ...payload, token: "invite-61" }),
    ).resolves.toEqual({
      ok: false,
      error: "Too many sign-up attempts. Try again in a few minutes.",
    });
  });

  it("limits attempts on one invite", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(refused));
    for (let attempt = 0; attempt < 5; attempt++) {
      await signUpWithInvite(payload);
    }
    await expect(signUpWithInvite(payload)).resolves.toEqual({
      ok: false,
      error: "Too many sign-up attempts. Try again in a few minutes.",
    });
    // Another student's invite from the same network still works.
    expect(inviteTokenLimiter.attempt("another-invite")).toBe(true);
  });
});

describe("signUpWithInviteCode", () => {
  const payload = {
    code: "abcd-efgh jkmn-2345",
    name: "Ed",
    email: "ed@example.test",
    password: "ValidPassword123!",
  };
  const user = { id: "new-user", name: "Ed", email: "ed@example.test" };
  const done = { ok: true, status: 204 };
  const refused = { ok: false, status: 400 };
  const down = { ok: false, status: 503 };
  const BLOCKED = {
    ok: false,
    error: "Too many failed sign-ups. Try again in 15 minutes.",
  };
  const backend = (...responses: unknown[]) => {
    const fetchMock = vi.fn();
    for (const response of responses) fetchMock.mockResolvedValueOnce(response);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const fail = async (times: number) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(refused));
    for (let n = 0; n < times; n++) {
      await expect(signUpWithInviteCode(payload)).resolves.toEqual({
        ok: false,
        error: INVALID_INVITE_CODE,
      });
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    signUpEmailMock.mockReset();
    getSessionMock.mockReset().mockResolvedValue(null);
    clearSignupLimits();
    countMock.mockResolvedValue(1);
  });

  it("checks the code, creates the account and claims the code", async () => {
    const fetchMock = backend(done, done);
    signUpEmailMock.mockResolvedValueOnce({ user });
    await expect(signUpWithInviteCode(payload)).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/account-invites\/check$/);
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1].body)).toEqual({
      code: "ABCDEFGHJKMN2345",
      user_id: "new-user",
      display_name: "Ed",
      email: "ed@example.test",
      system_key: "test-system-key",
    });
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  it("deletes the new account when the claim is refused or can't be made", async () => {
    signUpEmailMock.mockResolvedValue({ user });
    backend(done, refused);
    await expect(signUpWithInviteCode(payload)).resolves.toEqual({
      ok: false,
      error: INVALID_INVITE_CODE,
    });
    backend(done, down);
    await expect(signUpWithInviteCode(payload)).resolves.toEqual({
      ok: false,
      error: UNREACHABLE,
    });
    expect(deleteUserMock).toHaveBeenCalledTimes(2);
  });

  it("refuses before setup and while signed in", async () => {
    const fetchMock = backend();
    countMock.mockResolvedValueOnce(0);
    expect((await signUpWithInviteCode(payload)).ok).toBe(false);
    getSessionMock.mockResolvedValueOnce({ user });
    expect((await signUpWithInviteCode(payload)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });

  it("blocks an address after 10 failures, even with a valid code", async () => {
    await fail(10);
    const fetchMock = backend(done, done);
    await expect(signUpWithInviteCode(payload)).resolves.toEqual(BLOCKED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts an email already in use", async () => {
    await fail(9);
    backend(done);
    signUpEmailMock.mockRejectedValueOnce(
      new APIError("UNPROCESSABLE_ENTITY", { message: "User already exists." }),
    );
    await expect(signUpWithInviteCode(payload)).resolves.toEqual({
      ok: false,
      error: "User already exists.",
    });
    await expect(signUpWithInviteCode(payload)).resolves.toEqual(BLOCKED);
  });

  it("doesn't count form mistakes, outages or successful sign-ups", async () => {
    await fail(9);
    await signUpWithInviteCode({ ...payload, code: "short" });
    await signUpWithInviteCode({ ...payload, password: "weak" });
    backend(down);
    await signUpWithInviteCode(payload);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError()));
    await signUpWithInviteCode(payload);
    backend(done);
    signUpEmailMock.mockRejectedValueOnce(new Error("disk full"));
    await signUpWithInviteCode(payload);
    backend(done, done);
    signUpEmailMock.mockResolvedValueOnce({ user });
    await expect(signUpWithInviteCode(payload)).resolves.toEqual({ ok: true });
    await fail(1);
    await expect(signUpWithInviteCode(payload)).resolves.toEqual(BLOCKED);
  });

  it("lets only 10 of many parallel guesses reach the backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue(refused);
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all(
      Array.from({ length: 40 }, () => signUpWithInviteCode(payload)),
    );
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it("leaves class invites and setup working while blocked", async () => {
    await fail(10);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(refused));
    await expect(
      signUpWithInvite({ ...payload, token: "class-token" }),
    ).resolves.toEqual({ ok: false, error: INVALID_INVITE });
    await expect(
      installApp({ ...payload, adminKey: "secret" }),
    ).resolves.toEqual({
      ok: false,
      error: "Application is already installed",
    });
  });
});
