import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import katex from "katex";
import { afterEach, expect, it } from "vitest";
import { markdownMathOptions } from "./policy";

// EPIC-138: KaTeX before 0.18.2 read options such as `trust` through the
// prototype chain, so a polluted Object.prototype could switch trust on.
// rehype-katex and remark-math ask for ^0.16, so pnpm-workspace.yaml overrides
// them onto the app's KaTeX.

const prototype = Object.prototype as Record<string, unknown>;
afterEach(() => {
  delete prototype.trust;
  delete prototype.strict;
});

it("renders chat math with the app's KaTeX, not an older copy", () => {
  // pnpm installs a package's dependencies next to it.
  const rehypeKatex = realpathSync(
    join(process.cwd(), "node_modules/rehype-katex"),
  );
  const used = JSON.parse(
    readFileSync(join(rehypeKatex, "../katex/package.json"), "utf8"),
  ) as { version: string };
  expect(used.version).toBe(katex.version);
  const [major, minor, patch] = katex.version.split(".").map(Number);
  expect(major * 1e6 + minor * 1e3 + patch).toBeGreaterThanOrEqual(18_002);
});

it("keeps trust-gated commands off even with a polluted prototype", () => {
  prototype.trust = true;
  prototype.strict = "ignore";
  const html = [
    String.raw`\href{https://example.test/a}{a}`,
    String.raw`\url{https://example.test/b}`,
    String.raw`\htmlClass{pwned}{c}`,
    String.raw`\htmlData{x=1}{d}`,
  ]
    .map((source) => katex.renderToString(source, markdownMathOptions))
    .join("\n");
  expect(html).toContain("katex");
  // Rejected commands come back as error text that echoes the source.
  expect(html).not.toMatch(/<a\b|href=|class="[^"]*pwned|data-x=/);
});
