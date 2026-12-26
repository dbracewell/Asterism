"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
} from "@/components/ui/field";
import {
  AuthHeading,
  authCardClassName,
} from "@/features/auth/components/setup-steps";
import {
  EMPTY_ACCOUNT,
  SignupFields,
} from "@/features/auth/components/signup-fields";
import { signUpWithInvite } from "@/features/auth/server/actions";
import { useFormError } from "@/features/auth/components/use-form-error";
import { cn } from "@/lib/utils";

type InviteSignupFormProps = {
  token: string;
  courseName: string;
  educatorName: string;
};

export function InviteSignupForm({
  token,
  courseName,
  educatorName,
}: InviteSignupFormProps) {
  const [account, setAccount] = useState(EMPTY_ACCOUNT);
  const [loading, setLoading] = useState(false);
  const { error, errorRef, showError, clearError } = useFormError();

  const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { name, email, password } = account;
    if (!name.trim() || !email.trim() || !password.trim()) {
      showError("Name, email and password are required");
      return;
    }
    setLoading(true);
    clearError();
    try {
      const result = await signUpWithInvite({
        token,
        name: name.trim(),
        email: email.trim(),
        password: password.trim(),
      });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      // Hard navigation so the server sees the new session cookie.
      window.location.href = "/classes";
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
        aria-label="Create your account"
        aria-describedby={error ? "invite-error" : undefined}
      >
        <FieldGroup>
          <AuthHeading
            description={`You're invited to join ${courseName} with ${educatorName}.`}
          />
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
          <SignupFields
            values={account}
            onChange={setAccount}
            disabled={loading}
            nameHint="Your educator sees this name. They can't see your chats."
          />
          <Field>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create account and join
            </Button>
            <FieldDescription className="text-center">
              This invite works once. Already have an account? Ask your educator
              for the class code instead.
            </FieldDescription>
          </Field>
        </FieldGroup>
      </form>
    </div>
  );
}
