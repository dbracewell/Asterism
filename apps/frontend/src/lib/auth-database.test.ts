import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  AUTH_DB_BUSY_TIMEOUT_MS,
  openAuthDatabase,
  sharedAuthDatabase,
} from "./auth-core";

let directory: string;
const open: Database.Database[] = [];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "auth-db-"));
});

afterEach(() => {
  for (const database of open.splice(0)) database.close();
  rmSync(directory, { recursive: true, force: true });
});

it("opens the auth database in WAL mode with a busy timeout", () => {
  const database = openAuthDatabase(join(directory, "users.db"));
  open.push(database);
  expect(database.pragma("journal_mode", { simple: true })).toBe("wal");
  expect(database.pragma("busy_timeout", { simple: true })).toBe(
    AUTH_DB_BUSY_TIMEOUT_MS,
  );
});

it("lets a write commit while another connection is reading", () => {
  const path = join(directory, "users.db");
  const writer = openAuthDatabase(path);
  open.push(writer);
  writer.exec(
    "CREATE TABLE session (id TEXT); INSERT INTO session VALUES ('a')",
  );
  const reader = new Database(path);
  open.push(reader);
  reader.exec("BEGIN");
  expect(reader.prepare("SELECT count(*) FROM session").pluck().get()).toBe(1);
  // With a rollback journal the open read blocks this commit: "database is locked".
  writer.pragma("busy_timeout = 0");
  writer.exec("INSERT INTO session VALUES ('b')");
  // The reader keeps its snapshot until its transaction ends.
  expect(reader.prepare("SELECT count(*) FROM session").pluck().get()).toBe(1);
  reader.exec("COMMIT");
  expect(reader.prepare("SELECT count(*) FROM session").pluck().get()).toBe(2);
});

it("shares one connection per path across module instances", () => {
  const path = join(directory, "users.db");
  const first = sharedAuthDatabase(path);
  open.push(first);
  expect(sharedAuthDatabase(path)).toBe(first);
  first.close();
  // A closed connection is replaced rather than handed out.
  const reopened = sharedAuthDatabase(path);
  open.push(reopened);
  expect(reopened).not.toBe(first);
  expect(reopened.open).toBe(true);
});
