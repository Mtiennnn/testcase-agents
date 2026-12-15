import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SAMPLE = join(ROOT, "examples", "sample-run");
const TSX_CLI = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");

/** Run a script under scripts/ like the agents do; returns [exit code, stdout]. */
export function runScript(script: string, args: string[]): [number, string] {
  const p = spawnSync(process.execPath, [TSX_CLI, join(ROOT, "scripts", script), ...args], { encoding: "utf8" });
  if (p.error) throw p.error;
  return [p.status ?? -1, p.stdout];
}

export function tempDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "tc-agents-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export const read = (p: string): string => readFileSync(p, "utf8");
export const write = (p: string, s: string): void => writeFileSync(p, s, "utf8");

/** Replace the first `old` in a file; fails the test if it is missing. */
export function editFile(p: string, old: string, next: string): void {
  const s = read(p);
  assert.ok(s.includes(old), `${JSON.stringify(old)} not in ${p}`);
  const i = s.indexOf(old);
  write(p, s.slice(0, i) + next + s.slice(i + old.length));
}

/** csv.DictReader over a utf-8-sig file. */
export function readCsv(p: string): Record<string, string>[] {
  const text = read(p).replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\r" && text[i + 1] === "\n") { /* handled by \n */ }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}
