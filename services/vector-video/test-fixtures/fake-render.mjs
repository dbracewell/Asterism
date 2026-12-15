// Stands in for Vector Video's render.js in server tests: `node fake-render.mjs scene.json out.mp4`.
// VV_FAKE_MODE picks what it does. It only sees the environment the server passes on.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const [, , , outPath] = process.argv;
const mode = process.env.VV_FAKE_MODE || "ok";
const video = Buffer.from("....ftypisom fake video");

if (mode === "ok") {
  writeFileSync(outPath, video);
} else if (mode === "slow") {
  setTimeout(() => writeFileSync(outPath, video), Number(process.env.VV_FAKE_MS || 1500));
} else if (mode === "env") {
  writeFileSync(outPath, JSON.stringify(process.env));
} else if (mode === "crash") {
  process.kill(process.pid, "SIGSEGV");
} else if (mode === "hang") {
  // Starts a helper, like ffmpeg, and never finishes. The helper's pid goes to a file.
  const helper = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  writeFileSync(process.env.VV_FAKE_PID_FILE, String(helper.pid));
  setInterval(() => {}, 1000);
}
