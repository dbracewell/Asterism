// A small HTTP front for Vector Video (https://github.com/gsush701-gif/vector-video).
//
//   GET  /health  -> {"status":"ok"}
//   POST /render  -> body {"storyboard": {...}}; replies with the .mp4 bytes
//
// It runs one render at a time and keeps a short queue. Only Asterism's backend
// talks to it, over the compose network; set VV_TOKEN to require a shared token.

import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { buildScene, StoryboardError } from "./storyboard.mjs";

const PORT = Number(process.env.PORT || 8080);
const RENDER_JS =
  process.env.VV_RENDER_JS ||
  "/opt/vector-video/skills/vector-video/scripts/render.js";
const TIMEOUT_S = Number(process.env.VV_TIMEOUT_S || 600);
const MAX_QUEUE = Number(process.env.VV_MAX_QUEUE || 4);
const MAX_BODY = 64 * 1024;
const TOKEN = process.env.VV_TOKEN || "";
const FONT = process.env.VV_FONT || "DejaVu Sans";
const MONO = process.env.VV_MONO || "DejaVu Sans Mono";
// Font files to load, comma separated. The image installs DejaVu here.
const DEJAVU = "/usr/share/fonts/truetype/dejavu";
const FONT_FILES = (
  process.env.VV_FONT_FILES ??
  ["DejaVuSans", "DejaVuSans-Bold", "DejaVuSansMono", "DejaVuSansMono-Bold"]
    .map((name) => `${DEJAVU}/${name}.ttf`)
    .join(",")
)
  .split(",")
  .map((file) => file.trim())
  .filter(Boolean);

let running = Promise.resolve();
let waiting = 0;

function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(data),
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
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new StoryboardError("The request is too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new StoryboardError("The request body must be JSON"));
      }
    });
    req.on("error", reject);
  });
}

function renderOnce(scene) {
  return new Promise(async (resolve, reject) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vv-job-"));
    const scenePath = path.join(dir, "scene.json");
    const outPath = path.join(dir, "video.mp4");
    const cleanup = () =>
      rm(dir, { recursive: true, force: true }).catch(() => {});
    try {
      await writeFile(scenePath, JSON.stringify(scene));
    } catch (error) {
      cleanup();
      reject(error);
      return;
    }
    const child = spawn(process.execPath, [RENDER_JS, scenePath, outPath], {
      cwd: dir,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_S * 1000);
    child.on("error", (error) => {
      clearTimeout(timer);
      cleanup();
      reject(error);
    });
    child.on("close", async (code, signal) => {
      clearTimeout(timer);
      try {
        if (signal)
          throw new Error(`Rendering took longer than ${TIMEOUT_S} seconds`);
        if (code !== 0)
          throw new Error(
            `Rendering failed: ${stderr.trim().split("\n").pop() || `exit ${code}`}`,
          );
        resolve(await readFile(outPath));
      } catch (error) {
        reject(error);
      } finally {
        cleanup();
      }
    });
  });
}

/** Runs renders one at a time, in arrival order. */
function queued(scene) {
  waiting += 1;
  const job = running.then(() => renderOnce(scene));
  running = job
    .catch(() => {})
    .finally(() => {
      waiting -= 1;
    });
  return job;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    send(res, 200, { status: "ok", queue: waiting });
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
    send(res, 401, { error: "Unauthorized" });
    return;
  }
  if (waiting >= MAX_QUEUE) {
    send(res, 503, {
      error: "The video renderer is busy; try again in a few minutes",
    });
    return;
  }
  let scene;
  try {
    const body = await readJson(req);
    scene = buildScene(body?.storyboard, {
      font: FONT,
      mono: MONO,
      fonts: FONT_FILES,
    });
  } catch (error) {
    send(res, 400, {
      error: error instanceof StoryboardError ? error.message : "Bad request",
    });
    return;
  }
  const started = Date.now();
  try {
    const video = await queued(scene);
    console.log(
      `rendered ${scene.scenes.length} scenes, ${video.length} bytes in ${Date.now() - started} ms`,
    );
    res.writeHead(200, {
      "content-type": "video/mp4",
      "content-length": video.length,
    });
    res.end(video);
  } catch (error) {
    console.error(`render failed: ${error.message}`);
    if (!res.headersSent) send(res, 500, { error: error.message });
  }
});

server.requestTimeout = (TIMEOUT_S + 120) * 1000;
server.listen(PORT, () => console.log(`vector-video server on :${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
