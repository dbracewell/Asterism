# Study tools

This guide explains how the `study` domain turns a project's files into study
material: flashcard decks and spaced-repetition review, practice quizzes and their
grading, summaries, exam study plans and notes, and the progress panel that ties
them together. Read it before changing any study route or page. Decisions are
recorded in [ADR-0033](../adr/0033-study-domain-and-scheduling.md).

Everything here belongs to one project and one user. Drafting and grading run on a
model the learner chooses and are subject to their usage budget
([usage and budgets](usage-and-budgets.md)). Citations point at chunks of the
project's files and are rechecked against the project's live files when read.

## Decks and cards

Decks belong to one user and one project; cards belong to one deck. Composite
foreign keys pin each row to its owner, and deleting a project (or its user)
deletes its decks and cards.

| Route                                                               | Behavior                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------- |
| `GET /projects/{project_id}/study/decks`                            | Deck page with `card_count`; newest update first          |
| `POST /projects/{project_id}/study/decks`                           | Create (`name` 1–120, `description` ≤ 2,000)              |
| `GET`/`PATCH`/`DELETE /projects/{project_id}/study/decks/{deck_id}` | Read, partial update (no nulls), delete with its cards    |
| `GET /projects/{project_id}/study/decks/{deck_id}/cards`            | Card page in creation order, citations resolved           |
| `POST /projects/{project_id}/study/decks/{deck_id}/cards`           | Create (`front`, `back` 1–4,000; up to 8 `citations`)     |
| `PATCH`/`DELETE …/cards/{card_id}`                                  | Partial update (an empty `citations` list clears), delete |

A foreign or missing project, a deck reached through another project and a card
reached through another deck all return 404.

A citation is `{file_id, chunk_id?, artifact_generation?, excerpt?}`. Writes
require every cited file to be a live member of the project (400 otherwise).
Reads add `available` and `file_name`; a file that left the project or was
deleted stays listed as unavailable. Card text and excerpts are untrusted and
render through `MarkdownViewer`.

The project overview lists decks under **Study decks**. Each deck opens at
`/projects/{projectId}/study/{deckId}`, where the learner edits the deck and
adds, edits and deletes cards. Editing a card keeps its citations.

## Card drafts

`POST /projects/{project_id}/study/decks/{deck_id}/card-drafts` takes
`{model_id, count, file_ids}` and returns `{drafts, files}` with
`Cache-Control: no-store`. Nothing is saved. `file_ids: null` uses the whole
project scope (at most 10 files, in file-name order). Limits, the per-file
model call and failure handling are recorded in
[ADR-0034](../adr/0034-bounded-flashcard-draft-generation.md).

Files are read through `retrieval.sources.SourceReader`, which re-checks the
live project scope before and after each chunk read. Each draft cites the chunk
it came from (`chunk_id`, `artifact_generation`, a short `excerpt`), or the file
alone if the model cited an unknown label. Each entry in `files` is `used` or
`failed` with a reason, so one bad file never aborts the batch.

The deck page's **Draft from files** action opens
`/projects/{projectId}/study/{deckId}/drafts`. The learner chooses all project
files or up to 10 files, a card count and a model, then accepts, edits or
discards each draft. **Accept all** saves the remaining drafts. Accepting uses
the ordinary card create route, so citations are checked again on save.
Drafting again with unaccepted drafts asks for confirmation first.

## Decks and quizzes from chat

In a project chat, the main agent can draft a new deck or quiz with the internal
tools `propose_deck` and `propose_quiz`
([`tools/builtin/study.py`](../../apps/backend/asterism/domains/tools/builtin/study.py),
[ADR-0080](../adr/0080-study-tools-in-chat.md)).

- **When they are offered.** `study/chat_policy.chat_study_available` decides,
  for the tool list and again when a tool runs. All of these must hold:
  - the chat is an ordinary conversation in the person's project;
  - the project's Study area is on;
  - the admin `study_chat` policy (on by default, optionally by group) allows
    the person;
  - for a course project, the class's `study_chat_enabled` is on;
  - the model supports tools.

  Sub-agents never get them.

