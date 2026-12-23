// Models often write LaTeX math as \( ... \) and \[ ... \], but remark-math
// only reads dollar signs, and Markdown turns \[ into a plain [.

// What can come before a block on its line: indents, quotes and list markers.
const PREFIX = String.raw`(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*`;
const BLANK_LINE = String.raw`\n[ \t\r]*\n`;

const CODE_OR_MATH = new RegExp(
  [
    // Code comes first, so math inside it is matched as code and left alone. An
    // unclosed fence runs to the end, as it does while a reply is streaming.
    String.raw`^${PREFIX}(?<fence>${"`"}{3,}|~{3,})[^\n]*(?:\n(?![ \t>]*\k<fence>[${"`"}~]*[ \t]*$)[^\n]*)*(?:\n[ \t>]*\k<fence>[${"`"}~]*[ \t]*$)?`,
    String.raw`(?<!${"`"})(?<ticks>${"`"}+)(?!${"`"})(?:(?!${BLANK_LINE})[^])*?(?<!${"`"})\k<ticks>(?!${"`"})`,
    // An escaped backslash: \\( is not a delimiter.
    String.raw`\\\\`,
    // Math never crosses a blank line. "\\" is a line break inside math, so a
    // backslash is read together with the character after it.
    String.raw`\\\((?<inline>(?:(?!${BLANK_LINE})(?:[^\\]|\\[^)]))+?)\\\)`,
    // \[text\](url) and [\[1\]](url) are escaped brackets, not math.
    String.raw`\\\[(?<display>(?:(?!${BLANK_LINE})(?:[^\\]|\\[^\]]))+?)\\\](?![(\]])`,
  ].join("|"),
  "gm",
);

const LINE_PREFIX = new RegExp(`^${PREFIX}`);

/** Rewrites \( \) and \[ \] math with the dollar signs remark-math reads. */
export function dollarMath(content: string): string {
  if (!/\\[([]/.test(content)) return content;
  return content.replace(CODE_OR_MATH, (match, ...args) => {
    const groups = args.at(-1) as Record<string, string | undefined>;
    const offset = args.at(-3) as number;
    const math = (groups.inline ?? groups.display)?.trim();
    if (!math) return match;

    const lineStart = content.lastIndexOf("\n", offset - 1) + 1;
    const before = content.slice(lineStart, offset);
    const prefix = LINE_PREFIX.exec(before)?.[0] ?? "";
    const quoted = prefix.includes(">");
    const lines = math
      .split(/\r?\n/)
      .map((line) => line.replace(quoted ? /^[ \t>]+/ : /^[ \t]+/, ""));

    // Two dollar signs, so a single \$ inside the math doesn't end it. A table
    // row has to stay on one line.
    const tableRow = before.slice(prefix.length).startsWith("|");
    if (groups.inline || tableRow) return `$$ ${lines.join(" ")} $$`;

    // Display math needs its own lines, inside the same list item or quote.
    const indent = prefix.replace(/[^\s>]/g, " ");
    const rest = content.slice(offset + match.length);
    return [
      before === prefix ? "$$" : `\n${indent}$$`,
      ...lines.map((line) => indent + line),
      `${indent}$$` + (/^[ \t]*(?:\r?\n|$)/.test(rest) ? "" : `\n${indent}`),
    ].join("\n");
  });
}
