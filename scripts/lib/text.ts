/** Text helpers shared by the verifiers: Unicode-aware matching, line splitting, report formatting, CSV. */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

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

/** Split on any line break; a trailing line break adds no empty line. */
export function splitLines(s: string): string[] {
  const lines = s.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Length in characters (code points), not UTF-16 units. */
export const charCount = (s: string): number => Array.from(s).length;

/** A string in single quotes (double quotes if it contains a single quote), escapes shown. */
export function quoteStr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = "";
  for (const ch of s) {
    if (ch === "\\") out += "\\\\";
    else if (ch === q) out += "\\" + q;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else out += ch;
  }
  return q + out + q;
}

/** A list as ['a', 'b'] / [1, 2] for report lines. */
export function listStr(items: readonly (string | number)[]): string {
  return "[" + items.map((x) => (typeof x === "number" ? String(x) : quoteStr(x))).join(", ") + "]";
}

/** Sort strings by code point (locale-independent, same on every machine). */
export const sortCodePoints = (xs: Iterable<string>): string[] =>
  [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** 0.925 -> "92%": whole percent, ties rounded to even. */
export function percentRounded(x: number): string {
  const v = x * 100;
  const fl = Math.floor(v);
  const diff = v - fl;
  const r = diff > 0.5 ? fl + 1 : diff < 0.5 ? fl : fl % 2 === 0 ? fl : fl + 1;
  return `${r}%`;
}

/**
 * Similarity of two strings in [0, 1] (Ratcliff/Obershelp): 2 * matching chars / total chars.
 * For strings of 200+ chars, chars occurring in more than 1% + 1 of b are not used as match seeds.
 */
export function sequenceRatio(aStr: string, bStr: string): number {
  const a = Array.from(aStr);
  const b = Array.from(bStr);
  const b2j = new Map<string, number[]>();
  b.forEach((elt, i) => {
    const list = b2j.get(elt);
    if (list) list.push(i);
    else b2j.set(elt, [i]);
  });
  if (b.length >= 200) {
    const ntest = Math.floor(b.length / 100) + 1;
    for (const [elt, idxs] of [...b2j]) if (idxs.length > ntest) b2j.delete(elt);
  }

  const longest = (alo: number, ahi: number, blo: number, bhi: number): [number, number, number] => {
    let besti = alo, bestj = blo, bestsize = 0;
    let j2len = new Map<number, number>();
    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>();
      for (const j of b2j.get(a[i]) ?? []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) ?? 0) + 1;
        next.set(j, k);
        if (k > bestsize) [besti, bestj, bestsize] = [i - k + 1, j - k + 1, k];
      }
      j2len = next;
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) {
      besti--; bestj--; bestsize++;
    }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  };

  let matches = 0;
  const queue: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const [i, j, k] = longest(alo, ahi, blo, bhi);
    if (k) {
      matches += k;
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  const total = a.length + b.length;
  return total ? (2 * matches) / total : 1;
}

/** Write CSV (quote only when needed, \r\n rows) as UTF-8 with BOM so Excel opens it correctly. */
export function writeCsvFile(file: string, rows: string[][]): void {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const line = (row: string[]) => (row.length === 1 && row[0] === "" ? '""' : row.map(cell).join(","));
  writeFileSync(file, "﻿" + rows.map((r) => line(r) + "\r\n").join(""), "utf8");
}

/** Bad command-line arguments: print usage and exit 2 (same code as unreadable input). */
export function usageError(prog: string, usage: string, msg: string): never {
  process.stderr.write(`usage: ${usage}\n${prog}: error: ${msg}\n`);
  process.exit(2);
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
