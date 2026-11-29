import type { z } from "zod";

/**
 * Bounds read from the generated zod schemas (`lib/client/zod.gen.ts`), so a
 * limit the UI shows or checks is the one the backend enforces. Each read
 * throws when the field has no such bound, so a wrong field fails loudly in
 * tests instead of silently allowing anything.
 */

type CheckDef = {
  check: string;
  maximum?: number;
  minimum?: number;
  value?: number;
};
type SchemaDef = {
  innerType?: z.ZodType;
  element?: z.ZodType;
  checks?: { _zod: { def: CheckDef } }[];
};

const defOf = (schema: z.ZodType) => schema._zod.def as unknown as SchemaDef;

/** The schema under `.optional()`, `.nullish()` and `.default()`. */
function unwrap(schema: z.ZodType): z.ZodType {
  let current = schema;
  for (let inner = defOf(current).innerType; inner;) {
    current = inner;
    inner = defOf(current).innerType;
  }
  return current;
}

function bound(schema: z.ZodType, side: "max" | "min"): number {
  for (const check of defOf(unwrap(schema)).checks ?? []) {
    const def = check._zod.def;
    if (side === "max") {
      if (def.check === "max_length" && def.maximum != null) return def.maximum;
      if (def.check === "less_than" && def.value != null) return def.value;
    } else {
      if (def.check === "min_length" && def.minimum != null) return def.minimum;
      if (def.check === "greater_than" && def.value != null) return def.value;
    }
  }
  throw new Error(`The schema has no ${side}imum bound`);
}

/** A string's or array's maximum length, or a number's maximum. */
export const schemaMax = (schema: z.ZodType) => bound(schema, "max");

/** A string's or array's minimum length, or a number's minimum. */
export const schemaMin = (schema: z.ZodType) => bound(schema, "min");

/** The element schema of an array field. */
export function elementOf(schema: z.ZodType): z.ZodType {
  const element = defOf(unwrap(schema)).element;
  if (!element) throw new Error("The schema is not an array");
  return element;
}
