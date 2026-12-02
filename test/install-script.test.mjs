// US-137.1: the one-command install script, run against a stub `docker` and a
// local server for the release assets. `pnpm check:install` runs it for real.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, afterEach, before, test } from "node:test";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(ROOT, "scripts", "install.sh");
const COMPOSE = readFileSync(join(ROOT, "docker-compose.yml"), "utf8");
const VERSION = "9.8.7";

// Logs each call, and answers the commands install.sh uses. `run … setup`
// writes a stand-in .env the way the image's setup command would.
const STUB_DOCKER = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUB_LOG"
case "$1" in
  info) exit 0 ;;
  volume) [ "\${STUB_VOLUME_EXISTS:-}" = 1 ]; exit ;;
  inspect) echo "\${STUB_HEALTH:-healthy}"; exit 0 ;;
  ps) [ -n "\${STUB_PROJECT_DIR:-}" ] && echo "$STUB_PROJECT_DIR"; exit 0 ;;
  run)
    out=""; version=""; url=""; prev=""
    for arg in "$@"; do
      [ "$prev" = -v ] && out="\${arg%:/out}"
      [ "$prev" = --version ] && version="$arg"
      [ "$prev" = --public-url ] && url="$arg"
      prev="$arg"
    done
    (umask 077; printf 'ASTERISM_VERSION=%s\\nPUBLIC_URL=%s\\nSYSTEM_KEY=stub-secret\\n# PORT=3000\\n' \\
      "$version" "\${url:-http://localhost:3000}" > "$out/.env")
    exit 0 ;;
  compose)
    case "$2" in
      version | up | logs) exit 0 ;;
      config) echo "name: $(basename "$PWD" | tr 'A-Z' 'a-z')"; exit 0 ;;
      ps) echo stub-container; exit 0 ;;
    esac ;;
esac
echo "unexpected: docker $*" >&2
exit 99
`;

let server;
let baseUrl;
let assets;
const directories = [];

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function serve(
  compose = COMPOSE,
  sums = `${sha256(compose)}  docker-compose.yml\n`,
) {
  assets = { "/docker-compose.yml": compose, "/SHA256SUMS": sums };
}

before(async () => {
  server = createServer((request, response) => {
    const body = assets?.[request.url];
    response.writeHead(body === undefined ? 404 : 200);
    response.end(body ?? "not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function scratch() {
  const directory = mkdtempSync(join(tmpdir(), "asterism-install-"));
  directories.push(directory);
  const bin = join(directory, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), STUB_DOCKER);
  chmodSync(join(bin, "docker"), 0o755);
  serve();
  return {
    directory,
    install: join(directory, "Install"),
    log: join(directory, "docker.log"),
    bin,
  };
}

/** Runs install.sh with a clean environment; resolves with its exit status and output. */
function run(place, args, extraEnvironment = {}) {
  const environment = {
    PATH: `${place.bin}:${process.env.PATH}`,
    HOME: place.directory,
    STUB_LOG: place.log,
    ASTERISM_INSTALL_BASE_URL: baseUrl,
    ...extraEnvironment,
  };
  return new Promise((resolve) => {
    execFile(
      "bash",
      [SCRIPT, "--dir", place.install, "--version", VERSION, ...args],
      { env: environment, cwd: place.directory },
      (error, stdout, stderr) =>
        resolve({ status: error ? error.code : 0, stdout, stderr }),
    );
  });
}

const calls = (place) =>
  existsSync(place.log)
    ? readFileSync(place.log, "utf8").trim().split("\n")
    : [];

test("a fresh install fetches the compose file, runs setup and starts the app", async () => {
  const place = scratch();
  const result = await run(place, ["--yes"]);
  assert.equal(result.status, 0, result.stderr);

  assert.equal(
    readFileSync(join(place.install, "docker-compose.yml"), "utf8"),
    COMPOSE,
  );
  assert.equal(statSync(join(place.install, ".env")).mode & 0o777, 0o600);
  const log = calls(place);
  const setup = log.find((line) => line.startsWith("run "));
  assert.match(
    setup,
    /ghcr\.io\/dbracewell\/asterism:9\.8\.7 setup --version 9\.8\.7 .*--yes/,
  );
  assert.ok(log.includes("volume inspect install_storage"), log.join("\n"));
  assert.ok(log.includes("compose up -d"));
  assert.match(
    result.stderr,
    /Asterism 9\.8\.7 is running at http:\/\/localhost:3000/,
  );
  assert.doesNotMatch(result.stdout + result.stderr, /stub-secret/);
});

test("a second run keeps .env byte for byte and doesn't run setup again", async () => {
  const place = scratch();
  assert.equal((await run(place, ["--yes"])).status, 0);
  const before = readFileSync(join(place.install, ".env"));
  rmSync(place.log);

  const result = await run(place, [
    "--yes",
    "--public-url",
    "https://other.example",
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readFileSync(join(place.install, ".env")), before);
  assert.ok(!calls(place).some((line) => line.startsWith("run ")));
  assert.match(result.stderr, /apply only to a new install/);
});

test("--port sets PORT in .env, keeps it private, and is the default public URL", async () => {
  const place = scratch();
  const result = await run(place, ["--yes", "--port", "8123"]);
  assert.equal(result.status, 0, result.stderr);
  const environment = readFileSync(join(place.install, ".env"), "utf8");
  assert.match(environment, /^PORT=8123$/m);
  assert.doesNotMatch(environment, /# PORT=/);
  assert.match(environment, /^PUBLIC_URL=http:\/\/localhost:8123$/m);
  assert.equal(statSync(join(place.install, ".env")).mode & 0o777, 0o600);
});

test("an .env for another version stops it without changes", async () => {
  const place = scratch();
  mkdirSync(place.install);
  const text = "ASTERISM_VERSION=1.0.0\nSYSTEM_KEY=keep\n";
  writeFileSync(join(place.install, ".env"), text, { mode: 0o600 });

  const result = await run(place, ["--yes"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /for version 1\.0\.0, not 9\.8\.7/);
  assert.equal(readFileSync(join(place.install, ".env"), "utf8"), text);
  assert.ok(!existsSync(join(place.install, "docker-compose.yml")));
  assert.ok(!calls(place).some((line) => /^(run|compose up)/.test(line)));
});

test("an exported Compose variable stops it before anything runs, naming only the variable", async () => {
  const place = scratch();
  const result = await run(place, ["--yes"], { SYSTEM_KEY: "do-not-print" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /exports SYSTEM_KEY/);
  assert.doesNotMatch(result.stderr, /do-not-print/);
  assert.deepEqual(calls(place), []);
  assert.ok(!existsSync(place.install));
});

test("an existing storage volume without .env stops it before setup", async () => {
  const place = scratch();
  const result = await run(place, ["--yes"], { STUB_VOLUME_EXISTS: "1" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /install_storage already holds data/);
  assert.ok(!existsSync(join(place.install, ".env")));
  assert.ok(!calls(place).some((line) => /^(run|compose up)/.test(line)));
});

test("another folder's Compose project of the same name stops it before setup", async () => {
  const place = scratch();
  const result = await run(place, ["--yes"], {
    STUB_PROJECT_DIR: "/somewhere/else/install",
  });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /project 'install' belongs to another install, in \/somewhere\/else\/install/,
  );
  assert.ok(!existsSync(join(place.install, ".env")));
  assert.ok(!calls(place).some((line) => /^(run|compose up)/.test(line)));
  assert.ok(
    calls(place).includes(
      'ps -a --filter label=com.docker.compose.project=install --format {{.Label "com.docker.compose.project.working_dir"}}',
    ),
  );
});

test("its own containers from an earlier run don't stop it", async () => {
  const place = scratch();
  assert.equal((await run(place, ["--yes"])).status, 0);
  const result = await run(place, ["--yes"], {
    STUB_PROJECT_DIR: realpathSync(place.install),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(
    calls(place).filter((line) => line === "compose up -d").length === 2,
  );
});

test("a compose file that doesn't match SHA256SUMS is never written", async () => {
  const place = scratch();
  serve(`${COMPOSE}# tampered\n`, `${sha256(COMPOSE)}  docker-compose.yml\n`);
  const result = await run(place, ["--yes"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /doesn't match SHA256SUMS/);
  assert.ok(!existsSync(join(place.install, "docker-compose.yml")));
  assert.ok(!calls(place).some((line) => /^(run|compose up)/.test(line)));
});

