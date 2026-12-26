"use server";
import {
  InstallUserSchema,
  InstallUserSchemaType,
  InviteCodeSignupInput,
  InviteCodeSignupSchema,
  InviteSignupSchema,
  InviteSignupSchemaType,
} from "@/features/auth/schemas";
import { getAuth } from "@/lib/auth";
import { BACKEND_API_URL } from "@/lib/backend-url";
import { getFrontendServerConfig } from "@/lib/server-config";
import { headers } from "next/headers";
import { isAPIError } from "better-auth/api";
import {
  checkInvite,
  checkInviteCode,
  redeemInvite,
  redeemInviteCode,
  UNREACHABLE,
} from "./invites";
import { countAdmins, countUsers } from "./session";
import { clientIpKey } from "@/lib/rate-limit";
import {
  installLimiter,
  inviteAddressLimiter,
  inviteCodeFailures,
  inviteTokenLimiter,
} from "./signup-limit";
import { errorDetail } from "@/lib/utils";

const TOO_MANY_SIGNUPS =
  "Too many sign-up attempts. Try again in a few minutes.";
const TOO_MANY_FAILED_SIGNUPS =
  "Too many failed sign-ups. Try again in 15 minutes.";

export type InstallResult = { ok: true } | { ok: false; error: string };

/**
 * Create the first administrator account (the install form).
 *
 * Results are returned rather than thrown because production builds hide
 * server action error messages: a thrown "Invalid admin key" reaches the
 * browser as minified React error 441 (US-139.1).
 */
export const installApp = async (
  data: InstallUserSchemaType,
): Promise<InstallResult> => {
  const parsed = InstallUserSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the form",
    };
  }
  const headerList = await headers();
  if (!installLimiter.attempt(clientIpKey(headerList.get("x-forwarded-for")))) {
    return { ok: false, error: TOO_MANY_SIGNUPS };
  }

  const existingUsers = await countUsers();
  if (existingUsers > 0) {
    return { ok: false, error: "Application is already installed" };
  }

  let user;
  try {
    user = await getAuth().api.signUpEmail({
      headers: headerList,
      body: { ...parsed.data },
      query: { adminKey: parsed.data.adminKey, install: true },
    });
  } catch (error: unknown) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Couldn't create the administrator account",
    };
  }

  const provisioned = await provisionBackendUser(user);
  if (!provisioned.ok) {
    try {
      const context = await getAuth().$context;
      await context.internalAdapter.deleteUser(user.user.id);
    } catch {
      // Best-effort rollback so failed backend provisioning does not brick install
    }
  }
  return provisioned;
};

