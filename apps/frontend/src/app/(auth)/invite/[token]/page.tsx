import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { InviteNotice } from "@/features/auth/components/invite-notice";
import { InviteSignupForm } from "@/features/auth/components/invite-signup-form";
import { checkInvite, INVALID_INVITE } from "@/features/auth/server/invites";
import { countAdmins } from "@/features/auth/server/session";
import { getAuth } from "@/lib/auth";

type InvitePageProps = { params: Promise<{ token: string }> };

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  // Before setup the only way in is the administrator's own signup.
  if ((await countAdmins()) === 0) {
    redirect("/sign-in");
  }
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (session) {
    return (
      <InviteNotice
        description="You're already signed in."
        detail="This invite creates a new account. To join a class with your current account, ask your educator for the class code."
        action={{ href: "/classes", label: "Go to Classes" }}
      />
    );
  }
  const invite = await checkInvite(token);
  if (!invite.ok) {
    return (
      <InviteNotice
        description="This invite can't be used."
        detail={
          invite.error === INVALID_INVITE
            ? "It may have been used already, expired or been withdrawn. Ask your educator for a new one."
            : invite.error
        }
        action={{ href: "/sign-in", label: "Sign in instead" }}
      />
    );
  }
  return (
    <InviteSignupForm
      token={token}
      courseName={invite.preview.class_name}
      educatorName={invite.preview.educator_name}
    />
  );
}
