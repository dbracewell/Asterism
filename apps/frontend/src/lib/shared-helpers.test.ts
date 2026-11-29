import { describe, expect, it } from "vitest";
import { fileHref } from "@/features/files/routes";
import { projectHref } from "@/features/projects/routes";
import { deckHref, quizHref, studyItemHref } from "@/features/study/lib/routes";
import { withMember } from "./arrays";
import { formatByteUsage, previewText, utf8Length } from "./formatters";

describe("routes", () => {
  it("builds project, study and file links", () => {
    expect(projectHref("p")).toBe("/projects/p");
    expect(projectHref("p", "study")).toBe("/projects/p?tab=study");
    expect(deckHref("p", "d")).toBe("/projects/p/study/d");
    expect(quizHref("p", "q")).toBe("/projects/p/study/quizzes/q");
    expect(studyItemHref("p", "quiz", "q")).toBe("/projects/p/study/quizzes/q");
    expect(studyItemHref("p", "deck", "d")).toBe("/projects/p/study/d");
    expect(fileHref("a b/c.pdf")).toBe("/files/a%20b%2Fc.pdf");
  });
});

it("adds or removes one member without changing the original", () => {
  const start = new Set(["a"]);
  expect([...withMember(start, "b", true)]).toEqual(["a", "b"]);
  expect([...withMember(start, "a", false)]).toEqual([]);
  expect([...start]).toEqual(["a"]);
});

it("previews text on one line within the limit", () => {
  expect(previewText("  two\n\nlines  ", 20)).toBe("two lines");
  expect(previewText("   ", 20)).toBeNull();
  expect(previewText(undefined, 20)).toBeNull();
  expect(previewText("a".repeat(30), 10)?.length).toBe(10);
});

it("counts UTF-8 bytes as the backend does", () => {
  expect(utf8Length("abc")).toBe(3);
  expect(utf8Length("é✓")).toBe(5);
  expect(formatByteUsage(1234, 65_536)).toBe("1,234 / 65,536 UTF-8 bytes");
});
