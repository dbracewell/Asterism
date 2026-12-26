import "server-only";

import { BACKEND_API_URL } from "@/lib/backend-url";
import { getFrontendServerConfig } from "@/lib/server-config";

export const INVALID_INVITE =
  "This invite can't be used. Ask your educator for a new one.";

export const UNREACHABLE = "Couldn't reach Asterism. Try again in a moment.";

export type InvitePreview = { class_name: string; educator_name: string };

type InviteResult =
  { ok: true; preview: InvitePreview } | { ok: false; error: string };

/** Server-to-server; the backend accepts these only with the system key. */
async function postInvite(
  path: "check" | "redeem",
  body: Record<string, string>,
): Promise<InviteResult> {
  const response = await fetch(`${BACKEND_API_URL}/class-invites/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      system_key: getFrontendServerConfig().systemKey,
    }),
    cache: "no-store",
  });
  if (response.ok) {
    return { ok: true, preview: (await response.json()) as InvitePreview };
  }
  let error = INVALID_INVITE;
  if (response.status !== 400) {
    error = UNREACHABLE;
  }
  return { ok: false, error };
}

export function checkInvite(token: string) {
  return postInvite("check", { token });
}

/** Claim an invite for a just-created account, storing its name and email. */
export function redeemInvite(
  user: { id: string; name: string; email: string },
  token: string,
) {
  return postInvite("redeem", {
    token,
    user_id: user.id,
    display_name: user.name,
    email: user.email,
  });
}

export const INVALID_INVITE_CODE =
  "This invite code can't be used. Check it, or ask your administrator for a new one.";

/** `refused` is false when Asterism couldn't answer, which isn't a failed attempt. */
export type InviteCodeResult =
  { ok: true } | { ok: false; error: string; refused: boolean };

/** Server-to-server, like class invites; for an administrator's code (ADR-0087). */
async function postInviteCode(
  path: "check" | "redeem",
  body: Record<string, string>,
): Promise<InviteCodeResult> {
  let response: Response;
  try {
    response = await fetch(`${BACKEND_API_URL}/account-invites/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...body,
        system_key: getFrontendServerConfig().systemKey,
      }),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: UNREACHABLE, refused: false };
  }
  if (response.ok) return { ok: true };
  if (response.status === 400) {
    return { ok: false, error: INVALID_INVITE_CODE, refused: true };
  }
  return { ok: false, error: UNREACHABLE, refused: false };
}

export function checkInviteCode(code: string) {
  return postInviteCode("check", { code });
}

/** Claim a code for a just-created account, which joins the code's group. */
export function redeemInviteCode(
  user: { id: string; name: string; email: string },
  code: string,
) {
  return postInviteCode("redeem", {
    code,
    user_id: user.id,
    display_name: user.name,
    email: user.email,
  });
}
