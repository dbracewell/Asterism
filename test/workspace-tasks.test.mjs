import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";

test("E2E shards use the hosted runner and configured Node version", () => {
  const workflow = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
  const job = workflow.jobs["frontend-e2e-shard"];
  assert.equal(job["runs-on"], "ubuntu-latest");
  assert.equal(job.container, undefined);
  const nodeSetup = job.steps.find((step) =>
    step.uses?.startsWith("actions/setup-node@"),
  );
  assert.equal(nodeSetup?.with?.["node-version-file"], ".node-version");
  assert.ok(
    job.steps.indexOf(nodeSetup) <
      job.steps.findIndex((step) => step.name === "Install dependencies"),
  );
  assert.ok(
    job.steps.some(
      (step) =>
        step.name === "Verify better-sqlite3 loads with a temporary database",
    ),
  );
  assert.ok(
    job.steps.some((step) =>
      step.run?.includes("run-isolated-e2e.mjs --retries=0 --shard="),
    ),
  );
});

test("Docker Hub login is optional, fork-safe, and precedes image pulls", () => {
  const workflow = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
  const affected = {
    "repository-checks":
      "Verify Docker frontend build needs no dotenv or runtime secrets",
    backend: "Verify single-worker backend container launch contract",
    "image-checks": "Set up Docker Buildx",
  };
  for (const [name, firstPull] of Object.entries(affected)) {
    const steps = workflow.jobs[name].steps;
    const loginIndex = steps.findIndex(
      (step) => step.name === "Log in to Docker Hub",
    );
    const login = steps[loginIndex];
    assert.ok(loginIndex >= 0, name);
    assert.ok(
      loginIndex < steps.findIndex((step) => step.name === firstPull),
      name,
    );
    assert.equal(
      login.uses,
      "docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550",
    );
    assert.equal(
      login.env.DOCKERHUB_AVAILABLE,
      "${{ secrets.DOCKERHUB_USERNAME != '' && secrets.DOCKERHUB_TOKEN != '' }}",
    );
    assert.equal(
      login.if,
      "${{ env.DOCKERHUB_AVAILABLE == 'true' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository) }}",
    );
    assert.deepEqual(login.with, {
      username: "${{ secrets.DOCKERHUB_USERNAME }}",
      password: "${{ secrets.DOCKERHUB_TOKEN }}",
    });
  }
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if (!(name in affected)) {
      assert.ok(
        !job.steps.some((step) => step.name === "Log in to Docker Hub"),
        name,
      );
    }
  }
  const imageSteps = workflow.jobs["image-checks"].steps;
  const buildIndex = imageSteps.findIndex(
    (step) => step.name === "Build the CPU image",
  );
  const logoutIndex = imageSteps.findIndex(
    (step) => step.name === "Log out of Docker Hub",
  );
  assert.equal(
    imageSteps.find((step) => step.name === "Log in to Docker Hub").id,
    "dockerhub_login",
  );
  assert.ok(logoutIndex > buildIndex);
  assert.ok(
    logoutIndex <
      imageSteps.findIndex(
        (step) => step.name === "Start the image and check its size",
      ),
  );
  assert.equal(
    imageSteps[logoutIndex].if,
    "${{ always() && steps.dockerhub_login.outcome == 'success' }}",
  );
  assert.equal(imageSteps[logoutIndex].run, "docker logout");
});

test("workspace check accepts source-storage prose and rejects shell sourcing", () => {
  const root = mkdtempSync(join(tmpdir(), "asterism-workspace-check-"));
  const files = [
    "package.json",
    "apps/backend/package.json",
    "apps/frontend/package.json",
    "scripts/reset-databases.mjs",
    "apps/frontend/scripts/migrate-db.mjs",
    "apps/frontend/scripts/reset-db.mjs",
    "apps/backend/asterism/db/init_db.py",
    "pnpm-lock.yaml",
    "Dockerfile",
    ".github/workflows/ci.yml",
    "AGENTS.md",
    "README.md",
    "apps/backend/README.md",
    "apps/frontend/README.md",
    "apps/backend/pyproject.toml",
    "apps/backend/uv.lock",
    ".env.example",
  ];
  try {
    for (const file of files) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      copyFileSync(file, join(root, file));
    }
    const check = () =>
      spawnSync(
        process.execPath,
        [resolve("scripts/check-workspace-tasks.mjs")],
        { cwd: root, encoding: "utf8" },
      );
    assert.equal(check().status, 0);
    const packagePath = join(root, "package.json");
    const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
    const original = packageJson.scripts["reset:db"];
    for (const command of ["source .env", ". .env", "source config.env"]) {
      packageJson.scripts["reset:db"] = `${command} && ${original}`;
      writeFileSync(packagePath, JSON.stringify(packageJson));
      assert.notEqual(check().status, 0, command);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
