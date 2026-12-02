#!/usr/bin/env node
// US-137.2: the files attached to each GitHub Release for the one-command
// install: install.sh with the release's version written in, that tag's
// docker-compose.yml, and SHA256SUMS for both.
//
//   node scripts/release-assets.mjs <version> --out <dir>
//   node scripts/release-assets.mjs <version> --verify <dir>
//
// It checks what it wrote before returning: the script names the version and
// has no placeholder left, and every checksum matches its file. --verify runs
// the same check on assets downloaded back from the release.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const PLACEHOLDER = "__ASTERISM_VERSION__";
export const ASSETS = ["install.sh", "docker-compose.yml"];
const STAMP_LINE = /^STAMPED_VERSION="([^"]*)"$/m;
const VERSION = /^\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.-]+)?$/;

/** install.sh with its version written in; refuses a script it can't stamp. */
export function stampInstallScript(text, version) {
  if (!VERSION.test(version))
    throw new Error(`Not a release version: ${version}`);
  if (text.match(STAMP_LINE)?.[1] !== PLACEHOLDER) {
    throw new Error(`install.sh has no STAMPED_VERSION="${PLACEHOLDER}" line`);
  }
  const stamped = text.replace(STAMP_LINE, `STAMPED_VERSION="${version}"`);
  const remaining = stamped
    .split("\n")
    .filter((line) => line.includes(PLACEHOLDER));
  // The script's own check for an unstamped copy compares with the placeholder.
  if (
    remaining.length !== 1 ||
    !remaining[0].includes('"$VERSION" != "__ASTERISM_VERSION__"')
  ) {
    throw new Error(
      "install.sh uses the version placeholder somewhere unexpected",
    );
  }
  return stamped;
}

export function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

/** sha256sum's format: "<hash>  <name>", one line per file, in the given order. */
export function checksums(files) {
  return files
    .map(({ name, content }) => `${sha256(content)}  ${name}\n`)
    .join("");
}

/** Checks a written set of assets against SHA256SUMS and the version. */
export function verifyAssets(directory, version) {
  const sums = readFileSync(join(directory, "SHA256SUMS"), "utf8");
  const listed = new Map(
    sums
      .trim()
      .split("\n")
      .map((line) => {
        const [hash, name] = line.split(/\s+\*?/);
        return [name, hash];
      }),
  );
  for (const name of ASSETS) {
    const hash = listed.get(name);
    if (!hash) throw new Error(`SHA256SUMS has no entry for ${name}`);
    if (hash !== sha256(readFileSync(join(directory, name)))) {
      throw new Error(`${name} doesn't match SHA256SUMS`);
    }
  }
  const script = readFileSync(join(directory, "install.sh"), "utf8");
  if (script.match(STAMP_LINE)?.[1] !== version) {
    throw new Error(`install.sh doesn't name version ${version}`);
  }
}

export function writeAssets(directory, version, root = ROOT) {
  const files = [
    {
      name: "install.sh",
      content: stampInstallScript(
        readFileSync(join(root, "scripts", "install.sh"), "utf8"),
        version,
      ),
    },
    {
      name: "docker-compose.yml",
      content: readFileSync(join(root, "docker-compose.yml"), "utf8"),
    },
  ];
  mkdirSync(directory, { recursive: true });
  for (const { name, content } of files) {
    writeFileSync(join(directory, name), content, {
      mode: name.endsWith(".sh") ? 0o755 : 0o644,
    });
  }
  writeFileSync(join(directory, "SHA256SUMS"), checksums(files));
  verifyAssets(directory, version);
  return [...files.map(({ name }) => name), "SHA256SUMS"];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { out: { type: "string" }, verify: { type: "string" } },
    });
    const [version] = positionals;
    if (!version || Boolean(values.out) === Boolean(values.verify)) {
      console.error(
        "Usage: node scripts/release-assets.mjs <version> (--out <dir> | --verify <dir>)",
      );
      process.exit(2);
    }
    if (values.verify) {
      verifyAssets(values.verify, version);
      console.log(
        `The install files in ${values.verify} are for ${version} and match SHA256SUMS.`,
      );
    } else {
      for (const name of writeAssets(values.out, version))
        console.log(join(values.out, name));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
