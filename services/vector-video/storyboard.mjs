// Turns a small storyboard (title + slides) into a Vector Video scene.
//
// The chat model never writes raw scene files: it fills in a short, checked
// storyboard, and this fixed layout decides every position, size and color.
// That keeps model mistakes from producing broken or unreadable videos.

export const LIMITS = Object.freeze({
  title: 80,
  slides: 8,
  heading: 80,
  points: 4,
  point: 120,
  narration: 700,
  codeLines: 14,
  codeLineChars: 54,
  intro: 300,
  outro: 300,
  visualLabels: 10,
  visualLabel: 40,
  steps: 6,
  note: 100,
});

export const VISUAL_KINDS = Object.freeze(["none", "flow", "bars", "array"]);

export const VOICES = Object.freeze([
  "af_heart",
  "af_bella",
  "am_michael",
  "am_fenrir",
  "bf_emma",
  "bm_george",
]);

const W = 1280;
const H = 720;
const MARGIN = 64;

// Light theme colors (Vector Video's own light palette).
const C = {
  text: "#0f172a",
  dim: "#475569",
  line: "#cbd5e1",
  panel: "#f1f5f9",
  blue: "#2563eb",
  blueFill: "#dbeafe",
  green: "#16a34a",
  mark: "#d97706",
  markFill: "#fef3c7",
};

export class StoryboardError extends Error {}

const isText = (v) => typeof v === "string" && v.trim().length > 0;

function cleanText(value, max, label) {
  if (!isText(value)) throw new StoryboardError(`${label} is required`);
  // No control characters other than newlines in code; collapse spaces elsewhere.
  const text = value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  if (text.length > max)
    throw new StoryboardError(`${label} is longer than ${max} characters`);
  return text;
}

function optionalText(value, max, label) {
  if (value === undefined || value === null || value === "") return "";
  return cleanText(value, max, label);
}

// Short single-line text: control characters and runs of spaces removed, cut to `max`.
function shortText(value, max) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const asList = (value) => (Array.isArray(value) ? value : []);

/**
 * Cleans a slide's optional picture, or returns null for none.
 *
 * Forgiving on purpose: a picture is extra, so data that doesn't fit (too few
 * labels, a value missing) drops the picture rather than failing the whole
 * video, and extras past the limits are cut. A slide with code shows the code
 * instead, so its visual is ignored.
 */
function cleanVisual(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const kind = input.kind;
  if (!VISUAL_KINDS.includes(kind) || kind === "none") return null;
  const max = { flow: 6, bars: 8, array: LIMITS.visualLabels }[kind];
  const raw = asList(input.labels).map((l) => shortText(l, LIMITS.visualLabel));
  const visual = { kind, labels: [], values: [], steps: [] };
  if (kind === "flow") {
    // Boxes carry no other data, so blank names can simply go.
    visual.labels = raw.filter(Boolean).slice(0, max);
  } else if (kind === "bars") {
    // Each value belongs to the label at the same position: check them as
    // pairs, so a blank name drops its own value and nothing shifts.
    const values = asList(input.values);
    if (values.length !== raw.length) return null;
    const pairs = raw.map((label, i) => [label, values[i]]);
    if (
      !pairs.every(
        ([, v]) => typeof v === "number" && Number.isFinite(v) && v >= 0,
      )
    )
      return null;
    const kept = pairs.filter(([label]) => label).slice(0, max);
    visual.labels = kept.map(([label]) => label);
    visual.values = kept.map(([, v]) => v);
  } else {
    // Cell numbers in the steps point at positions, so cells keep theirs:
    // a blank cell stays as an empty box.
    visual.labels = raw.slice(0, max);
    if (visual.labels.filter(Boolean).length < 2) return null;
  }
  const labels = visual.labels;
  if (labels.length < 2) return null;
  if (kind === "array") {
    visual.steps = asList(input.steps)
      .slice(0, LIMITS.steps)
      .filter((step) => step && typeof step === "object")
      .map((step) => ({
        focus: [
          ...new Set(
            asList(step.focus).filter(
              (i) => Number.isInteger(i) && i >= 0 && i < labels.length,
            ),
          ),
        ],
        note: shortText(step.note, LIMITS.note),
      }));
  }
  return visual;
}

