#!/usr/bin/env node
// US-137.1: the one-command install works against a real image.
//
//   pnpm check:install [--image asterism:local] [--timeout 900]
//
// Tags the image as a throwaway release (ghcr.io/dbracewell/asterism:<CHECK_VERSION>),
// serves this checkout's docker-compose.yml and its SHA256SUMS from a local
// server, and runs scripts/install.sh unattended into a temporary directory in
// the checkout (.check-install-*). It
// checks that the app becomes healthy and answers, that .env is private, and that
// a second run keeps .env byte for byte. Afterwards it removes only what it made:
// its own Compose project (containers and volumes), the temporary directory and
// the throwaway tag.
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const IMAGE_REPOSITORY = "ghcr.io/dbracewell/asterism";
export const CHECK_VERSION = "0.0.0-install-check";
// What install.sh refuses to see exported; never passed to it.
const PASSED_ENVIRONMENT = [
  "PATH",
  "HOME",
  "TMPDIR",
  "DOCKER_HOST",
  "DOCKER_CONFIG",
  "DOCKER_CONTEXT",
  "DOCKER_CERT_PATH",
  "DOCKER_TLS_VERIFY",
];

function docker(args, options = {}) {
  const result = spawnSync("docker", args, { encoding: "utf8", ...options });
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`docker ${args.join(" ")} failed:\n${result.stderr}`);
  }
  return result;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function serveAssets(files) {
  const server = createServer((request, response) => {
    const body = files[request.url];
    response.writeHead(body === undefined ? 404 : 200);
    response.end(body ?? "not found");
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server)),
  );
}

function install(args, environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "bash",
      [join(ROOT, "scripts", "install.sh"), ...args],
      {
        env: environment,
        stdio: ["ignore", "inherit", "inherit"],
      },
    );
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`install.sh exited with ${code}`)),
    );
  });
}

function check(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`ok: ${message}`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      image: { type: "string", default: "asterism:local" },
      timeout: { type: "string", default: "900" },
    },
  });
  const tag = `${IMAGE_REPOSITORY}:${CHECK_VERSION}`;
  const compose = readFileSync(join(ROOT, "docker-compose.yml"), "utf8");
  const sums = `${createHash("sha256").update(compose).digest("hex")}  docker-compose.yml\n`;
  // In the checkout, not the system temp directory: setup bind-mounts it, and
  // Docker Desktop shares only some host folders (the checkout's, not /var/folders).
  const work = mkdtempSync(join(ROOT, ".check-install-"));
  const directory = join(
    work,
    `install-check-${randomBytes(4).toString("hex")}`,
  );
  const project = basename(directory);
  const server = await serveAssets({
    "/docker-compose.yml": compose,
    "/SHA256SUMS": sums,
  });
  const port = await freePort();
  const environment = Object.fromEntries(
    PASSED_ENVIRONMENT.filter((name) => process.env[name] !== undefined).map(
      (name) => [name, process.env[name]],
    ),
  );
  environment.ASTERISM_INSTALL_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  const args = [
    "--dir",
    directory,
    "--version",
    CHECK_VERSION,
    "--yes",
    "--port",
    String(port),
    "--timeout",
    values.timeout,
  ];

  docker(["image", "inspect", values.image], { stdio: "ignore" });
  docker(["tag", values.image, tag]);
  try {
    await install(args, environment);
    const envFile = join(directory, ".env");
    check(
      (statSync(envFile).mode & 0o777) === 0o600,
      ".env is readable only by its owner",
    );
    const response = await fetch(`http://127.0.0.1:${port}/sign-in`);
    check(response.status === 200, `the sign-in page answers on port ${port}`);

    const before = readFileSync(envFile);
    await install(args, environment);
    check(
      readFileSync(envFile).equals(before),
      "a second run keeps .env byte for byte",
    );
  } finally {
    server.close();
    docker(
      ["compose", "-p", project, "down", "--volumes", "--remove-orphans"],
      {
        cwd: directory,
        allowFailure: true,
        stdio: "inherit",
      },
    );
    docker(["image", "rm", tag], { allowFailure: true, stdio: "ignore" });
    rmSync(work, { recursive: true, force: true });
  }
  console.log("check:install passed");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