test("a changed local compose file is kept, not replaced", async () => {
  const place = scratch();
  mkdirSync(place.install);
  const mine = `${COMPOSE}# my change\n`;
  writeFileSync(join(place.install, "docker-compose.yml"), mine);
  const result = await run(place, ["--yes"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /differs from release 9\.8\.7's, so it was kept/);
  assert.equal(
    readFileSync(join(place.install, "docker-compose.yml"), "utf8"),
    mine,
  );
});

test("an unhealthy app fails the install and shows the logs", async () => {
  const place = scratch();
  const result = await run(place, ["--yes"], { STUB_HEALTH: "unhealthy" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Asterism is unhealthy/);
  assert.ok(calls(place).includes("compose logs --tail 40 asterism"));
});

test("without a stamped version or --version it refuses", async () => {
  const place = scratch();
  const result = await new Promise((resolve) =>
    execFile(
      "bash",
      [SCRIPT, "--yes"],
      { env: { PATH: process.env.PATH } },
      (error, _out, stderr) =>
        resolve({ status: error ? error.code : 0, stderr }),
    ),
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no release version/);
  assert.deepEqual(calls(place), []);
});

test("it guards every variable docker-compose.yml reads", () => {
  const script = readFileSync(SCRIPT, "utf8");
  const listed = script
    .match(/^COMPOSE_VARIABLES="([^"]+)"$/m)[1]
    .split(" ")
    .sort();
  const read = [
    ...new Set(
      [...COMPOSE.matchAll(/\$\{([A-Z_]+)/g)].map((match) => match[1]),
    ),
  ].sort();
  assert.deepEqual(listed, read);
});

test("it runs nothing unless the whole file arrived", () => {
  const lines = readFileSync(SCRIPT, "utf8").trimEnd().split("\n");
  assert.equal(lines.at(-1), 'main "$@"');
  // Before main, only definitions: no command runs at the top level.
  const body = lines.slice(0, -1).join("\n");
  assert.doesNotMatch(
    body.replace(/^main\(\) \{[\s\S]*?^\}$/m, ""),
    /^(docker|curl|mkdir|cd) /m,
  );
});
