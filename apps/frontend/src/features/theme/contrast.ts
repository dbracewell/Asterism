import Color from "color";

/** Normal-sized opaque text roles. Alpha/hover/focus states require browser checks. */
export const themeTextPairs = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["muted-foreground", "muted"],
  ["accent-foreground", "accent"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
] as const;

/** Control boundaries (WCAG 1.4.11): input borders and focus rings on their surfaces. */
export const themeNonTextPairs = [
  ["input", "background"],
  ["input", "card"],
  ["ring", "background"],
  ["ring", "card"],
] as const;

const OPAQUE_HEX = /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i;

// Color accepts alpha and named colours too; theme roles must be opaque hex.
function opaque(hex: string) {
  if (!OPAQUE_HEX.test(hex))
    throw new Error(`Expected an opaque hex color: ${hex}`);
  return Color(hex);
}

/** WCAG contrast ratio in sRGB; callers compare the unrounded ratio. */
export function contrastRatio(first: string, second: string): number {
  return opaque(first).contrast(opaque(second));
}
