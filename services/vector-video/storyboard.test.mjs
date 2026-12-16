import assert from "node:assert/strict";
import { test } from "node:test";

import {
  boldWidth,
  buildScene,
  fitCells,
  LIMITS,
  sentences,
  shortlyAfter,
  StoryboardError,
  validateStoryboard,
  wrap,
} from "./storyboard.mjs";

const slide = (extra = {}) => ({
  heading: "The idea",
  points: ["The list must be sorted", "Look at the middle item"],
  narration: "First, the list is sorted. Then we look at the middle.",
  ...extra,
});

test("builds a title scene, one scene per slide and an optional recap", () => {
  const scene = buildScene({
    title: "Binary search",
    slides: [slide(), slide()],
    outro: "That is all.",
  });
  assert.equal(scene.theme, "light");
  assert.equal(scene.captions, true);
  assert.deepEqual(
    scene.scenes.map((s) => s.name),
    ["title", "slide-1", "slide-2", "recap"],
  );
  assert.equal(buildScene({ title: "T", slides: [slide()] }).scenes.length, 2);
});

test("points appear on the sentence that introduces them", () => {
  const [, first] = buildScene({ title: "T", slides: [slide()] }).scenes;
  assert.deepEqual(
    first.narration.map((n) => n.cue),
    ["s0", "s1"],
  );
  const groups = first.elements.filter((e) => e.type === "group");
  assert.deepEqual(
    groups.map((g) => g.appear.t),
    ["@0", "@1"],
  );
});

test("code gets a panel next to the points", () => {
  const [, withCode] = buildScene({
    title: "T",
    slides: [slide({ code: "int x = 1;\nreturn x;" })],
  }).scenes;
  const code = withCode.elements.find((e) => e.type === "code");
  assert.deepEqual(code.lines, ["int x = 1;", "return x;"]);
});

test("the default font is one the Linux image installs", () => {
  assert.equal(
    buildScene({ title: "T", slides: [slide()] }).font,
    "DejaVu Sans",
  );
});

test("bad storyboards are refused with a reason", () => {
  const bad = [
    [null, /object/],
    [{ slides: [slide()] }, /title/],
    [{ title: "T", slides: [] }, /At least one slide/],
    [{ title: "T", slides: Array(LIMITS.slides + 1).fill(slide()) }, /At most/],
    [
      { title: "T", slides: [slide({ points: ["a", "b", "c", "d", "e"] })] },
      /more than 4 points/,
    ],
    [
      {
        title: "T",
        slides: [slide({ narration: "x".repeat(LIMITS.narration + 1) })],
      },
      /longer than/,
    ],
    [
      {
        title: "T",
        slides: [slide({ code: "x\n".repeat(LIMITS.codeLines + 1) + "y" })],
      },
      /code has more than/,
    ],
    [{ title: "T", slides: [slide()], voice: "robot" }, /voice/],
  ];
  for (const [input, message] of bad) {
    assert.throws(
      () => validateStoryboard(input),
      (error) =>
        error instanceof StoryboardError && message.test(error.message),
    );
  }
});

test("control characters are removed and long code lines are cut", () => {
  const sb = validateStoryboard({
    title: "Ti\u0007tle",
    slides: [slide({ code: `${"a".repeat(LIMITS.codeLineChars + 10)}` })],
  });
  assert.equal(sb.title, "Ti tle");
  assert.equal(sb.slides[0].code[0].length, LIMITS.codeLineChars);
});

test("sentences and wrap split text sensibly", () => {
  assert.deepEqual(sentences("One. Two! Three?"), ["One.", "Two!", "Three?"]);
  assert.deepEqual(sentences("No stop"), ["No stop"]);
  assert.deepEqual(wrap("the quick brown fox", 9), ["the quick", "brown fox"]);
  assert.deepEqual(wrap("abcdefghij", 4), ["abcd", "efgh", "ij"]);
});

