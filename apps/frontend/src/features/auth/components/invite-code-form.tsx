"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  AuthHeading,
  authCardClassName,
} from "@/features/auth/components/setup-steps";
import {
  EMPTY_ACCOUNT,
  SignupFields,
} from "@/features/auth/components/signup-fields";
import { InviteCodeSignupSchema } from "@/features/auth/schemas";
import { signUpWithInviteCode } from "@/features/auth/server/actions";
import { useFormError } from "@/features/auth/components/use-form-error";
import { cn } from "@/lib/utils";

/** Create an account with an administrator's invite code (US-143.1). */
export function InviteCodeForm() {
  const [code, setCode] = useState("");
  const [account, setAccount] = useState(EMPTY_ACCOUNT);
  const [loading, setLoading] = useState(false);
  const { error, errorRef, showError, clearError } = useFormError();

  const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = {
      code,
      name: account.name.trim(),
      email: account.email.trim(),
      password: account.password.trim(),
    };
    // Checked here so a typing mistake never counts as a failed sign-up.
    const parsed = InviteCodeSignupSchema.safeParse(data);
    if (!parsed.success) {
      showError(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    setLoading(true);
    clearError();
    try {
      const result = await signUpWithInviteCode(data);
      if (!result.ok) {
        showError(result.error);
        return;
      }
      // Hard navigation so the server sees the new session cookie.
      window.location.href = "/";
    } catch {
      showError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={cn(authCardClassName, "my-auto max-w-md shrink-0")}>
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-label="Create your account"
        aria-describedby={error ? "invite-error" : undefined}
      >
        <FieldGroup>
          <AuthHeading description="Create your account with an invite code." />
          {error && (
            <FieldError
              ref={errorRef}
              id="invite-error"
              tabIndex={-1}
              className="rounded-control wrap-anywhere outline-offset-4 focus-visible:outline-2"
            >
              {error}
            </FieldError>
          )}
          <Field>
            <FieldLabel htmlFor="invite-code">Invite code</FieldLabel>
            <Input
              id="invite-code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              maxLength={64}
              className="font-mono"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              disabled={loading}
            />
            <FieldDescription>
              Your administrator gives you this. It works once.
            </FieldDescription>
          </Field>
          <SignupFields
            values={account}
            onChange={setAccount}
            disabled={loading}
          />
          <Field>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create account
            </Button>
            <FieldDescription className="text-center">
              Already have an account? <Link href="/sign-in">Sign in</Link>
            </FieldDescription>
          </Field>
        </FieldGroup>
      </form>
    </div>
  );
}
