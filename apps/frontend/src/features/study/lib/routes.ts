/** A deck's page. */
export const deckHref = (projectId: string, deckId: string) =>
  `/projects/${projectId}/study/${deckId}`;

/** A quiz's page. */
export const quizHref = (projectId: string, quizId: string) =>
  `/projects/${projectId}/study/quizzes/${quizId}`;

/** A deck's or a quiz's page, for links that may point at either. */
export const studyItemHref = (
  projectId: string,
  kind: "deck" | "quiz",
  id: string,
) => (kind === "quiz" ? quizHref(projectId, id) : deckHref(projectId, id));
