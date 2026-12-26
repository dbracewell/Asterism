"use client";

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PASSWORD_HINT } from "@/features/auth/schemas";

export const EMPTY_ACCOUNT = { name: "", email: "", password: "" };

/** Name, email and new password, for both kinds of invite sign-up. */
export function SignupFields({
  values,
  onChange,
  disabled,
  nameHint,
}: {
  values: typeof EMPTY_ACCOUNT;
  onChange: (values: typeof EMPTY_ACCOUNT) => void;
  disabled: boolean;
  nameHint?: string;
}) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor="invite-name">Your name</FieldLabel>
        <Input
          id="invite-name"
          autoComplete="name"
          value={values.name}
          onChange={(event) =>
            onChange({ ...values, name: event.target.value })
          }
          disabled={disabled}
        />
        {nameHint && <FieldDescription>{nameHint}</FieldDescription>}
      </Field>
      <Field>
        <FieldLabel htmlFor="invite-email">Email</FieldLabel>
        <Input
          id="invite-email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(event) =>
            onChange({ ...values, email: event.target.value })
          }
          disabled={disabled}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="invite-password">Password</FieldLabel>
        <Input
          id="invite-password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={(event) =>
            onChange({ ...values, password: event.target.value })
          }
          disabled={disabled}
        />
        <FieldDescription>{PASSWORD_HINT}</FieldDescription>
      </Field>
    </>
  );
}
