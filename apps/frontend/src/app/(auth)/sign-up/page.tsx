import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { InviteCodeForm } from "@/features/auth/components/invite-code-form";
import { InviteNotice } from "@/features/auth/components/invite-notice";
import { countAdmins } from "@/features/auth/server/session";
import { getAuth } from "@/lib/auth";

export default async function SignUpPage() {
  // First, so the page is dynamic before anything opens the auth database;
  // otherwise the image build would create one.
  const headerList = await headers();
  // Before setup the only way in is the administrator's own signup.
  if ((await countAdmins()) === 0) {
    redirect("/sign-in");
  }
  const session = await getAuth().api.getSession({ headers: headerList });
  if (session) {
    return (
      <InviteNotice
        description="You're already signed in."
        detail="An invite code creates a new account. Sign out first if you need another one."
        action={{ href: "/", label: "Go to Asterism" }}
      />
    );
  }
  return <InviteCodeForm />;
}
