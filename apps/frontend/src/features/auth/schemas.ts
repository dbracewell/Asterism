import z from "zod";

export const BaseUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.email(),
  password: z
    .string()
    .trim()
    .min(8, "Passwords must be between 8 and 32 characters")
    .max(32, "Passwords must be between 8 and 32 characters")
    .refine(
      (data) => /[a-z]/.test(data),
      "Must contain at least 1 lower case letter",
    )
    .refine(
      (data) => /[A-Z]/.test(data),
      "Must contain at least 1 upper case letter",
    )
    .refine((data) => /\d/.test(data), "Must contain at least 1 digit")
    .refine(
      (data) => /[!@#$%^&*]/.test(data),
      "Must contain at least 1 special character !@#$%^&*",
    ),
});

export const InstallUserSchema = BaseUserSchema.extend({
  adminKey: z.string().trim().min(1, "AdminKey is required"),
});

export type InstallUserSchemaType = z.infer<typeof InstallUserSchema>;

export const InviteSignupSchema = BaseUserSchema.extend({
  token: z.string().trim().min(1).max(128),
});

export type InviteSignupSchemaType = z.infer<typeof InviteSignupSchema>;

/** 16 characters without 0, O, 1 or I; case, spaces and hyphens don't matter. */
export const InviteCodeSchema = z
  .string()
  .max(64, "Enter the 16-character code from your invite")
  .transform((code) => code.toUpperCase().replace(/[^A-Z0-9]/g, ""))
  .pipe(
    z
      .string()
      .regex(
        /^[2-9A-HJ-NP-Z]{16}$/,
        "Enter the 16-character code from your invite",
      ),
  );

export const InviteCodeSignupSchema = BaseUserSchema.extend({
  code: InviteCodeSchema,
});

export type InviteCodeSignupInput = z.input<typeof InviteCodeSignupSchema>;

/** A new password from an admin-issued reset link (US-86.2). */
export const ResetPasswordSchema = z
  .object({
    password: BaseUserSchema.shape.password,
    confirm: z.string().trim(),
  })
  .refine((data) => data.password === data.confirm, {
    message: "The passwords don't match",
    path: ["confirm"],
  });

/** The password rule as people read it, next to every new-password field. */
export const PASSWORD_HINT =
  "8 to 32 characters, with upper and lower case letters, a digit and one of !@#$%^&*.";