const visual = (kind, extra = {}) => ({
  kind,
  labels: ["Read", "Parse", "Save"],
  values: [],
  steps: [],
  ...extra,
});
const flat = (elements) =>
  elements.flatMap((e) => [e, ...flat(e.children ?? [])]);
const slideElements = (s) =>
  flat(buildScene({ title: "T", slides: [s] }).scenes[1].elements);

test("a flow draws one box per label, joined by arrows that appear with them", () => {
  const els = slideElements(slide({ visual: visual("flow") }));
  assert.equal(els.filter((e) => e.type === "rect").length, 3);
  const arrows = els.filter((e) => e.type === "arrow");
  assert.deepEqual(
    arrows.map((a) => a.appear.t),
    ["@1", "67%"],
  );
});

test("bars grow to widths in proportion to their values", () => {
  const els = slideElements(
    slide({ points: [], visual: visual("bars", { values: [100, 50, 0] }) }),
  );
  const widths = els
    .filter((e) => e.type === "rect")
    .map((e) => e.keyframes[0].w);
  assert.equal(widths[1] / widths[0], 0.5);
  assert.equal(widths[2], 4); // a zero still shows a sliver
  assert.ok(els.some((e) => e.text === "100"));
});

test("array steps highlight the focused cells and switch the note", () => {
  const els = slideElements(
    slide({
      points: [],
      visual: visual("array", {
        labels: ["2", "5", "8", "123456789"],
        steps: [
          { focus: [1], note: "Look at 5" },
          { focus: [2, 3], note: "Then the right side" },
        ],
      }),
    }),
  );
  const cells = els.filter((e) => e.type === "box");
  assert.ok(els.some((e) => e.text === "123456789"));
  assert.equal(cells[1].keyframes[0].stroke, "#d97706");
  assert.equal(cells[1].keyframes[1].stroke, "#cbd5e1");
  const note = els.find((e) => e.text === "Look at 5");
  assert.equal(note.keyframes[0].text, "Then the right side");
});

test("words in array cells are shown whole, inside their own cell", () => {
  const rows = [
    ["Demand", "Supply", "Regulation", "Valuation"],
    ["Socket", "Tensioner Tool", "Gloves", "Jack"],
    ["2", "5", "8", "12", "16"],
  ];
  for (const labels of rows) {
    const { w, h, size, lines } = fitCells(labels, 656, 8);
    assert.deepEqual(lines.map((l) => l.join(" ")), labels);
    assert.ok(labels.length * w + (labels.length - 1) * 8 <= 656.01);
    for (const l of lines) {
      assert.ok(l.length * size * 1.25 <= h);
      for (const line of l) assert.ok(boldWidth(line, size) <= w - 15.99, `${line} fits`);
    }
  }
  // Numbers keep square cells; a word that can't fit even at the smallest size is cut.
  const numbers = fitCells(["2", "5", "8"], 656, 8);
  assert.equal(numbers.w, numbers.h);
  const crowded = fitCells(Array(10).fill("Regulation"), 656, 8);
  for (const [line] of crowded.lines) {
    assert.match(line, /…$/);
    assert.ok(boldWidth(line, crowded.size) <= crowded.w - 15.99);
  }
});

test("flow boxes shrink a long word instead of splitting it", () => {
  const els = slideElements(
    slide({ points: [], visual: visual("flow", { labels: ["Alternator", "Compressor", "c", "d", "e", "f"] }) }),
  );
  const groups = els.filter((e) => e.type === "group");
  assert.deepEqual(groups.slice(0, 2).map((g) => g.children[1].text), ["Alternator", "Compressor"]);
  // Each box grows from its own center, not from the corner of the screen.
  for (const { origin, children: [rect] } of groups) {
    assert.deepEqual(origin, [rect.x + rect.w / 2, rect.y + rect.h / 2]);
  }
});