/** Creates the backend's copy of a new account; the caller rolls back on failure. */
async function provisionBackendUser(user: {
  token: string | null;
  user: { id: string; name: string; email: string };
}): Promise<InstallResult> {
  let result;
  try {
    result = await fetch(`${BACKEND_API_URL}/users/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        user_id: user.user.id,
        name: user.user.name,
        email: user.user.email,
        system_key: getFrontendServerConfig().systemKey,
      }),
    });
  } catch {
    return {
      ok: false,
      error: "Couldn't reach Asterism. Try again in a moment.",
    };
  }
  if (result.ok) return { ok: true };
  let detail = "Failed to provision user in backend";
  try {
    detail = errorDetail(await result.json(), detail);
  } catch {
    // Ignore JSON parse errors on non-JSON failure responses
  }
  return { ok: false, error: detail };
}

export type InviteSignupResult =
  { ok: true; className: string } | { ok: false; error: string };

/**
 * Create an ordinary account through a single-use class invite.
 *
 * The account is created first and then provisioned by claiming the invite;
 * if the claim fails (used, expired, revoked, or lost a race) the account is
 * deleted again. Results are returned rather than thrown because production
 * builds hide server action error messages.
 */
export const signUpWithInvite = async (
  data: InviteSignupSchemaType,
): Promise<InviteSignupResult> => {
  const parsed = InviteSignupSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the form",
    };
  }
  const headerList = await headers();
  if (
    !inviteAddressLimiter.attempt(
      clientIpKey(headerList.get("x-forwarded-for")),
    ) ||
    !inviteTokenLimiter.attempt(parsed.data.token)
  ) {
    return { ok: false, error: TOO_MANY_SIGNUPS };
  }
  // Invites only work once an administrator has set Asterism up.
  if ((await countAdmins()) === 0) {
    return { ok: false, error: "Asterism hasn't been set up yet." };
  }
  const { token, name, email, password } = parsed.data;
  const check = await checkInvite(token);
  if (!check.ok) return check;

  const created = await createInvitedAccount({
    headers: headerList,
    account: { name, email, password },
    invite: token,
    redeem: async (user) => {
      try {
        return await redeemInvite(user, token);
      } catch {
        return { ok: false as const, error: UNREACHABLE };
      }
    },
  });
  if (!created.ok) return { ok: false, error: created.error };
  return { ok: true, className: created.redeemed.preview.class_name };
};

/**
 * Create the sign-in account, then claim its invite with `redeem`; if the
 * claim fails the account is deleted again. The system key makes Better Auth
 * accept the sign-up, always as an ordinary user.
 */
async function createInvitedAccount<T extends { ok: boolean }>({
  headers: requestHeaders,
  account,
  invite,
  redeem,
}: {
  headers: Headers;
  account: { name: string; email: string; password: string };
  invite: string;
  redeem: (user: { id: string; name: string; email: string }) => Promise<T>;
}): Promise<
  | { ok: true; redeemed: Extract<T, { ok: true }> }
  | Extract<T, { ok: false }>
  | { ok: false; error: string; refused: boolean }
> {
  let user;
  try {
    user = await getAuth().api.signUpEmail({
      headers: requestHeaders,
      body: account,
      query: {
        inviteToken: invite,
        systemKey: getFrontendServerConfig().systemKey,
      },
    });
  } catch (error: unknown) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Couldn't create the account",
      // Such as an email already in use; anything else is a fault of ours.
      refused: isAPIError(error) && error.statusCode < 500,
    };
  }

  const redeemed = await redeem(user.user);
  if (redeemed.ok) {
    return { ok: true, redeemed: redeemed as Extract<T, { ok: true }> };
  }
  try {
    const context = await getAuth().$context;
    await context.internalAdapter.deleteUser(user.user.id);
  } catch {
    // Best effort: the claim failed, so the account was never provisioned.
  }
  return redeemed as Extract<T, { ok: false }>;
}

export type InviteCodeSignupResult =
  { ok: true } | { ok: false; error: string };

/**
 * Create an account with an administrator's invite code (ADR-0087).
 *
 * Refused attempts count toward the address's timeout; form mistakes, outages
 * and successful sign-ups don't.
 */
export const signUpWithInviteCode = async (
  data: InviteCodeSignupInput,
): Promise<InviteCodeSignupResult> => {
  const parsed = InviteCodeSignupSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the form",
    };
  }
  const headerList = await headers();
  if ((await countAdmins()) === 0) {
    return { ok: false, error: "Asterism hasn't been set up yet." };
  }
  if (await getAuth().api.getSession({ headers: headerList })) {
    return {
      ok: false,
      error: "You're already signed in. Sign out to create another account.",
    };
  }
  const attempt = await inviteCodeFailures.begin(
    clientIpKey(headerList.get("x-forwarded-for")),
  );
  if (!attempt) return { ok: false, error: TOO_MANY_FAILED_SIGNUPS };

  let failed = false;
  try {
    const { code, name, email, password } = parsed.data;
    const check = await checkInviteCode(code);
    const result = check.ok
      ? await createInvitedAccount({
          headers: headerList,
          account: { name, email, password },
          invite: code,
          redeem: (user) => redeemInviteCode(user, code),
        })
      : check;
    if (result.ok) return { ok: true };
    failed = result.refused;
    return { ok: false, error: result.error };
  } finally {
    attempt.settle(failed);
  }
};
