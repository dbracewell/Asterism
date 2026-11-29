#!/usr/bin/env node
// Parse every ```mermaid block under docs/ with the frontend's own mermaid, so
// a diagram that GitHub would render as an error fails `pnpm docs:check`.
// mermaid needs a DOM to load; jsdom (a frontend dev dependency) provides one.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "apps", "frontend", "package.json"));
// Historical records keep the diagrams they were written with.
const skipped = new Set(["archive", "node_modules"]);

function markdownFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!skipped.has(entry.name)) files.push(...markdownFiles(path));
    } else if (entry.name.endsWith(".md")) files.push(path);
  }
  return files.sort();
}

const { JSDOM } = require("jsdom");
const { window } = new JSDOM("<!doctype html><body></body>");
globalThis.window = window;
globalThis.document = window.document;
const { default: mermaid } = await import(require.resolve("mermaid"));
mermaid.initialize({ startOnLoad: false });

let blocks = 0;
const problems = [];
for (const file of markdownFiles(join(root, "docs"))) {
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(/^```mermaid\n([\s\S]*?)^```/gm)) {
    blocks += 1;
    const line = text.slice(0, match.index).split("\n").length;
    try {
      await mermaid.parse(match[1]);
    } catch (error) {
      const reason = String(error?.message ?? error).split("\n")[0];
      problems.push(`${relative(root, file)}:${line}: ${reason}`);
    }
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} Mermaid diagram(s) don't parse.`);
  process.exit(1);
}
console.log(`All ${blocks} Mermaid diagrams parse.`);