/** Checks a storyboard and returns a clean copy. Throws StoryboardError. */
export function validateStoryboard(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new StoryboardError("The storyboard must be an object");
  }
  const title = cleanText(input.title, LIMITS.title, "title").replace(
    /\s+/g,
    " ",
  );
  if (!Array.isArray(input.slides) || input.slides.length === 0) {
    throw new StoryboardError("At least one slide is required");
  }
  if (input.slides.length > LIMITS.slides) {
    throw new StoryboardError(`At most ${LIMITS.slides} slides are allowed`);
  }
  const slides = input.slides.map((slide, i) => {
    const n = `slide ${i + 1}`;
    if (!slide || typeof slide !== "object")
      throw new StoryboardError(`${n} must be an object`);
    const heading = cleanText(
      slide.heading,
      LIMITS.heading,
      `${n} heading`,
    ).replace(/\s+/g, " ");
    const narration = cleanText(
      slide.narration,
      LIMITS.narration,
      `${n} narration`,
    ).replace(/\s+/g, " ");
    const points = slide.points ?? [];
    if (!Array.isArray(points))
      throw new StoryboardError(`${n} points must be a list`);
    if (points.length > LIMITS.points)
      throw new StoryboardError(`${n} has more than ${LIMITS.points} points`);
    const cleanPoints = points.map((p, j) =>
      cleanText(p, LIMITS.point, `${n} point ${j + 1}`).replace(/\s+/g, " "),
    );
    let code = [];
    if (slide.code !== undefined && slide.code !== null && slide.code !== "") {
      if (typeof slide.code !== "string")
        throw new StoryboardError(`${n} code must be text`);
      const text = slide.code
        .replace(/\r\n?/g, "\n")
        .replace(/\t/g, "    ")
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
        // Blank lines around the code don't count; whitespace alone is no code.
        .replace(/^\s*\n/, "")
        .replace(/\s+$/, "");
      code = text ? text.split("\n") : [];
      if (code.length > LIMITS.codeLines) {
        throw new StoryboardError(
          `${n} code has more than ${LIMITS.codeLines} lines`,
        );
      }
      code = code.map((line) =>
        line.length > LIMITS.codeLineChars
          ? `${line.slice(0, LIMITS.codeLineChars - 1)}…`
          : line,
      );
    }
    const visual = code.length ? null : cleanVisual(slide.visual);
    return { heading, narration, points: cleanPoints, code, visual };
  });
  const intro = optionalText(input.intro, LIMITS.intro, "intro").replace(
    /\s+/g,
    " ",
  );
  const outro = optionalText(input.outro, LIMITS.outro, "outro").replace(
    /\s+/g,
    " ",
  );
  const voice = input.voice ?? "af_heart";
  if (!VOICES.includes(voice))
    throw new StoryboardError(`voice must be one of ${VOICES.join(", ")}`);
  return { title, slides, intro, outro, voice };
}

/** Splits narration into sentences, so pictures can appear on the right words. */
export function sentences(text) {
  const parts = text
    .split(/(?<=[.!?])\s+(?=\S)/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text];
}

/** Wraps text to lines of at most `max` characters, breaking at spaces. */
export function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= max) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
    while (line.length > max) {
      lines.push(line.slice(0, max));
      line = line.slice(max);
    }
  }
  if (line) lines.push(line);
  return lines;
}

// About 0.6 em per character for DejaVu Sans (a wide font); keeps wrapped text inside its column.
const charsFor = (width, size) =>
  Math.max(10, Math.floor(width / (size * 0.6)));

function headingElements(text) {
  const lines = wrap(text, charsFor(W - 2 * MARGIN, 40)).slice(0, 2);
  const y = 96;
  return [
    {
      type: "text",
      text: lines.join("\n"),
      x: MARGIN,
      y,
      size: 40,
      bold: true,
      fill: C.text,
      lineHeight: 1.2,
      appear: { t: 0.1, effect: "up", dur: 0.4 },
    },
    {
      type: "line",
      x1: MARGIN,
      y1: y + 22 + (lines.length - 1) * 48,
      x2: MARGIN + 180,
      y2: y + 22 + (lines.length - 1) * 48,
      stroke: C.blue,
      strokeWidth: 5,
      cap: "round",
      appear: { t: 0.3, effect: "draw", dur: 0.5 },
    },
  ];
}

// Captions use the bottom ~90 px, so slide content must end above this line.
const CONTENT_BOTTOM = H - 100;

