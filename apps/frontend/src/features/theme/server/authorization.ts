import "server-only";
import { getAuth } from "@/lib/auth";
import { headers } from "next/headers";

/**
 * Why this request may not change themes, or null if it may. Returned rather
 * than thrown: a server action's thrown message is hidden in production
 * (US-139.2).
 */
export async function themeAdminRefusal(): Promise<string | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session?.user) return "Sign in again to save themes.";
  if (session.user.role !== "admin")
    return "Only administrators can save themes.";
  return null;
}
