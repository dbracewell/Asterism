import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

test("the server-side math HTML parser handles consecutive low surrogates", async () => {
  let dependency = realpathSync("apps/frontend/node_modules/rehype-katex");
  for (const name of [
    "hast-util-from-html-isomorphic",
    "hast-util-from-html",
  ]) {
    dependency = realpathSync(join(dependency, "..", name));
  }
  const { fromHtml } = await import(
    pathToFileURL(join(dependency, "index.js"))
  );
  const tree = fromHtml("<p>A &amp; B \udc00\udc00</p>", { fragment: true });

  assert.equal(tree.children[0].tagName, "p");
  assert.equal(tree.children[0].children[0].value, "A & B \udc00\udc00");
});
