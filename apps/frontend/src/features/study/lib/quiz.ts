import type { StudyQuizResult } from "@/lib/client";
import { formatPercent, formatPlural } from "@/lib/formatters";
import {
  zStudyQuizAnswerInput,
  zStudyQuizGenerateRequest,
  zStudyQuizUpdate,
} from "@/lib/client/zod.gen";
import { schemaMax } from "@/lib/schema-limits";

export type StudyVerdict = StudyQuizResult["verdict"];

export const MAX_QUIZ_QUESTIONS = schemaMax(
  zStudyQuizGenerateRequest.shape.question_count,
);
export const QUIZ_TITLE_MAX = schemaMax(zStudyQuizUpdate.shape.title);
export const QUIZ_RESPONSE_MAX = schemaMax(zStudyQuizAnswerInput.shape.text);

/** "2.5 of 4" — points, where a partial short answer counts half. */
export function pointsLabel(score: number, questionCount: number) {
  const points = Number.isInteger(score) ? `${score}` : score.toFixed(1);
  return `${points} of ${questionCount}`;
}

/** A 0–1 fraction as a whole percentage, such as "63%". */
export const percentLabel = formatPercent;

export function questionCountLabel(count: number) {
  return formatPlural(count, "question");
}

export const VERDICT_LABELS: Record<StudyVerdict, string> = {
  correct: "Correct",
  partial: "Partly correct",
  incorrect: "Incorrect",
  ungraded: "Not graded",
};

/** Option letters as shown to the learner: A, B, C… */
export function optionLetter(index: number) {
  return String.fromCharCode(65 + index);
}
