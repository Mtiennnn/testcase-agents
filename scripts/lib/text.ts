/** Text helpers shared by the verifiers: Unicode-aware matching, line splitting, report formatting, CSV, CLI. */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, type ParseArgsConfig } from "node:util";

/** Unicode word chars (letters, digits, underscore) and word boundaries, so Vietnamese text counts as words. */
export const WORD = String.raw`[\p{L}\p{N}_]`;
export const NOT_WORD = String.raw`[^\p{L}\p{N}_]`;
export const B_BEFORE = String.raw`(?<![\p{L}\p{N}_])`; // \b in front of a word char
export const B_AFTER = String.raw`(?![\p{L}\p{N}_])`; // \b after a word char

/**
 * Read a UTF-8 file with line endings normalised to \n and any BOM removed
 * (editors such as Notepad add one, and it would hide a heading on the first line).
 */
export function readText(file: string): string {
  return readFileSync(file, "utf8").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

/** Split into lines; a trailing line break adds no empty line. Input comes from readText, so only \n is left. */
export function splitLines(s: string): string[] {
  const lines = s.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Length in characters (code points), not UTF-16 units. */
export const charCount = (s: string): number => Array.from(s).length;

/** A list as [a, b] for report lines. */
export const listStr = (items: readonly (string | number)[]): string => "[" + items.join(", ") + "]";

/** Sort strings by code point (locale-independent, same on every machine). */
export const sortCodePoints = (xs: Iterable<string>): string[] =>
  [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** Similarity of two strings in [0, 1]: 1 - edit distance / longer length (Levenshtein). */
export function similarity(aStr: string, bStr: string): number {
  const a = Array.from(aStr), b = Array.from(bStr);
  if (!a.length && !b.length) return 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/** Write CSV (quote only when needed, \r\n rows) as UTF-8 with BOM so Excel opens it correctly. */
export function writeCsvFile(file: string, rows: string[][]): void {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const line = (row: string[]) => (row.length === 1 && row[0] === "" ? '""' : row.map(cell).join(","));
  writeFileSync(file, "﻿" + rows.map((r) => line(r) + "\r\n").join(""), "utf8");
}

/**
 * Parse command-line options; -h prints usage and exits 0.
 * Bad or missing required options print usage and exit 2 (same code as unreadable input).
 */
export function parseCli<T>(prog: string, usage: string, argv: string[],
  options: ParseArgsConfig["options"], required: string[], help = ""): T {
  const fail = (msg: string): never => {
    process.stderr.write(`usage: ${usage}\n${prog}: error: ${msg}\n`);
    process.exit(2);
  };
  let values: Record<string, unknown> = {};
  try {
    ({ values } = parseArgs({ args: argv, options: { ...options, help: { type: "boolean", short: "h" } } }));
  } catch (e) {
    fail((e as Error).message);
  }
  if (values.help) {
    console.log(`usage: ${usage}${help}`);
    process.exit(0);
  }
  const missing = required.filter((k) => values[k] === undefined);
  if (missing.length) fail(`the following arguments are required: ${missing.map((k) => "--" + k).join(", ")}`);
  return values as T;
}

/** True when this module is the script node was started with (not imported by another script). */
export function isMain(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);
  const self = norm(fileURLToPath(metaUrl));
  const run = norm(resolve(entry));
  return run === self || run === self.replace(/\.ts$/, "");
}