function pointElements(points, cueCount, width, top) {
  // Largest font size whose wrapped points still fit above the captions.
  let size = 27;
  for (const candidate of [27, 24, 21, 19, 17]) {
    size = candidate;
    const max = charsFor(width - 40, candidate);
    const height = points.reduce(
      (sum, p) => sum + wrap(p, max).length * candidate * 1.35 + 26,
      0,
    );
    if (top + height - 26 <= CONTENT_BOTTOM) break;
  }
  const lineGap = size * 1.35;
  const max = charsFor(width - 40, size);
  const elements = [];
  let y = top;
  points.forEach((point, i) => {
    // Point i appears with sentence i, or spread over the scene when there are more points than sentences.
    const t =
      i < cueCount ? `@${i}` : `${Math.round((100 * i) / points.length)}%`;
    const lines = wrap(point, max);
    elements.push({
      type: "group",
      x: 0,
      y: 0,
      appear: { t, effect: "up", dur: 0.4 },
      children: [
        {
          type: "circle",
          cx: MARGIN + 9,
          cy: y - size * 0.33,
          r: 7,
          fill: C.blue,
        },
        {
          type: "text",
          text: lines.join("\n"),
          x: MARGIN + 32,
          y,
          size,
          fill: C.text,
          lineHeight: 1.35,
        },
      ],
    });
    y += lines.length * lineGap + 26;
  });
  return elements;
}

function codeElement(code, x, top) {
  return {
    type: "code",
    x,
    y: top - 30,
    w: W - MARGIN - x,
    size: 19,
    lineHeight: 1.45,
    lines: code,
    appear: { t: "@0", effect: "fade", dur: 0.5 },
    reveal: 0,
    keyframes: [{ t: "@0", dur: 1.5, reveal: 1, ease: "linear" }],
  };
}

// When part i of n should appear: with sentence i, or spread over the scene
// when there are more parts than sentences.
const cueAt = (i, n, cueCount) =>
  i < cueCount ? `@${i}` : `${Math.round((100 * i) / n)}%`;

/**
 * A time a little after `t`. Cue times take a seconds offset ("@1+0.5"), but
 * scene percentages don't ("67%+0.5" would read as 67 seconds), so those move
 * on by a few percent instead.
 */
export function shortlyAfter(t, seconds) {
  const percent = /^(\d+(?:\.\d+)?)%$/.exec(t);
  if (!percent) return `${t}+${seconds}`;
  return `${Math.min(99, Number(percent[1]) + 3)}%`;
}

/** Multi-line text centered on (cx, cy). */
function centeredText(lines, cx, cy, size, extra = {}) {
  const lh = 1.25;
  return {
    type: "text",
    text: lines.join("\n"),
    x: cx,
    y: cy - ((lines.length - 1) * size * lh) / 2 + size * 0.35,
    size,
    fill: C.text,
    align: "center",
    lineHeight: lh,
    ...extra,
  };
}

