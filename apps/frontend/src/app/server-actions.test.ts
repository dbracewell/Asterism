import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

// US-139.2: production builds hide a thrown server action's message; the
// browser gets minified React error 441 instead. Server actions return
// `{ ok: false, error }` for anything a person should read, so no server
// action module throws. A throw inside a helper it calls still reaches the
// caller: callers turn any rejection into a plain message.
const root = join(process.cwd(), "src");
const directive = /^\s*["']use server["'];?/m;

function files(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (relative(root, path) === "lib/client") return [];
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

/** Source without comments (lines kept), so prose about throwing doesn't count. */
function code(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ""))
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const actions = files(root).filter((path) =>
  directive.test(readFileSync(path, "utf8")),
);

it("finds the server action modules", () => {
  expect(actions.map((path) => relative(root, path)).sort()).toEqual([
    "features/auth/server/account-lifecycle.ts",
    "features/auth/server/actions.ts",
    "features/theme/server/actions.ts",
  ]);
});

it("returns server action errors instead of throwing them", () => {
  const throwing = actions.flatMap((path) =>
    code(readFileSync(path, "utf8"))
      .split("\n")
      .flatMap((line, index) =>
        /\bthrow\b/.test(line) ? [`${relative(root, path)}:${index + 1}`] : [],
      ),
  );
  expect(throwing).toEqual([]);
});