- **Drafts.** A call validates its arguments as `StudyProposalDeck` (up to 30
  cards) or `StudyProposalQuiz` (up to 20 questions, each with a consistent
  answer key) and stores a pending row in `study_proposals`. A run can make one
  draft of each kind, and it can cite only files in its scope that are in the
  project. The tool result carries the draft's id and size, never its text.
- **Review.** `StudyProposalCards` under the reply reads
  `GET /study/proposals/{id}` and offers Save to Study, Edit (the title and
  items' text, or removing items) and Dismiss.
- **Save.** `POST /study/proposals/{id}/save` checks the chat's project, the
  gate and the citations again. It then creates the deck and cards, or the
  quiz (`origin = "chat"`, with the run's model), and marks the draft saved in
  one transaction. Saved items record `proposal_id` and `source_chat_id`; a
  second save is a conflict.
- **Lifetime.** Drafts are deleted with their chat and included in Download my
  data.

## Spaced-repetition review

| Route                                            | Behavior                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| `GET /projects/{project_id}/study/summary`       | `{deck_count, card_count, due_count}` for the project            |
| `GET …/decks/{deck_id}/review?limit=`            | Due cards (`due_at <= now`), most overdue first, with `previews` |
| `POST …/decks/{deck_id}/cards/{card_id}/reviews` | `{rating, expected_reps}`; 409 if the card was already rated     |

Decks report `due_count` and cards report `state`, `due_at`, `reps` and
`lapses`. `previews` gives the next due time for each rating, so the review
buttons can show the wait (for example "10m" or "8d"). New cards are due as soon
as they are created.

The project page shows the project's due total and a **Review** link for each
deck with due cards. The deck page shows **Review (N due)** and each card's next
review date. The session at `/projects/{projectId}/study/{deckId}/review`
loads up to 100 due cards. Space or Enter shows the answer, and 1–4 rate it
(Again, Hard, Good, Easy). Held keys and modified keys are ignored. Focus moves
to **Good** after the answer is shown, back to **Show answer** for the next
card, and to the summary at the end, and a status region announces each step.
Cards still in a short learning step (due within 20 minutes) come back later in
the same session. Only an explicit **Review more due cards** starts a new
session; background refetches never reset one.

## Practice quizzes

Decisions are recorded in [ADR-0035](../adr/0035-practice-quizzes-and-grading.md).

| Route                                           | Behavior                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------- |
| `GET /projects/{project_id}/study/quizzes`      | Quiz page, newest first, with counts and last and best score (0–1)    |
| `POST /projects/{project_id}/study/quizzes`     | Generate and save; `{quiz, files}`, `quiz` null if nothing was usable |
| `GET`/`PATCH`/`DELETE …/quizzes/{quiz_id}`      | Read without answer key, rename (`title` only), delete with attempts  |
| `GET …/quizzes/{quiz_id}/attempts`              | Attempt page, newest first                                            |
| `POST …/quizzes/{quiz_id}/attempts`             | `{answers, model_id?}`; grades, saves and returns the results (201)   |
| `GET …/quizzes/{quiz_id}/attempts/{attempt_id}` | One attempt's results with answer key, feedback and live citations    |

Generation takes `{model_id, question_count (1–20), kinds, file_ids, title?}`
and uses the card-draft pipeline and limits (`study/drafting.py`). Each question
cites the chunk it came from. Multiple-choice answers (`choice`, an option
index) are graded exactly. Non-blank short answers (`text`, up to 2,000
characters) are graded by `model_id` against the question's rubric, with a
verdict (correct, partial or incorrect) and an explanation; a partial answer
earns half a point. A grading failure marks only that answer `ungraded`. An
answer for another quiz's question, a choice out of range or the wrong answer
type is a 400; short answers without `model_id` are a 400; an unavailable model
is a 409.

The project page lists quizzes under **Practice quizzes** with **New quiz**.
`/projects/{projectId}/study/quizzes/new` chooses files, question count, types
and a model, then links to the saved quiz. The quiz page
(`…/quizzes/{quizId}`) shows the best and last scores, the attempt history, and
rename and delete actions. `…/take` shows each question (radio options or a
short-answer box) and, when the quiz has short answers, a grading model that
defaults to the generating model. Submitting opens the results at
`…/attempts/{attemptId}`: the score, each answer's verdict, the correct option,
rubric, explanation, feedback and source citations. Question, option, rubric
and feedback text are untrusted and render through `MarkdownViewer`.

## Progress panel

Weak spots, topics and unclear items are three views of one study record. They
are read together and practised through one route
([ADR-0067](../adr/0067-progress-panel.md)); the rules for each are below.

| Route                                        | Behavior                                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `GET /projects/{project_id}/study/progress`  | Topics, up to 50 weak spots newest miss first (with `total` and topic keys), and up to 50 pending unclear items; `no-store` |
| `POST /projects/{project_id}/study/practice` | `{topic?, question_count}` (1–20, default 10); saves and returns a `practice` quiz (201)                                    |

The project's Study tab shows one **Progress** panel (`ProjectProgress`) with
three parts:

1. **Topics:** each topic's level, score, coverage and a weekly sparkline with
   a text summary.
2. **Needs practice:** weak spots, the five most recent with **Show all**, each
   linked to its quiz or deck and labelled Missed, Partly correct, Rated Again
   or Flagged as unclear.
3. **From your reflections:** each pending unclear item with its own Add card
   form and a deck picker.

A **Topic** filter (shown once any deck or quiz has a topic) narrows the topic
list and Needs practice to one topic, and scopes **Practice**: with no topic it
practises the most recent weak spots, with one it practises that topic. Either
way it builds a quiz of up to 10 questions and opens it for taking. Practice
quizzes are listed with the other quizzes and described as built for practice.
Each part has an empty state: no topics yet, no practice yet or nothing needs
practice right now, and no unclear items. Prompts and reflection text are
untrusted; prompts render through `MarkdownViewer` and items as plain text.

## Weak spots

Decisions are recorded in [ADR-0036](../adr/0036-weak-spots-and-practice.md),
amended by [ADR-0067](../adr/0067-progress-panel.md).

A question or card is a weak spot when its latest outcome in the project was a
miss: an incorrect or partly correct quiz answer, or an Again rating. Any later
success clears it, and ungraded answers are ignored. Each item names its
original (`root_*`), the question or card last answered (`source_*`), and that
source's quiz or deck (`container_*`), plus `topics`, the keys of the original's
topics. Nothing is stored.

Practice without a topic copies the most recent weak spots into a quiz titled
"Practice: weak spots" with `origin: "practice"` and no model: missed
questions keep their answer key (options reshuffled), and weak cards become
short-answer questions graded against the card's back. Answering a copy counts
towards its original. With no weak spots the route returns 400.

## Summaries, study guides and notes

Decisions are recorded in [ADR-0037](../adr/0037-study-notes-summaries-and-guides.md).

| Route                                            | Behavior                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| `POST /projects/{project_id}/study/summaries`    | Draft `{sections, body, citations, files}`; `no-store`, nothing saved    |
| `POST /projects/{project_id}/study/study-guides` | Draft day plan `{days, body}` linked to decks and quizzes; nothing saved |
| `GET`/`POST /projects/{project_id}/study/notes`  | Note page (newest update first, no bodies) / save a draft (201)          |
| `GET`/`PATCH`/`DELETE …/notes/{note_id}`         | Read with live citations, edit title and body, delete                    |

Summaries take `{model_id, depth: simple|standard|expert, file_ids}` and use the
card-draft pipeline and limits; each section cites the chunks it draws on and
each file reports `used` or `failed`. Study guides take `{model_id, start_date,
exam_date, minutes_per_day}` (1–60 days, 10–480 minutes). The model sees deck,
quiz and file names with counts and scores, never file contents; only deck and
quiz labels it was given become links. An unusable plan is a 502 and a timeout a 504. Notes take `{kind, title, body, citations, model_id?}`; citations must be
in the project's live scope and the model must be one the learner can see.

The project page lists **Study notes** with **Summarize files**
(`/projects/{projectId}/study/summaries/new`) and **Plan for an exam**
(`…/study/guides/new`). Both pages show the draft, then **Save as note** with an
editable title, which opens the note at `…/study/notes/{noteId}`. The note page
renders the body through `MarkdownViewer`, lists its sources, and offers edit
(title and Markdown body) and delete. Generating again with an unsaved draft
asks for confirmation.

## Topics and mastery

Decisions are recorded in [ADR-0049](../adr/0049-topic-mastery.md), amended by
[ADR-0067](../adr/0067-progress-panel.md).

Decks and quizzes have `tags` (up to 8, each 1–40 characters, single line).
Tags are trimmed, inner whitespace is collapsed, and case-insensitive repeats
are dropped, keeping the first spelling. Deck create and update, quiz
generation and quiz update (`{title?, tags?}`; explicit null is a 422) accept
them.

Topics are returned by `GET …/study/progress` (by label; nothing stored) and
practised with `POST …/study/practice` and a `topic`.

A topic is a case-folded tag. Its items are the cards of decks with the tag and
the original questions of quizzes with it; practice copies
count towards the item they re-ask, never as items of their own. Each item's
latest graded outcome is scored 0–1: quiz answers correct 1, partial 0.5,
incorrect 0 (ungraded ignored); card ratings Again 0, Hard 0.6, Good 0.9,
Easy 1. `score` is the mean over practiced items; `practiced`/`total` give
coverage. `level` is `not_started` (nothing practiced), `needs_work` (< 50%),
`mastered` (≥ 80% with ≥ 80% coverage) or `developing`. `trend` has 8 weekly
points ending now, each computed from events up to that time.

Practice orders the topic's items weakest first (latest score below 1, lowest
then oldest), then unpracticed items, then the rest by oldest practice, and
copies them into a quiz with `origin: "practice"`, the topic as its tag and no
model, exactly like weak-spot practice. An unknown topic is 404 and a topic
without items is 400.

Deck forms and the quiz **Edit details** dialog edit topics as
comma-separated text.

## Unclear items

Decisions are recorded in [ADR-0050](../adr/0050-unclear-items-feed-review.md),
amended by [ADR-0067](../adr/0067-progress-panel.md).

| Route                                             | Behavior                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `POST /projects/{project_id}/study/unclear-cards` | `{reflection_id, item, deck_id?, front, back, weak_spot}`; one card (201), 400 for an unknown item, 409 if repeated |

The server splits each project reflection's unclear text into items: one per
line, list markers (`-`, `*`, `•`, `1.`, `1)`) removed, blanks and repeats
dropped. An item is pending until a card made from it exists; the card keeps
the item in `source_unclear_item`, so the learner can reword the question and
the item still counts as done. Pending items come newest reflection first in
`GET …/study/progress`.

In **From your reflections** the learner edits the question, writes the answer
and adds each card separately, into a chosen deck or the "Unclear items" deck.
With **Also add to Needs practice** (on by default) the card appears under Needs
practice as "Flagged as unclear" until it is recalled. The flag is not a
review, so it changes neither scheduling nor mastery. Each project reflection
with unclear text links to the panel with **Practice in Progress**
(`/projects/{id}?tab=study#progress`).

## Where the code lives

**Code map:** [Study tools](../developer/generated/features.md#study-tools) in the [developer docs](../developer/README.md) lists the modules, tables, routes and files to read first behind this guide.
