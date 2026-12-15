// A small HTTP front for Vector Video (https://github.com/gsush701-gif/vector-video).
//
//   GET  /health  -> {"status":"ok"}
//   POST /render  -> body {"storyboard": {...}}; replies with the .mp4 bytes
//
// It runs one render at a time and keeps a short queue. Only Asterism's backend
// talks to it, over the compose network, with the shared token in VV_TOKEN.

import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

import { buildScene, StoryboardError } from "./storyboard.mjs";

/** A whole number from the environment, or the fallback when unset. Throws when out of range. */
export function intSetting(name, fallback, min, max, source = process.env) {
  const value = source[name];
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

const env = process.env;
const PORT = intSetting("PORT", 8080, 0, 65535);
const RENDER_JS = env.VV_RENDER_JS || "/opt/vector-video/skills/vector-video/scripts/render.js";
// How long one render may run, and how long a request may wait for its turn.
// Asterism waits for both plus a margin (VECTOR_VIDEO_TIMEOUT_S, QUEUE_WAIT_S).
const TIMEOUT_S = intSetting("VV_TIMEOUT_S", 600, 1, 3600);
const QUEUE_WAIT_S = intSetting("VV_QUEUE_WAIT_S", 120, 0, 3600);
const MAX_QUEUE = intSetting("VV_MAX_QUEUE", 3, 1, 32);
// Bytes, not characters: 8 slides of multi-byte text stay far under this.
const MAX_BODY = 256 * 1024;
// Asterism's file limit; a larger video is refused here instead of after the transfer.
const MAX_VIDEO = intSetting("VV_MAX_VIDEO_BYTES", 100 * 1024 * 1024, 1024, 1024 ** 3);
const TOKEN = env.VV_TOKEN || "";
const FONT = env.VV_FONT || "DejaVu Sans";
const MONO = env.VV_MONO || "DejaVu Sans Mono";
// Font files to load, comma separated. The image installs DejaVu here.
const DEJAVU = "/usr/share/fonts/truetype/dejavu";
const FONT_FILES = (
  env.VV_FONT_FILES ??
  ["DejaVuSans", "DejaVuSans-Bold", "DejaVuSansMono", "DejaVuSansMono-Bold"]
    .map((name) => `${DEJAVU}/${name}.ttf`)
    .join(",")
)
  .split(",")
  .map((file) => file.trim())
  .filter(Boolean);

// This server's own settings; a render never sees them (the token above all).
const SERVER_ONLY = new Set([
  "VV_TOKEN",
  "VV_ALLOW_NO_TOKEN",
  "VV_TIMEOUT_S",
  "VV_QUEUE_WAIT_S",
  "VV_MAX_QUEUE",
  "VV_MAX_VIDEO_BYTES",
  "VV_RENDER_JS",
  "VV_FONT",
  "VV_MONO",
  "VV_FONT_FILES",
]);

/** The environment a render gets: what Node and Vector Video need, and nothing else. */
export function renderEnv(source = process.env) {
  const keep = new Set(["PATH", "HOME", "LANG", "LC_ALL", "TZ", "TMPDIR", "NODE_ENV"]);
  const out = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (keep.has(key) || (key.startsWith("VV_") && !SERVER_ONLY.has(key))) out[key] = value;
  }
  return out;
}

/** A refused request; `status` is the HTTP status to send. */
class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body, { close = false } = {}) {
  if (res.headersSent || res.destroyed) return;
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(data),
    ...(close ? { connection: "close" } : {}),
  });
  res.end(data);
}

