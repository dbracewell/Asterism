"use server";
import {
  InstallUserSchema,
  InstallUserSchemaType,
  InviteSignupSchema,
  InviteSignupSchemaType,
} from "@/features/auth/schemas";
import { getAuth } from "@/lib/auth";
import { BACKEND_API_URL } from "@/lib/backend-url";
import { getFrontendServerConfig } from "@/lib/server-config";
import { headers } from "next/headers";
import { checkInvite, redeemInvite } from "./invites";
import { countAdmins, countUsers } from "./session";
import { clientIpKey } from "@/lib/rate-limit";
import {
  installLimiter,
  inviteAddressLimiter,
  inviteTokenLimiter,
} from "./signup-limit";
import { errorDetail } from "@/lib/utils";

const TOO_MANY_SIGNUPS =
  "Too many sign-up attempts. Try again in a few minutes.";

export type InstallResult = { ok: true } | { ok: false; error: string };

/**
 * Create the first administrator account (the install form).
 *
 * Results are returned rather than thrown because production builds hide
 * server action error messages: a thrown "Invalid admin key" reaches the
 * browser as minified React error #441 (US-139.1).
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

  let user;
  try {
    user = await getAuth().api.signUpEmail({
      headers: headerList,
      body: { name, email, password },
      query: {
        inviteToken: token,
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
    };
  }

  let redeemed;
  try {
    redeemed = await redeemInvite(user.user, token);
  } catch {
    redeemed = {
      ok: false as const,
      error: "Couldn't reach Asterism. Try again in a moment.",
    };
  }
  if (!redeemed.ok) {
    try {
      const context = await getAuth().$context;
      await context.internalAdapter.deleteUser(user.user.id);
    } catch {
      // Best effort: the account has no backend user, so it can't be used.
    }
    return redeemed;
  }
  return { ok: true, className: redeemed.preview.class_name };
};
