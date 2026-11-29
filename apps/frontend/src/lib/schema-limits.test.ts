import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ABOUT_MAX_CHARACTERS } from "@/features/settings/ui/user-settings/your-asterism-settings";
import {
  MAX_INVITES,
  MAX_LABEL_LENGTH,
} from "@/features/classes/components/student-invites";
import { MAX_REFLECTION_CHARS } from "@/features/reflections/components/reflect-dialog";
import { CARD_SIDE_MAX } from "@/features/study/components/card-form-dialog";
import {
  DECK_DESCRIPTION_MAX,
  DECK_NAME_MAX,
} from "@/features/study/components/deck-form-dialog";
import { MAX_DRAFT_CARDS } from "@/features/study/components/card-draft-review";
import { NOTE_BODY_MAX } from "@/features/study/components/note-page";
import { NOTE_TITLE_MAX } from "@/features/study/components/save-note";
import { MAX_SOURCE_FILES } from "@/features/study/components/source-fields";
import {
  MAX_QUIZ_QUESTIONS,
  QUIZ_RESPONSE_MAX,
  QUIZ_TITLE_MAX,
} from "@/features/study/lib/quiz";
import { MAX_TAGS } from "@/features/study/lib/tags";
import { LIMITS } from "@/features/templates/lib/draft";
import { RUBRIC_LIMITS } from "@/features/templates/lib/rubric-draft";
import { elementOf, schemaMax, schemaMin } from "./schema-limits";

describe("schema bounds", () => {
  it("reads string, array and number bounds through optional and default", () => {
    expect(schemaMax(z.string().max(20).optional().default(""))).toBe(20);
    expect(schemaMin(z.array(z.string()).min(2).max(6).nullish())).toBe(2);
    expect(schemaMax(z.int().gte(1).lte(20).optional().default(3))).toBe(20);
    expect(schemaMin(z.number().gte(0.5).lte(0.95))).toBe(0.5);
    expect(schemaMax(elementOf(z.array(z.string().max(80)).max(50)))).toBe(80);
  });

  it("throws for a field without the bound", () => {
    expect(() => schemaMax(z.string())).toThrow(/no maximum/);
    expect(() => elementOf(z.string())).toThrow(/not an array/);
  });
});

// The values the backend enforced when these limits were read from the
// schemas (US-132.3). A change here means the backend changed them, or a
// limit now reads the wrong field.
it("reads each UI limit from the field it belongs to", () => {
  expect({
    ABOUT_MAX_CHARACTERS,
    MAX_INVITES,
    MAX_LABEL_LENGTH,
    MAX_REFLECTION_CHARS,
    CARD_SIDE_MAX,
    DECK_NAME_MAX,
    DECK_DESCRIPTION_MAX,
    MAX_DRAFT_CARDS,
    NOTE_BODY_MAX,
    NOTE_TITLE_MAX,
    MAX_SOURCE_FILES,
    MAX_QUIZ_QUESTIONS,
    QUIZ_TITLE_MAX,
    QUIZ_RESPONSE_MAX,
    MAX_TAGS,
  }).toEqual({
    ABOUT_MAX_CHARACTERS: 16_000,
    MAX_INVITES: 50,
    MAX_LABEL_LENGTH: 80,
    MAX_REFLECTION_CHARS: 2000,
    CARD_SIDE_MAX: 4000,
    DECK_NAME_MAX: 120,
    DECK_DESCRIPTION_MAX: 2000,
    MAX_DRAFT_CARDS: 30,
    NOTE_BODY_MAX: 100_000,
    NOTE_TITLE_MAX: 120,
    MAX_SOURCE_FILES: 10,
    MAX_QUIZ_QUESTIONS: 20,
    QUIZ_TITLE_MAX: 120,
    QUIZ_RESPONSE_MAX: 2000,
    MAX_TAGS: 8,
  });
  expect(LIMITS).toEqual({
    documentBytes: 65_536,
    name: 80,
    description: 500,
    body: 16_000,
    fields: 32,
    label: 80,
    help: 500,
    shortText: 500,
    longText: 8_000,
    options: 20,
    option: 120,
    examples: 10,
    example: 4_000,
    hint: 500,
    checklist: 12,
    checklistItem: 200,
  });
  expect(RUBRIC_LIMITS).toEqual({
    name: 80,
    description: 500,
    minLevels: 2,
    levels: 6,
    levelLabel: 40,
    criteria: 12,
    criterionLabel: 80,
    criterionDescription: 500,
    descriptor: 1000,
    documentBytes: 65_536,
  });
});
