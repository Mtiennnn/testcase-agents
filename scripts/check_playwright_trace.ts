#!/usr/bin/env -S npx tsx
/**
 * Check that generated Playwright specs match the approved test cases (no runtime dependencies).
 *
 * Usage:
 *   npx tsx scripts/check_playwright_trace.ts --tc runs/<slug>/03-testcases.md --specs <folder with *.spec.ts>
 *
 * Exit code: 0 = no errors, 1 = errors, 2 = bad input.
 * Rules (see .claude/agents/playwright-writer.md):
 * - every Auto TC with Level UI/API has exactly one active test('TC-xxx ...')
 * - Later TCs may only appear as test.fixme; Manual / Unit TCs must not be automated
 * - no unknown or duplicated TC ids; no test.only, waitForTimeout or expect(true)
 */
import { readdirSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { parseArgs } from "node:util";
import { B_AFTER, B_BEFORE, isMain, readText, listStr, sortCodePoints, splitLines, usageError } from "./lib/text.ts";
import { parseTcs } from "./validate_testcases.ts"; // same parser as the validator

const TEST_RE = new RegExp(String.raw`${B_BEFORE}test(?:\.(fixme|skip|only))?\(\s*['"\x60](TC-\d+)${B_AFTER}`, "gu");
const ANY_TEST_RE = new RegExp(String.raw`${B_BEFORE}test(?:\.(?:fixme|skip|only))?\(\s*['"\x60]([^'"\x60]*)`, "gu");
const TC_ID_RE = new RegExp(String.raw`^TC-\d+${B_AFTER}`, "u");
const FORBIDDEN: [RegExp, string][] = [
  [new RegExp(String.raw`${B_BEFORE}test\.only\(`, "u"), "test.only left in the code"],
  [new RegExp(String.raw`${B_BEFORE}waitForTimeout\(`, "u"), "waitForTimeout (fixed sleep) - wait on a condition instead"],
  [/expect\(\s*true\s*\)/, "expect(true) asserts nothing"],
  [new RegExp(String.raw`${B_BEFORE}test\.describe\.serial\(`, "u"), "describe.serial makes tests depend on each other"],
];

const USAGE = "check_playwright_trace.ts [-h] --tc TC --specs SPECS";

/** All *.spec.ts under dir (recursive), sorted by path segments; paths relative to dir with "/" separators. */
function findSpecs(dir: string): string[] {
  let isDir = false;
  try {
    isDir = statSync(dir).isDirectory();
  } catch {
    return [];
  }
  if (!isDir) return [];
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".spec.ts")) out.push(relative(dir, p).split(sep).join("/"));
    }
  };
  walk(dir);
  const cmp = (a: string, b: string) => {
    const pa = a.split("/"), pb = b.split("/");
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
      if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
    }
    return pa.length - pb.length;
  };
  return out.sort(cmp);
}

export function main(argv: string[] = process.argv.slice(2)): number {
  let a;
  try {
    ({ values: a } = parseArgs({
      args: argv,
      options: { tc: { type: "string" }, specs: { type: "string" }, help: { type: "boolean", short: "h" } },
    }));
  } catch (e) {
    usageError("check_playwright_trace.ts", USAGE, (e as Error).message);
  }
  if (a.help) {
    console.log(`usage: ${USAGE}`);
    return 0;
  }
  const missing = (["tc", "specs"] as const).filter((k) => a[k] === undefined);
  if (missing.length) {
    usageError("check_playwright_trace.ts", USAGE,
      `the following arguments are required: ${missing.map((k) => "--" + k).join(", ")}`);
  }
  const tcPath = a.tc!, specDir = a.specs!;

  let tcs: Record<string, Record<string, string>>;
  try {
    tcs = Object.fromEntries(parseTcs(readText(tcPath)).map((tc) => [tc.id, tc.f]));
  } catch (e) {
    console.log(`ERROR input: ${(e as Error).message}`);
    return 2;
  }
  const files = findSpecs(specDir);
  if (!files.length) {
    console.log(`ERROR input: no *.spec.ts under ${specDir}`);
    return 2;
  }

  const errors: string[] = [];
  const warns: string[] = [];
  const found = new Map<string, [string, string][]>(); // TC id -> list of [file, kind]
  for (const rel of files) {
    const text = readText(join(specDir, rel));
    splitLines(text).forEach((line, i) => {
      for (const [rx, msg] of FORBIDDEN) if (rx.test(line)) errors.push(`${rel}:${i + 1}: ${msg}`);
    });
    for (const m of text.matchAll(TEST_RE)) {
      if (!found.has(m[2])) found.set(m[2], []);
      found.get(m[2])!.push([rel, m[1] ?? "test"]);
    }
    for (const m of text.matchAll(ANY_TEST_RE)) {
      if (!TC_ID_RE.test(m[1])) warns.push(`${rel}: test '${Array.from(m[1]).slice(0, 50).join("")}' has no TC id - not traceable`);
    }
  }

  for (const tid of sortCodePoints(found.keys())) {
    const hits = found.get(tid)!;
    if (!Object.hasOwn(tcs, tid)) {
      errors.push(`${tid}: in specs but not in ${basename(tcPath)}`);
      continue;
    }
    if (hits.length > 1) errors.push(`${tid}: appears ${hits.length} times ${listStr(hits.map((h) => h[0]))}`);
    const auto = tcs[tid].Automation, level = tcs[tid].Level;
    const kinds = new Set(hits.map(([, k]) => k));
    if (auto === "Manual" || level === "Unit") {
      warns.push(`${tid}: is ${auto ?? "None"}/${level ?? "None"} but was automated in Playwright`);
    } else if (auto === "Later" && [...kinds].some((k) => k !== "fixme")) {
      errors.push(`${tid}: Automation: Later must be test.fixme until its [TBD] is answered`);
    } else if (auto === "Auto" && (kinds.has("fixme") || kinds.has("skip"))) {
      warns.push(`${tid}: Auto TC is ${listStr(sortCodePoints(kinds))} - say why in a comment`);
    }
  }

  for (const [tid, f] of Object.entries(tcs)) {
    if (f.Automation === "Auto" && (f.Level === "UI" || f.Level === "API") && !found.has(tid)) {
      errors.push(`${tid}: Auto ${f.Level} TC has no Playwright test`);
    }
    if (f.Automation === "Later" && !found.has(tid)) warns.push(`${tid}: Later TC has no test.fixme stub`);
  }

  const auto = Object.entries(tcs)
    .filter(([, f]) => f.Automation === "Auto" && (f.Level === "UI" || f.Level === "API"))
    .map(([t]) => t);
  console.log(`Spec files=${files.length}  tests with TC id=${found.size}  Auto UI/API TCs=${auto.length}  ` +
    `covered=${auto.filter((t) => found.has(t)).length}`);
  for (const m of errors) console.log("ERROR   " + m);
  for (const m of warns) console.log("WARN    " + m);
  const verdict = errors.length ? "FAIL" : "PASS";
  console.log(`\nVERDICT: ${verdict}  (${errors.length} errors, ${warns.length} warnings)`);
  return verdict === "PASS" ? 0 : 1;
}

if (isMain(import.meta.url)) process.exitCode = main();
