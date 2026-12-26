import Link from "next/link";

import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";
import {
  AuthHeading,
  authCardClassName,
} from "@/features/auth/components/setup-steps";
import { cn } from "@/lib/utils";

/** Why the visitor can't sign up here, and where to go instead. */
export function InviteNotice({
  description,
  detail,
  action,
}: {
  description: string;
  detail: string;
  action: { href: string; label: string };
}) {
  return (
    <div className={cn(authCardClassName, "my-auto max-w-md shrink-0")}>
      <AuthHeading description={description} />
      <FieldDescription className="text-center text-balance">
        {detail}
      </FieldDescription>
      <Button asChild className="w-full">
        <Link href={action.href}>{action.label}</Link>
      </Button>
    </div>
  );
}