test("a picture that doesn't fit is dropped or trimmed, never failing the video", () => {
  const cleaned = (v) =>
    validateStoryboard({ title: "T", slides: [slide({ visual: v })] }).slides[0]
      .visual;
  assert.equal(cleaned(visual("map")), null);
  assert.equal(cleaned(visual("flow", { labels: [] })), null);
  assert.equal(cleaned(visual("flow", { labels: ["only one"] })), null);
  assert.equal(cleaned(visual("bars", { values: [1, 2] })), null);
  assert.equal(cleaned(visual("bars", { values: [1, -2, 3] })), null);
  assert.equal(cleaned("flow"), null);
  assert.equal(
    cleaned(visual("flow", { labels: ["a", "b", "c", "d", "e", "f", "g"] }))
      .labels.length,
    6,
  );
  assert.deepEqual(
    cleaned(visual("array", { steps: [{ focus: [9, 1, 1], note: 5 }] })).steps,
    [{ focus: [1], note: "5" }],
  );
  const withCode = validateStoryboard({
    title: "T",
    slides: [slide({ code: "x = 1", visual: visual("flow") })],
  });
  assert.equal(withCode.slides[0].visual, null);
});

test("a blank label drops its own bar and value, never shifting the others", () => {
  const { visual } = validateStoryboard({
    title: "T",
    slides: [slide({ visual: { kind: "bars", labels: ["A", " ", "C"], values: [1, 2, 3] } })],
  }).slides[0];
  assert.deepEqual(visual.labels, ["A", "C"]);
  assert.deepEqual(visual.values, [1, 3]);
});

test("a blank array cell keeps its place, so step numbers still point at the right cells", () => {
  const { visual } = validateStoryboard({
    title: "T",
    slides: [slide({ visual: { kind: "array", labels: ["2", "", "8"], steps: [{ focus: [2], note: "" }] } })],
  }).slides[0];
  assert.deepEqual(visual.labels, ["2", "", "8"]);
  assert.deepEqual(visual.steps[0].focus, [2]);
});

test("whitespace alone is no code, and blank lines around code don't count", () => {
  const visual = { kind: "flow", labels: ["a", "b"] };
  const blank = validateStoryboard({ title: "T", slides: [slide({ code: "  \n\t \n", visual })] }).slides[0];
  assert.deepEqual(blank.code, []);
  assert.equal(blank.visual.kind, "flow");
  const padded = validateStoryboard({
    title: "T",
    slides: [slide({ code: `\n${Array(LIMITS.codeLines).fill("x = 1").join("\n")}\n\n` })],
  }).slides[0];
  assert.equal(padded.code.length, LIMITS.codeLines);
});

test("a time shortly after a scene percentage stays a percentage", () => {
  assert.equal(shortlyAfter("@2", 0.5), "@2+0.5");
  assert.equal(shortlyAfter("67%", 0.5), "70%");
  assert.equal(shortlyAfter("98%", 0.5), "99%");
  // More bars than sentences: no value label gets a time like "67%+0.5" (67 seconds).
  const scene = buildScene({
    title: "T",
    slides: [{ heading: "H", narration: "One sentence.", visual: { kind: "bars", labels: ["a", "b", "c"], values: [1, 2, 3] } }],
  });
  const times = JSON.stringify(scene.scenes[1]);
  assert.doesNotMatch(times, /%\+/);
});

test("code without points gets the whole width", () => {
  const [, alone] = buildScene({ title: "T", slides: [slide({ points: [], code: "x = 1" })] }).scenes;
  const [, beside] = buildScene({ title: "T", slides: [slide({ code: "x = 1" })] }).scenes;
  const code = (s) => s.elements.find((e) => e.type === "code");
  assert.ok(code(alone).w > code(beside).w);
  assert.equal(code(alone).x, 64);
});

test("the recap lists all eight slides inside the screen", () => {
  const slides = Array.from({ length: 8 }, (_, i) => slide({ heading: `Slide ${i + 1}` }));
  const recap = buildScene({ title: "T", slides, outro: "Done." }).scenes.at(-1);
  const rows = recap.elements.filter((e) => e.type === "group");
  assert.equal(rows.length, 8);
  const lastY = rows.at(-1).children[0].cy;
  assert.ok(lastY < 720 - 100, `last row at ${lastY}`);
});