/** Largest size (from `sizes`) at which `text` wraps into `maxLines` inside `width` without splitting a word. */
function fitText(text, width, sizes, maxLines) {
  const longest = Math.max(...text.split(" ").map((word) => word.length));
  for (const size of sizes) {
    const max = Math.floor(width / (size * 0.6));
    if (longest > max) continue;
    const lines = wrap(text, max);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  const lines = wrap(text, charsFor(width, size)).slice(0, maxLines);
  const last = lines.length - 1;
  lines[last] =
    `${lines[last].slice(0, Math.max(1, charsFor(width, size) - 1))}…`;
  return { size, lines };
}

// Process steps as boxes joined by arrows. The box being talked about lights up.
function flowElements(labels, cueCount, box) {
  const n = labels.length;
  const horizontal = box.w >= 900;
  const gap = horizontal ? 60 : 36;
  const bw = horizontal ? (box.w - (n - 1) * gap) / n : box.w;
  const bh = horizontal ? 130 : Math.min(78, (box.h - (n - 1) * gap) / n);
  const total = horizontal ? bh : n * bh + (n - 1) * gap;
  const top = box.y + (box.h - total) / 2;
  const elements = [];
  labels.forEach((label, i) => {
    const x = horizontal ? box.x + i * (bw + gap) : box.x;
    const y = horizontal ? top : top + i * (bh + gap);
    const t = cueAt(i, n, cueCount);
    const next = i + 1 < n ? cueAt(i + 1, n, cueCount) : null;
    const { size, lines } = fitText(
      label,
      bw - 24,
      [24, 21, 18, 16],
      horizontal ? 3 : 2,
    );
    const on = { fill: C.blueFill, stroke: C.blue };
    const off = { fill: C.panel, stroke: C.line };
    elements.push({
      type: "group",
      x: 0,
      y: 0,
      // A group grows from (0, 0) by default; grow each box from its own center.
      origin: [x + bw / 2, y + bh / 2],
      appear: { t, effect: "pop", dur: 0.4 },
      children: [
        {
          type: "rect",
          x,
          y,
          w: bw,
          h: bh,
          rx: 14,
          ...on,
          strokeWidth: 3,
          keyframes: next ? [{ t: next, dur: 0.4, ...off }] : [],
        },
        centeredText(lines, x + bw / 2, y + bh / 2, size),
      ],
    });
    if (i > 0) {
      const arrow = horizontal
        ? { x1: x - gap + 8, y1: y + bh / 2, x2: x - 8, y2: y + bh / 2 }
        : { x1: x + bw / 2, y1: y - gap + 6, x2: x + bw / 2, y2: y - 6 };
      elements.push({
        type: "arrow",
        ...arrow,
        color: C.dim,
        width: 3,
        head: 12,
        appear: { t, effect: "draw", dur: 0.4 },
      });
    }
  });
  return elements;
}

function formatValue(v) {
  if (Number.isInteger(v)) return v.toLocaleString("en-US");
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

// A bar chart whose bars grow one by one as they are talked about.
function barElements(labels, values, cueCount, box) {
  const n = labels.length;
  const rowH = Math.min(72, box.h / n);
  const top = box.y + (box.h - rowH * n) / 2;
  const labelW = Math.round(box.w * 0.36);
  const valueW = 110;
  const barX = box.x + labelW + 16;
  const barMax = box.w - labelW - 16 - valueW;
  const biggest = Math.max(...values) || 1;
  const elements = [];
  labels.forEach((label, i) => {
    const t = cueAt(i, n, cueCount);
    const cy = top + i * rowH + rowH / 2;
    const bh = Math.max(18, rowH * 0.55);
    const w = Math.max(4, (values[i] / biggest) * barMax);
    const { size, lines } = fitText(label, labelW, [22, 19, 17], 1);
    elements.push(
      {
        type: "text",
        text: lines[0],
        x: box.x + labelW,
        y: cy + size * 0.35,
        size,
        fill: C.text,
        align: "right",
        appear: { t, effect: "fade", dur: 0.3 },
      },
      {
        type: "rect",
        x: barX,
        y: cy - bh / 2,
        w: 0,
        h: bh,
        rx: 6,
        fill: C.blue,
        keyframes: [{ t, dur: 0.7, w, ease: "out" }],
      },
      {
        type: "text",
        text: formatValue(values[i]),
        x: barX + w + 12,
        y: cy + 8,
        size: 21,
        bold: true,
        fill: C.text,
        appear: { t: shortlyAfter(t, 0.5), effect: "fade", dur: 0.3 },
      },
    );
  });
  // Baseline the bars grow from.
  elements.unshift({
    type: "line",
    x1: barX,
    y1: top - 6,
    x2: barX,
    y2: top + rowH * n + 6,
    stroke: C.line,
    strokeWidth: 2,
  });
  return elements;
}

/** Estimated width of bold DejaVu Sans text, rounded up so text never runs past its box. */
export function boldWidth(text, size) {
  let em = 0;
  for (const ch of text) em += /[mwMW@%…]/.test(ch) ? 1.12 : /[A-Z]/.test(ch) ? 0.86 : 0.73;
  return em * size;
}

/** Splits `text` at a space into one or two lines of at most `width`, or null when it doesn't fit. */
function cellLines(text, width, size) {
  const fits = (line) => boldWidth(line, size) <= width;
  if (fits(text)) return [text];
  const words = text.split(" ");
  for (let i = words.length - 1; i > 0; i--) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    if (lines.every(fits)) return lines;
  }
  return null;
}

/**
 * One text size and cell size for a whole row: numbers get square cells, and
 * words widen the cells first, then wrap or shrink. Only a word too long for
 * the smallest size is cut.
 */
export function fitCells(labels, width, gap) {
  const n = labels.length;
  const maxW = Math.min(190, (width - (n - 1) * gap) / n);
  const h = Math.min(88, maxW);
  const room = maxW - 16;
  const smallest = 14;
  for (let size = 30; size >= smallest; size -= 2) {
    const lines = labels.map((label) => cellLines(label, room, size));
    if (lines.some((l) => !l || l.length * size * 1.25 > h - 8)) continue;
    const widest = Math.max(...lines.flat().map((line) => boldWidth(line, size)));
    return { w: Math.min(maxW, Math.max(h, widest + 16)), h, size, lines };
  }
  const lines = labels.map((label) => {
    let text = label;
    while (text && boldWidth(`${text}…`, smallest) > room) text = text.slice(0, -1);
    return boldWidth(label, smallest) <= room ? [label] : [`${text.trim()}…`];
  });
  return { w: maxW, h, size: smallest, lines };
}

// A row of array cells with index numbers. Each step highlights some cells and shows a note.
function arrayElements(labels, steps, cueCount, box) {
  const n = labels.length;
  const gap = 8;
  const cells = fitCells(labels, box.w, gap);
  const rowW = n * cells.w + (n - 1) * gap;
  const x0 = box.x + (box.w - rowW) / 2;
  const y0 = box.y + Math.min(60, box.h * 0.15);
  const times = steps.map((_, k) => cueAt(k, steps.length, cueCount));
  const elements = [];
  labels.forEach((_, i) => {
    const x = x0 + i * (cells.w + gap);
    const keyframes = steps.map((step, k) => {
      const on = step.focus.includes(i);
      return {
        t: times[k],
        dur: 0.3,
        fill: on ? C.markFill : C.panel,
        stroke: on ? C.mark : C.line,
      };
    });
    elements.push(
      {
        type: "box",
        x,
        y: y0,
        w: cells.w,
        h: cells.h,
        rx: 10,
        text: "",
        fill: C.panel,
        stroke: C.line,
        strokeWidth: 3,
        appear: { t: 0.2 + i * 0.06, effect: "pop", dur: 0.3 },
        keyframes,
      },
      centeredText(cells.lines[i], x + cells.w / 2, y0 + cells.h / 2, cells.size, {
        bold: true,
        appear: { t: 0.2 + i * 0.06, effect: "fade", dur: 0.3 },
      }),
      {
        type: "text",
        text: String(i),
        x: x + cells.w / 2,
        y: y0 + cells.h + 26,
        size: 16,
        fill: C.dim,
        align: "center",
        appear: { t: 0.4 + i * 0.06, effect: "fade", dur: 0.3 },
      },
    );
  });
  const notes = steps.map((s) => s.note);
  if (notes.some(Boolean)) {
    const width = Math.min(box.w, 900);
    const fitted = notes.map((note) =>
      fitText(note || " ", width, [26, 22], 2),
    );
    const size = Math.min(...fitted.map((f) => f.size));
    elements.push({
      type: "text",
      text: fitted[0].lines.join("\n"),
      x: box.x + box.w / 2,
      y: y0 + cells.h + 100,
      size,
      fill: C.text,
      align: "center",
      lineHeight: 1.3,
      appear: { t: times[0], effect: "fade", dur: 0.3 },
      keyframes: fitted
        .slice(1)
        .map((f, k) => ({ t: times[k + 1], dur: 0, text: f.lines.join("\n") })),
    });
  }
  return elements;
}

function visualElements(visual, cueCount, box) {
  if (visual.kind === "flow") return flowElements(visual.labels, cueCount, box);
  if (visual.kind === "bars")
    return barElements(visual.labels, visual.values, cueCount, box);
  return arrayElements(visual.labels, visual.steps, cueCount, box);
}

function slideScene(slide, index) {
  const lines = sentences(slide.narration);
  const narration = lines.map((say, i) => ({ say, cue: `s${i}` }));
  const elements = [...headingElements(slide.heading)];
  const top = 210;
  const area = { y: top - 30, h: CONTENT_BOTTOM - (top - 30) };
  if (slide.code.length && !slide.points.length) {
    // Code alone gets the whole width.
    elements.push(codeElement(slide.code, MARGIN, top));
  } else if (slide.code.length) {
    const split = 560;
    elements.push(
      ...pointElements(slide.points, lines.length, split - MARGIN, top),
    );
    elements.push(codeElement(slide.code, split + 24, top));
  } else if (slide.visual && slide.points.length) {
    // Points on the left, the picture on the right.
    const split = 520;
    elements.push(
      ...pointElements(slide.points, lines.length, split - MARGIN, top),
    );
    elements.push(
      ...visualElements(slide.visual, lines.length, {
        x: split + 40,
        w: W - MARGIN - split - 40,
        ...area,
      }),
    );
  } else if (slide.visual) {
    elements.push(
      ...visualElements(slide.visual, lines.length, {
        x: MARGIN,
        w: W - 2 * MARGIN,
        ...area,
      }),
    );
  } else {
    elements.push(
      ...pointElements(slide.points, lines.length, W - 2 * MARGIN, top),
    );
  }
  // A small slide counter in the corner.
  elements.push({
    type: "text",
    text: `${index + 1}`,
    x: W - MARGIN,
    y: 70,
    size: 20,
    fill: C.dim,
    align: "right",
  });
  return { name: `slide-${index + 1}`, narration, elements };
}

function titleScene(title, intro) {
  const lines = wrap(title, charsFor(W - 2 * MARGIN, 56)).slice(0, 3);
  const y = H / 2 - ((lines.length - 1) * 66) / 2 - 20;
  return {
    name: "title",
    narration: sentences(intro || `Let's learn about ${title}.`),
    elements: [
      { type: "rect", x: 0, y: 0, w: W, h: 10, fill: C.blue },
      {
        type: "text",
        text: lines.join("\n"),
        x: W / 2,
        y,
        size: 56,
        bold: true,
        fill: C.text,
        align: "center",
        lineHeight: 1.18,
        appear: { t: 0.2, effect: "up", dur: 0.6 },
      },
      {
        type: "line",
        x1: W / 2 - 90,
        y1: y + 40 + (lines.length - 1) * 66,
        x2: W / 2 + 90,
        y2: y + 40 + (lines.length - 1) * 66,
        stroke: C.blue,
        strokeWidth: 5,
        cap: "round",
        appear: { t: 0.6, effect: "draw", dur: 0.6 },
      },
    ],
  };
}

function recapScene(slides, outro) {
  // Every slide gets a row; rows close up when there are more than six.
  const rows = slides;
  const gap = Math.min(62, Math.floor((CONTENT_BOTTOM - 220) / rows.length));
  const size = gap < 56 ? 23 : 26;
  const elements = [...headingElements("Recap")];
  rows.forEach((slide, i) => {
    const y = 220 + i * gap;
    elements.push({
      type: "group",
      x: 0,
      y: 0,
      appear: { t: 0.4 + i * 0.35, effect: "up", dur: 0.35 },
      children: [
        {
          type: "circle",
          cx: MARGIN + 14,
          cy: y - 9,
          r: 14,
          fill: C.blueFill,
          stroke: C.blue,
          strokeWidth: 2,
        },
        {
          type: "text",
          text: `${i + 1}`,
          x: MARGIN + 14,
          y: y - 1,
          size: 16,
          bold: true,
          fill: C.blue,
          align: "center",
        },
        {
          type: "text",
          text: wrap(slide.heading, charsFor(W - 2 * MARGIN - 50, size))[0],
          x: MARGIN + 46,
          y,
          size,
          fill: C.text,
        },
      ],
    });
  });
  return { name: "recap", narration: sentences(outro), elements };
}

/**
 * Builds the full Vector Video scene object for a checked storyboard.
 * `fonts` lists .ttf files to load: a slim Linux image has no font discovery,
 * so the server names its installed fonts instead of relying on system lookup.
 */
export function buildScene(
  storyboard,
  { font = "DejaVu Sans", mono = "DejaVu Sans Mono", fonts = [] } = {},
) {
  const sb = validateStoryboard(storyboard);
  const scenes = [titleScene(sb.title, sb.intro), ...sb.slides.map(slideScene)];
  if (sb.outro) scenes.push(recapScene(sb.slides, sb.outro));
  return {
    width: W,
    height: H,
    fps: 30,
    theme: "light",
    font,
    mono,
    fonts,
    tts: "auto",
    voice: sb.voice,
    captions: true,
    scenes,
  };
}
