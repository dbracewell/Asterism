// Runs the real server against a fake renderer (test-fixtures/fake-render.mjs).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { intSetting, renderEnv } from "./server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const posix = process.platform !== "win32";
const TOKEN = "test-token-123";
const storyboard = {
  title: "Test",
  slides: [{ heading: "One", narration: "Hello there." }],
};

/** Starts the server with extra environment; resolves once it listens. */
function startServer(extra = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(here, "server.mjs")], {
      env: {
        PATH: process.env.PATH,
        PORT: "0",
        VV_TOKEN: TOKEN,
        VV_RENDER_JS: path.join(here, "test-fixtures", "fake-render.mjs"),
        ...extra,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => {
      out += d;
      const port = /on :(\d+)/.exec(out)?.[1];
      if (port) resolve({ child, url: `http://127.0.0.1:${port}`, port: Number(port) });
    });
    child.on("exit", (code) => reject(new Error(`server exited with ${code}`)));
  });
}

function stop(server) {
  server.child.kill("SIGKILL");
}

const render = (server, body = { storyboard }, init = {}) =>
  fetch(`${server.url}/render`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    ...init,
  });

// A killed process nobody has reaped yet is a zombie: it no longer runs.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    return readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.[0] !== "Z";
  } catch {
    return true;
  }
};

const waitFor = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

test("intSetting rejects values out of range or not whole numbers", () => {
  assert.equal(intSetting("X", 5, 1, 10, {}), 5);
  assert.equal(intSetting("X", 5, 1, 10, { X: "7" }), 7);
  for (const bad of ["0", "11", "NaN", "Infinity", "2.5", "abc"]) {
    assert.throws(() => intSetting("X", 5, 1, 10, { X: bad }), /X must be a whole number/);
  }
});

test("a render never sees the token or the server's own settings", () => {
  const env = renderEnv({
    PATH: "/bin",
    HOME: "/home/node",
    VV_TOKEN: "secret",
    VV_ALLOW_NO_TOKEN: "1",
    VV_RENDER_JS: "/x",
    VV_KOKORO_DTYPE: "fp32",
    VV_MODELS_DIR: "/models",
    OTHER_SECRET: "nope",
  });
  assert.deepEqual(env, { PATH: "/bin", HOME: "/home/node", VV_KOKORO_DTYPE: "fp32", VV_MODELS_DIR: "/models" });
});

test("the server refuses to start without a token", async () => {
  await assert.rejects(startServer({ VV_TOKEN: "" }), /server exited with 1/);
});

test("renders a video and passes no token to the renderer", async () => {
  const server = await startServer({ VV_FAKE_MODE: "env" });
  try {
    const res = await render(server);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "video/mp4");
    const seen = JSON.parse(await res.text());
    assert.equal(seen.VV_TOKEN, undefined);
    assert.equal(seen.VV_FAKE_MODE, "env");
  } finally {
    stop(server);
  }
});

test("parallel requests can't pass the queue limit", async () => {
  const server = await startServer({ VV_FAKE_MODE: "slow", VV_FAKE_MS: "800", VV_MAX_QUEUE: "2" });
  try {
    const statuses = (await Promise.all(Array.from({ length: 8 }, () => render(server)))).map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 2);
    assert.equal(statuses.filter((s) => s === 503).length, 6);
    // Places are given back afterwards.
    assert.equal((await render(server)).status, 200);
  } finally {
    stop(server);
  }
});

test("a bad storyboard gives its place in the queue back", async () => {
  const server = await startServer({ VV_MAX_QUEUE: "1" });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await render(server, { storyboard: {} })).status, 400);
    assert.equal((await render(server)).status, 200);
  } finally {
    stop(server);
  }
});

test("an oversized body gets a 413 reply, not a reset connection", async () => {
  const server = await startServer();
  try {
    const big = { storyboard: { ...storyboard, padding: "é".repeat(200_000) } };
    const res = await render(server, big);
    assert.equal(res.status, 413);
    assert.match((await res.json()).error, /too large/);
  } finally {
    stop(server);
  }
});

test("a malformed request target doesn't crash the server", async () => {
  const server = await startServer();
  try {
    const reply = await new Promise((resolve) => {
      const socket = net.connect(server.port, "127.0.0.1", () => {
        socket.write("GET http://[ HTTP/1.1\r\nHost: x\r\n\r\n");
      });
      let data = "";
      socket.on("data", (d) => (data += d));
      socket.on("close", () => resolve(data));
      socket.on("error", () => resolve(data));
      setTimeout(() => socket.destroy(), 1000);
    });
    assert.match(reply, /^HTTP\/1\.1 400/);
    assert.equal((await fetch(`${server.url}/health`)).status, 200);
  } finally {
    stop(server);
  }
});

test("a crash is reported as a crash, not a timeout", { skip: !posix }, async () => {
  const server = await startServer({ VV_FAKE_MODE: "crash" });
  try {
    const res = await render(server);
    assert.equal(res.status, 500);
    assert.match((await res.json()).error, /stopped unexpectedly \(SIGSEGV\)/);
  } finally {
    stop(server);
  }
});

test("a timeout stops the renderer and everything it started", { skip: !posix }, async () => {
  const pidFile = path.join(mkdtempSync(path.join(os.tmpdir(), "vv-test-")), "pid");
  const server = await startServer({ VV_FAKE_MODE: "hang", VV_FAKE_PID_FILE: pidFile, VV_TIMEOUT_S: "1" });
  try {
    const res = await render(server);
    assert.equal(res.status, 500);
    assert.match((await res.json()).error, /longer than 1 seconds/);
    const helper = Number(readFileSync(pidFile, "utf8"));
    assert.ok(await waitFor(() => !alive(helper)), "the helper process is still running");
  } finally {
    stop(server);
  }
});

test("a caller that hangs up cancels its render", { skip: !posix }, async () => {
  const pidFile = path.join(mkdtempSync(path.join(os.tmpdir(), "vv-test-")), "pid");
  const server = await startServer({ VV_FAKE_MODE: "hang", VV_FAKE_PID_FILE: pidFile, VV_TIMEOUT_S: "60" });
  try {
    const controller = new AbortController();
    const pending = render(server, { storyboard }, { signal: controller.signal }).catch(() => null);
    // Wait for the pid itself: the file exists a moment before it has content.
    const started = () => existsSync(pidFile) && readFileSync(pidFile, "utf8") !== "";
    assert.ok(await waitFor(started), "the render never started");
    const helper = Number(readFileSync(pidFile, "utf8"));
    controller.abort();
    await pending;
    assert.ok(await waitFor(() => !alive(helper)), "the helper process is still running");
    // The place is given back just after the process is gone, so allow a moment.
    const queueEmpty = async () => (await (await fetch(`${server.url}/health`)).json()).queue === 0;
    assert.ok(await waitFor(queueEmpty), "the cancelled render kept its place in the queue");
  } finally {
    stop(server);
  }
});