function authorized(req) {
  if (!TOKEN) return true;
  const given = Buffer.from(req.headers.authorization || "");
  const expected = Buffer.from(`Bearer ${TOKEN}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers["content-length"]) > MAX_BODY) {
      reject(new RequestError(413, "The storyboard is too large"));
      return;
    }
    let size = 0;
    const chunks = [];
    const onData = (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        // Stop reading but keep the socket open, so the 413 still reaches the caller.
        req.off("data", onData);
        req.pause();
        reject(new RequestError(413, "The storyboard is too large"));
        return;
      }
      chunks.push(chunk);
    };
    req.on("data", onData);
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new RequestError(400, "The request body must be JSON"));
      }
    });
    req.on("error", reject);
  });
}

/** Kills a render's whole process group: node, ffmpeg and the speech engine. */
function killGroup(pid) {
  try {
    if (process.platform === "win32") process.kill(pid, "SIGKILL");
    else process.kill(-pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}

const active = new Set();

/**
 * Renders one scene into a temporary folder. Resolves with the video's path and
 * size; the caller removes `dir`. Rejects with a user-safe message.
 */
async function renderOnce(scene, signal) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "vv-job-"));
  try {
    const scenePath = path.join(dir, "scene.json");
    const outPath = path.join(dir, "video.mp4");
    await writeFile(scenePath, JSON.stringify(scene));
    await new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error("The request was cancelled"));
        return;
      }
      const child = spawn(process.execPath, [RENDER_JS, scenePath, outPath], {
        cwd: dir,
        env: renderEnv(),
        // Its own process group, so stopping it stops everything it started.
        detached: process.platform !== "win32",
        stdio: ["ignore", "ignore", "pipe"],
      });
      active.add(child.pid);
      let stderr = "";
      let stopped = "";
      child.stderr.on("data", (d) => {
        stderr = (stderr + d.toString()).slice(-4000);
      });
      const stop = (reason) => {
        stopped ||= reason;
        killGroup(child.pid);
      };
      const timer = setTimeout(() => stop("timeout"), TIMEOUT_S * 1000);
      const onAbort = () => stop("cancelled");
      signal.addEventListener("abort", onAbort, { once: true });
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        active.delete(child.pid);
        // Anything it left running in its group goes too.
        if (child.pid) killGroup(child.pid);
        if (error) reject(error);
        else resolve();
      };
      child.on("error", (error) => finish(error));
      child.on("close", (code, exitSignal) => {
        if (stopped === "timeout") finish(new Error(`Rendering took longer than ${TIMEOUT_S} seconds`));
        else if (stopped) finish(new Error("The request was cancelled"));
        else if (exitSignal)
          finish(new Error(`Rendering stopped unexpectedly (${exitSignal}); the renderer may be out of memory`));
        else if (code !== 0)
          finish(new Error(`Rendering failed: ${stderr.trim().split("\n").pop() || `exit ${code}`}`));
        else finish();
      });
    });
    const { size } = await stat(outPath);
    if (size === 0) throw new Error("Rendering produced an empty video");
    if (size > MAX_VIDEO) throw new Error(`The video is larger than ${MAX_VIDEO} bytes`);
    return { dir, file: outPath, size };
  } catch (error) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

let running = Promise.resolve();
let reserved = 0;

/**
 * Takes a queue place now, before any await, so parallel requests can't all
 * pass the limit. Returns null when the queue is full. `release` frees an
 * unused place; `run` queues the render and frees the place when it ends.
 */
export function reserve() {
  if (reserved >= MAX_QUEUE) return null;
  reserved += 1;
  let held = true;
  const release = () => {
    if (held) {
      held = false;
      reserved -= 1;
    }
  };
  const run = (scene, signal) => {
    const queuedAt = Date.now();
    const job = running.then(() => {
      if (Date.now() - queuedAt > QUEUE_WAIT_S * 1000) {
        throw new RequestError(503, "The video renderer is busy; try again in a few minutes");
      }
      return renderOnce(scene, signal);
    });
    running = job.then(
      () => {},
      () => {},
    );
    job.then(release, release);
    return job;
  };
  return { release, run };
}

async function handle(req, res) {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    send(res, 400, { error: "Bad request" });
    return;
  }
  if (req.method === "GET" && url.pathname === "/health") {
    send(res, 200, { status: "ok", queue: reserved });
    return;
  }
  if (url.pathname !== "/render") {
    send(res, 404, { error: "Not found" });
    return;
  }
  if (req.method !== "POST") {
    send(res, 405, { error: "Use POST" });
    return;
  }
  if (!authorized(req)) {
    send(res, 401, { error: "Unauthorized" }, { close: true });
    return;
  }
  const slot = reserve();
  if (!slot) {
    send(res, 503, { error: "The video renderer is busy; try again in a few minutes" }, { close: true });
    return;
  }
  // The caller hung up (its own timeout, a cancelled chat turn): skip or stop its render.
  const cancel = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) cancel.abort();
  });
  let scene;
  try {
    const body = await readJson(req);
    scene = buildScene(body?.storyboard, { font: FONT, mono: MONO, fonts: FONT_FILES });
  } catch (error) {
    slot.release();
    if (error instanceof RequestError) send(res, error.status, { error: error.message }, { close: true });
    else if (error instanceof StoryboardError) send(res, 400, { error: error.message });
    else send(res, 400, { error: "Bad request" }, { close: true });
    return;
  }
  const started = Date.now();
  let video;
  try {
    video = await slot.run(scene, cancel.signal);
  } catch (error) {
    console.error(`render failed: ${error.message}`);
    send(res, error instanceof RequestError ? error.status : 500, { error: error.message });
    return;
  }
  try {
    console.log(`rendered ${scene.scenes.length} scenes, ${video.size} bytes in ${Date.now() - started} ms`);
    res.writeHead(200, { "content-type": "video/mp4", "content-length": video.size });
    // Streamed from disk, not held in memory.
    await pipeline(createReadStream(video.file), res);
  } catch (error) {
    console.error(`sending the video failed: ${error.message}`);
  } finally {
    await rm(video.dir, { recursive: true, force: true }).catch(() => {});
  }
}

export function createServer() {
  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      console.error(`request failed: ${error.message}`);
      send(res, 500, { error: "Internal error" });
    });
  });
  // Only for receiving the request itself; the reply may take minutes.
  server.requestTimeout = 60 * 1000;
  return server;
}

function main() {
  if (!TOKEN && env.VV_ALLOW_NO_TOKEN !== "1") {
    console.error("VV_TOKEN is required (VV_ALLOW_NO_TOKEN=1 turns this off for local testing only)");
    process.exit(1);
  }
  const server = createServer();
  server.listen(PORT, () => console.log(`vector-video server on :${server.address().port}`));
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      // Stop accepting, end the renders in progress, then exit.
      server.close();
      server.closeAllConnections();
      for (const pid of active) killGroup(pid);
      setTimeout(() => process.exit(0), 200).unref();
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
