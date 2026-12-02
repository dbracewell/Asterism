// US-137.2: the install files attached to each release.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, test } from "node:test";

import {
  checksums,
  PLACEHOLDER,
  stampInstallScript,
  verifyAssets,
  writeAssets,
} from "../scripts/release-assets.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const INSTALL = readFileSync(join(ROOT, "scripts", "install.sh"), "utf8");
const directories = [];
function scratch() {
  const directory = mkdtempSync(join(tmpdir(), "asterism-release-assets-"));
  directories.push(directory);
  return directory;
}
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

test("stamping writes the version and leaves only the unstamped-copy check", () => {
  const stamped = stampInstallScript(INSTALL, "1.2.3");
  assert.match(stamped, /^STAMPED_VERSION="1\.2\.3"$/m);
  const remaining = stamped
    .split("\n")
    .filter((line) => line.includes(PLACEHOLDER));
  assert.equal(remaining.length, 1);
  assert.throws(() => stampInstallScript(INSTALL, "v1.2.3"), /Not a release/);
  assert.throws(
    () => stampInstallScript(stamped, "1.2.4"),
    /no STAMPED_VERSION/,
  );
  assert.throws(
    () => stampInstallScript(`${INSTALL}\necho ${PLACEHOLDER}\n`, "1.2.3"),
    /somewhere unexpected/,
  );
});

test("writes the three files, and they verify", () => {
  const directory = scratch();
  assert.deepEqual(writeAssets(directory, "1.2.3"), [
    "install.sh",
    "docker-compose.yml",
    "SHA256SUMS",
  ]);
  assert.equal(
    readFileSync(join(directory, "docker-compose.yml"), "utf8"),
    readFileSync(join(ROOT, "docker-compose.yml"), "utf8"),
  );
  assert.match(
    readFileSync(join(directory, "SHA256SUMS"), "utf8"),
    /^[0-9a-f]{64} {2}install\.sh\n[0-9a-f]{64} {2}docker-compose\.yml\n$/,
  );
  verifyAssets(directory, "1.2.3");
});

test("verification refuses a changed file, a missing entry or another version", () => {
  const directory = scratch();
  writeAssets(directory, "1.2.3");
  assert.throws(
    () => verifyAssets(directory, "1.2.4"),
    /doesn't name version 1\.2\.4/,
  );

  const compose = join(directory, "docker-compose.yml");
  writeFileSync(compose, `${readFileSync(compose, "utf8")}# changed\n`);
  assert.throws(
    () => verifyAssets(directory, "1.2.3"),
    /docker-compose\.yml doesn't match/,
  );

  writeFileSync(
    join(directory, "SHA256SUMS"),
    checksums([
      {
        name: "install.sh",
        content: readFileSync(join(directory, "install.sh")),
      },
    ]),
  );
  assert.throws(
    () => verifyAssets(directory, "1.2.3"),
    /no entry for docker-compose\.yml/,
  );
});

test("the stamped script installs its own version with nothing but the files it was attached with", async () => {
  const assets = scratch();
  writeAssets(assets, "1.2.3");
  const server = createServer((request, response) => {
    try {
      response.end(readFileSync(join(assets, request.url.slice(1))));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const place = scratch();
  const bin = join(place, "bin");
  mkdirSync(bin);
  // Just enough docker for a fresh install; it records the setup command.
  writeFileSync(
    join(bin, "docker"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "${join(place, "docker.log")}"
case "$1 $2" in
  "compose config") echo "name: install" ;;
  "volume inspect") exit 1 ;;
  "compose ps") echo stub ;;
  "inspect --format") echo healthy ;;
  run*) out=""; prev=""; for a in "$@"; do [ "$prev" = -v ] && out="\${a%:/out}"; prev="$a"; done
        printf 'ASTERISM_VERSION=1.2.3\\nPUBLIC_URL=http://localhost:3000\\n' > "$out/.env" ;;
esac
`,
  );
  chmodSync(join(bin, "docker"), 0o755);
  try {
    const result = await new Promise((resolve) =>
      execFile(
        "bash",
        [join(assets, "install.sh"), "--yes", "--dir", join(place, "install")],
        {
          env: {
            PATH: `${bin}:${process.env.PATH}`,
            HOME: place,
            ASTERISM_INSTALL_BASE_URL: `http://127.0.0.1:${server.address().port}`,
          },
        },
        (error, _stdout, stderr) =>
          resolve({ status: error ? error.code : 0, stderr }),
      ),
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      readFileSync(join(place, "docker.log"), "utf8"),
      /asterism:1\.2\.3 setup --version 1\.2\.3/,
    );
    assert.match(result.stderr, /Asterism 1\.2\.3 is running/);
  } finally {
    server.close();
  }
});

test("a rehearsal builds the install files; a tag attaches and checks them", () => {
  const workflow = readFileSync(
    join(ROOT, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const jobs = workflow.split(/\n  (?=[a-z-]+:\n)/).slice(1);
  const version = jobs.find((job) => job.startsWith("version:"));
  const page = jobs.find((job) => job.startsWith("release-page:"));
  assert.match(
    version,
    /release-assets\.mjs "\$\{\{ steps\.version\.outputs\.version \}\}" --out/,
  );
  assert.match(page, /release-assets\.mjs "\$VERSION" --out/);
  assert.match(page, /gh release upload "\$TAG" "\$\{files\[@\]\}" --clobber/);
  assert.match(page, /gh release create .*"\$\{files\[@\]\}"/);
  assert.match(page, /release-assets\.mjs "\$VERSION" --verify/);
});
