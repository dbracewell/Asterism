"use client";
import { Loader2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { installApp } from "@/features/auth/server/actions";
import {
  AuthHeading,
  authCardClassName,
  SetupSteps,
} from "@/features/auth/components/setup-steps";

import { sanitizeRedirectPath } from "../redirect";

interface AuthFormProps extends React.ComponentProps<"div"> {
  view: "login" | "install";
  referer?: string;
}

export { sanitizeRedirectPath };

export function AuthForm({
  className,
  view = "login",
  referer,
  ...props
}: AuthFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [adminPassKey, setAdminPassKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) {
      errorRef.current?.focus();
      errorRef.current?.scrollIntoView({ block: "start" });
    }
  }, [error]);
  const showError = (message: string) => {
    setError(message);
    // Repeated identical validation failures still return focus to the summary.
    errorRef.current?.focus();
    errorRef.current?.scrollIntoView({ block: "start" });
  };
  const safeRedirect = sanitizeRedirectPath(referer);
  // A class join link only works with an account, and there is no open sign-up.
  const fromJoinLink =
    view === "login" && safeRedirect.startsWith("/classes?join=");

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      showError("Email and password required");
      return;
    }
    if (view === "install" && (!name.trim() || !adminPassKey.trim())) {
      showError("Name and admin passkey required");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (view === "login") {
        await authClient.signIn.email(
          {
            email: email.trim(),
            password: password.trim(),
            callbackURL: safeRedirect,
          },
          {
            onRequest: () => setLoading(true),
            onSuccess: () => {
              toast.success("Signed in successfully");
              // Hard navigation to ensure server receives the new cookie
              window.location.href = safeRedirect;
            },
            onError: (ctx) => showError(ctx.error.message || "Failed to login"),
          },
        );
      } else {
        const result = await installApp({
          email: email.trim(),
          password: password.trim(),
          name: name.trim(),
          adminKey: adminPassKey.trim(),
        });
        if (!result.ok) {
          showError(result.error || "Failed to install");
          return;
        }
        toast.success("Administrator account created");
        // The provider step decides on the server whether it still applies.
        window.location.href = "/setup";
      }
    } catch {
      showError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={cn(
        authCardClassName,
        view === "install" ? "max-w-lg" : "max-w-md",
        className,
      )}
      {...props}
    >
      <form
        onSubmit={handleSubmit}
        aria-label={view === "install" ? "Administrator setup" : "Sign in"}
        aria-describedby={error ? "auth-error" : undefined}
      >
        <FieldGroup>
          <AuthHeading
            description={
              view === "install"
                ? "Set up your Asterism instance"
                : "Where will your curiosity lead you today?"
            }
          />
          {view === "install" && <SetupSteps current={0} />}
          {error && (
            <FieldError
              ref={errorRef}
              id="auth-error"
              tabIndex={-1}
              className="rounded-control scroll-mt-6 wrap-anywhere outline-offset-4 focus-visible:outline-2"
            >
              {error}
            </FieldError>
          )}
          {view === "install" && (
            <Field>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input
                id="name"
                type="text"
                placeholder="John Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              placeholder="m@example.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              type="password"
              placeholder="*********"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
            />
          </Field>
          {view === "install" && (
            <Field>
              <FieldLabel htmlFor="adminPasskey">Admin passkey</FieldLabel>
              <Input
                id="adminPasskey"
                type="password"
                placeholder="*********"
                value={adminPassKey}
                onChange={(e) => setAdminPassKey(e.target.value)}
              />
            </Field>
          )}
          <Field>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {view === "login" ? "Sign in" : "Sign up"}
            </Button>
            {fromJoinLink && (
              <FieldDescription className="text-center">
                No account? Ask your educator for an invite link.
              </FieldDescription>
            )}
            {view === "login" && (
              <FieldDescription className="text-center">
                Have an invite code?{" "}
                <Link href="/sign-up">Create your account</Link>
              </FieldDescription>
            )}
          </Field>
        </FieldGroup>
      </form>
    </div>
  );
}
