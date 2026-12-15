#!/usr/bin/env -S npx tsx
/**
 * Deterministic verifier for the test-case pipeline (no runtime dependencies).
 *
 * Usage:
 *   npx tsx scripts/validate_testcases.ts --input 00-input.md --reqs 01-requirements.md --design 02-test-design.md \
 *       --tc 03-testcases.md [--conds COND-001,..] [--strict] [--export testcases.csv] [--rtm rtm.csv]
 *
 * Exit code: 0 = no errors, 1 = errors (or warnings with --strict), 2 = bad input.
 * Checks the contract in templates/testcase-format.md.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  B_AFTER, B_BEFORE, NOT_WORD, WORD, isMain, percentRounded, charCount, readText, listStr, sequenceRatio, sortCodePoints,
  splitLines, usageError, writeCsvFile,
} from "./lib/text.ts";

export const TYPES = new Set(["Positive", "Negative", "Boundary", "UI", "Usability", "Security", "Network", "Perf"]);
// coverage group -> Types that satisfy it (user-facing names used in "## Not Tested")
export const GROUPS: Record<string, Set<string>> = {
  Happy: new Set(["Positive"]), Negative: new Set(["Negative"]), Boundary: new Set(["Boundary"]),
  UI: new Set(["UI", "Usability"]), Security: new Set(["Security"]), Network: new Set(["Network", "Perf"]),
};
const CHECKLIST = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates", "baseline-checklist.md");
export const PRIORITIES = new Set(["P1", "P2", "P3"]);
export const TECHNIQUES = new Set(["EP", "BVA", "DecisionTable", "StateTransition", "ErrorGuessing",
  "UseCase", "Security", "Usability", "Perf"]);
export const RISKS = new Set(["High", "Medium", "Low"]);
export const SUITES = new Set(["Smoke", "Functional", "Regression"]);
export const AUTOMATION = new Set(["Auto", "Manual", "Later"]);
export const LEVELS = new Set(["Unit", "API", "UI"]);
export const FIELDS = ["REQ", "Cond", "Type", "Priority", "Technique", "Suite",
  "Automation", "Level", "Automation note", "Preconditions", "Test data", "Steps", "Expected"] as const;
const VAGUE = [
  "works correctly", "work correctly", "as expected", "works properly",
  "works fine", "is correct", "displayed correctly", "behaves normally",
  "successfully", "hoạt động bình thường", "hoạt động đúng", "đúng như mong đợi",
  "như mong đợi", "hiển thị đúng", "xử lý đúng", "không có lỗi",
];
const MAX_TC_PER_COND = 3;
const MAX_STEPS = 10;

export type Req = { risk: string; quotes: string[]; baseline: string | null; in_scope: boolean; statement: string };
export type Cond = { reqs: string[]; technique: string; title: string };
export type TestCase = { id: string; title: string; f: Record<string, string> };
type Report = (msg: string) => void;

const quoted = (s: string): string[] => [...s.matchAll(/["“]([^"”\n]+)["”]/g)].map((m) => m[1]);

const flat = (s: string): string => s.toLowerCase().split(/[\s\x1c-\x1f\x85]+/).filter(Boolean).join(" ");

/** Stop spreadsheet apps from running test data such as =HYPERLINK(...) as a formula. */
const safeCell = (v: string): string => (/^[=+\-@]/.test(v) ? "'" + v : v);

function writeCsv(path: string, header: string[], rows: string[][]): void {
  writeCsvFile(path, [header, ...rows.map((row) => row.map(safeCell))]); // BOM: Excel-friendly
}

function baselineIds(): Set<string> {
  try {
    return new Set([...readText(CHECKLIST).matchAll(/^\|\s*(BL-[A-Z-]+)\s*\|/gm)].map((m) => m[1]));
  } catch {
    return new Set();
  }
}

/** Trace REQs back to the original spec: quotes exist, listed rules are all cited. */
function checkSource(spec: string, reqs: Record<string, Req>, E: Report, W: Report): void {
  const specFlat = flat(spec);
  const cited: string[] = [];
  const knownBl = baselineIds();
  for (const [rid, r] of Object.entries(reqs)) {
    if (r.baseline) {
      if (!knownBl.has(r.baseline)) E(`${rid}: unknown baseline item ${r.baseline} (see templates/baseline-checklist.md)`);
      continue;
    }
    if (!r.quotes.length) E(`${rid}: Source has no quoted text from the spec`);
    for (const q of r.quotes) {
      if (!specFlat.includes(flat(q))) E(`${rid}: Source quote not found in spec: '${q}'`);
      else cited.push(flat(q));
    }
  }
  let inDesign = false; // "## Design (Figma snapshot)" lists UI texts, not rules
  for (const line of splitLines(spec)) {
    if (line.startsWith("## ")) inDesign = line.toLowerCase().startsWith("## design");
    const m = /^\s*(?:\d+[.)]|[-*])\s+(.+)$/.exec(line);
    if (m && !inDesign) {
      const rule = flat(m[1]);
      if (!cited.some((q) => rule.includes(q))) W(`spec rule not cited by any REQ: '${m[1].trim()}'`);
    }
  }
}

/** Split text into [match, body] for each '### ' header matching headerRe (needs flags gm). */
function blocks(text: string, headerRe: RegExp): [RegExpExecArray, string][] {
  const ms = [...text.matchAll(headerRe)] as RegExpExecArray[];
  return ms.map((m, i) => {
    const end = i + 1 < ms.length ? ms[i + 1].index : text.length;
    const body = text.slice(m.index + m[0].length, end);
    // stop at next level-2 heading so trailing sections don't leak in
    const cut = body.search(/^## /m);
    return [m, cut >= 0 ? body.slice(0, cut) : body];
  });
}

export function parseReqs(text: string): Record<string, Req> {
  const reqs: Record<string, Req> = {};
  for (const [m, body] of blocks(text, new RegExp(String.raw`^###\s+(REQ-\d+)${B_AFTER}.*$`, "gmu"))) {
    const scope = new RegExp(String.raw`^-\s*Scope:\s*(${WORD}+)`, "mu").exec(body);
    const stmt = /^-\s*Statement:\s*(.+)$/m.exec(body);
    const risk = new RegExp(String.raw`^-\s*Risk:\s*(${WORD}+)`, "mu").exec(body);
    const source = /^-\s*Source:\s*(.+)$/m.exec(body);
    reqs[m[1]] = {
      risk: risk ? risk[1] : "",
      quotes: source ? quoted(source[1]) : [],
      baseline: source ? (/^\s*Baseline\s+(BL-[A-Z-]+)/.exec(source[1])?.[1] ?? null) : null,
      in_scope: !(scope && scope[1].toLowerCase() === "out"),
      statement: stmt ? stmt[1].trim() : "",
    };
  }
  return reqs;
}

function notTested(text: string): string {
  const m = /^##\s+Not Tested\s*$/m.exec(text);
  if (!m) return "";
  const rest = text.slice(m.index + m[0].length);
  const cut = rest.search(/^## /m);
  return cut >= 0 ? rest.slice(0, cut) : rest;
}

export function parseDesign(text: string): Record<string, Cond> {
  const conds: Record<string, Cond> = {};
  for (const [m] of blocks(text, /^###\s+(COND-\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*(.*)$/gm)) {
    conds[m[1]] = {
      reqs: m[2].split(",").map((r) => r.trim()).filter(Boolean),
      technique: m[3].trim(),
      title: m[4].trim(),
    };
  }
  return conds;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FIELD_RE = new RegExp(String.raw`^-\s*(${FIELDS.map(escapeRe).join("|")}):\s*(.*)$`);

export function parseTcs(text: string): TestCase[] {
  const tcs: TestCase[] = [];
  for (const [m, body] of blocks(text, /^###\s+(TC-\d+)\s*\|\s*(.*)$/gm)) {
    const f: Record<string, string> = {};
    let cur: string | null = null;
    for (const line of splitLines(body)) {
      const h = FIELD_RE.exec(line);
      if (h) {
        cur = h[1];
        f[cur] = h[2].trim();
      } else if (cur && line.trim()) {
        f[cur] += "\n" + line.trim();
      }
    }
    for (const k of Object.keys(f)) f[k] = f[k].trim(); // no blank first line in exports
    tcs.push({ id: m[1], title: m[2].trim(), f });
  }
  return tcs;
}

/** '1. a\n- x\n2. b' -> {1:'a x', 2:'b'}  ('- ' bullets belong to the item above) */
function numbered(s: string): Map<number, string> {
  const out = new Map<number, string>();
  let cur: number | null = null;
  for (const line of splitLines(s)) {
    const m = /^\s*(\d+)[.)]\s*(.*)$/.exec(line);
    const b = /^\s*[-*•]\s*(.+)$/.exec(line);
    if (m) {
      cur = Number(m[1]);
      out.set(cur, m[2].trim());
    } else if (b && cur !== null) {
      out.set(cur, (out.get(cur)! + " " + b[1].trim()).trim());
    }
  }
  return out;
}

const norm = (s: string): string => s.toLowerCase().replace(new RegExp(`${NOT_WORD}+`, "gu"), " ").trim();
const splitIds = (s: string): string[] => s.split(",").map((x) => x.trim());

const USAGE = "validate_testcases.ts [-h] --reqs REQS --design DESIGN --tc TC [--strict] [--export EXPORT] " +
  "[--rtm RTM] [--input INPUT] [--conds CONDS]";

function parseCli(argv: string[]) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        reqs: { type: "string" }, design: { type: "string" }, tc: { type: "string" },
        strict: { type: "boolean" }, export: { type: "string" }, rtm: { type: "string" },
        input: { type: "string" }, conds: { type: "string" }, help: { type: "boolean", short: "h" },
      },
    }));
  } catch (e) {
    usageError("validate_testcases.ts", USAGE, (e as Error).message);
  }
  if (values.help) {
    console.log(`usage: ${USAGE}\n\n--conds  check only this slice (parallel writers)`);
    process.exit(0);
  }
  const missing = (["reqs", "design", "tc"] as const).filter((k) => values[k] === undefined);
  if (missing.length) {
    usageError("validate_testcases.ts", USAGE,
      `the following arguments are required: ${missing.map((k) => "--" + k).join(", ")}`);
  }
  return values as typeof values & { reqs: string; design: string; tc: string };
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const a = parseCli(argv);

  let reqText: string, reqs: Record<string, Req>, spec: string | null, designText: string,
    conds: Record<string, Cond>, tcs: TestCase[];
  try {
    reqText = readText(a.reqs);
    reqs = parseReqs(reqText);
    spec = a.input ? readText(a.input) : null;
    designText = readText(a.design);
    conds = parseDesign(designText);
    tcs = parseTcs(readText(a.tc));
  } catch (e) {
    console.log(`ERROR input: ${(e as Error).message}`);
    return 2;
  }
  const errors: string[] = [];
  const warns: string[] = [];
  const E: Report = (m) => void errors.push(m);
  const W: Report = (m) => void warns.push(m);
  const reqIds = Object.keys(reqs);
  const condIds = Object.keys(conds);

  if (!reqIds.length) E("no REQ-xxx blocks found in requirements file");
  if (!condIds.length) E("no COND-xxx blocks found in design file");
  if (!tcs.length) E("no TC-xxx blocks found in test case file");

  if (spec === null) W("no --input: REQs were not traced back to the spec");
  else checkSource(spec, reqs, E, W);
  for (const line of splitLines(reqText)) {
    if (/^-\s*Q-\d+\s*\[BLOCKING\]/.test(line) && !/Answer:[ \t]*(?!<)\S/.test(line)) {
      E(`unanswered blocking question: ${line.slice(2).trim()}`);
    }
  }
  for (const [rid, r] of Object.entries(reqs)) {
    if (r.in_scope && !RISKS.has(r.risk)) E(`${rid}: Risk must be one of ${listStr(sortCodePoints(RISKS))}`);
  }

  const selected = new Set(a.conds ? a.conds.split(",").map((c) => c.trim()) : condIds);
  for (const c of sortCodePoints([...selected].filter((c) => !Object.hasOwn(conds, c)))) E(`--conds: unknown condition ${c}`);
  if (a.conds && (a.export || a.rtm)) E("--conds checks a slice only; export needs the full set");

  // design -> requirements
  for (const [cid, c] of Object.entries(conds)) {
    for (const r of c.reqs) if (!Object.hasOwn(reqs, r)) E(`${cid}: unknown requirement ${r}`);
    if (!TECHNIQUES.has(c.technique)) E(`${cid}: technique '${c.technique}' not in ${listStr(sortCodePoints(TECHNIQUES))}`);
  }
  const coveredReqs = new Set(Object.values(conds).flatMap((c) => c.reqs));
  for (const [rid, r] of Object.entries(reqs)) {
    if (r.in_scope && !coveredReqs.has(rid)) E(`${rid}: in-scope requirement has no COND in design`);
    if (!r.statement) W(`${rid}: missing Statement`);
  }

  // test cases
  const answers = [...reqText.matchAll(/(?:Answer|Assumption):(.*)$/gm)].map((m) => m[1]).join(" ");
  const known = spec === null ? "" : flat(spec + " " + answers);
  const tcRe = new RegExp(String.raw`${B_BEFORE}TC-\d+${B_AFTER}`, "gu");
  const seenIds = new Set<string>();
  const perCond: Record<string, string[]> = {};
  const sigs = new Map<string, string>();
  for (const tc of tcs) {
    const t = tc.id;
    const f = tc.f;
    const get = (k: string) => f[k] ?? "";
    if (seenIds.has(t)) E(`${t}: duplicate id`);
    seenIds.add(t);
    for (const k of FIELDS) {
      if (k === "Automation note" && f.Automation === "Auto") continue; // only Manual / Later must explain why
      if (!get(k).trim()) E(`${t}: missing/empty field '${k}'`);
    }
    const refText = ["Preconditions", "Test data", "Steps", "Expected"].map(get).join(" ");
    const others = sortCodePoints(new Set([...refText.matchAll(tcRe)].map((m) => m[0]).filter((x) => x !== t)));
    if (others.length) W(`${t}: refers to ${listStr(others)} - test cases must be independent`);
    const data = get("Test data").trim();
    if (data && data.toUpperCase() !== "N/A" && !data.includes("=")) {
      W(`${t}: Test data should be 'key=value; ...' (or N/A) for automation`);
    }
    const trs = get("REQ").split(",").map((x) => x.trim()).filter(Boolean);
    for (const r of trs) if (!Object.hasOwn(reqs, r)) E(`${t}: unknown requirement ${r}`);
    const cond = get("Cond").trim();
    if (cond && !Object.hasOwn(conds, cond)) E(`${t}: unknown condition ${cond}`);
    else if (cond) {
      (perCond[cond] ??= []).push(t);
      if (trs.length && !trs.some((r) => conds[cond].reqs.includes(r))) {
        E(`${t}: REQ ${listStr(trs)} not linked to ${cond} (design says ${listStr(conds[cond].reqs)})`);
      }
    }
    if (f.Type && !TYPES.has(f.Type)) E(`${t}: Type '${f.Type}' invalid`);
    if (f.Priority && !PRIORITIES.has(f.Priority)) E(`${t}: Priority '${f.Priority}' invalid`);
    if (f.Technique && !TECHNIQUES.has(f.Technique)) E(`${t}: Technique '${f.Technique}' invalid`);

    for (const [key, allowed] of [["Suite", SUITES], ["Automation", AUTOMATION], ["Level", LEVELS]] as const) {
      if (f[key] && !allowed.has(f[key])) E(`${t}: ${key} '${f[key]}' invalid`);
    }
    const everything = Object.values(f).join(" ");
    const tbd = sortCodePoints(new Set([...everything.matchAll(/\[TBD[^\]]*\]/g)].map((m) => m[0])));
    if (tbd.length) {
      W(`${t}: open item(s) ${listStr(tbd)}`);
      if (f.Automation === "Auto") E(`${t}: cannot be Automation: Auto while ${listStr(tbd)} is open`);
    }
    if (spec !== null) {
      for (const text of quoted(get("Expected"))) {
        if (!known.includes(flat(text))) W(`${t}: quoted text '${text}' is not in the spec or answers - invented?`);
      }
    }

    const steps = numbered(get("Steps"));
    const exp = numbered(get("Expected"));
    const stepNos = [...steps.keys()].sort((x, y) => x - y);
    if (!steps.size) E(`${t}: Steps must be a numbered list`);
    else {
      if (stepNos.some((n, i) => n !== i + 1)) E(`${t}: step numbers not 1..n`);
      if (steps.size > MAX_STEPS) W(`${t}: ${steps.size} steps (> ${MAX_STEPS}) - split the TC?`);
    }
    if (!exp.size) E(`${t}: Expected must be a numbered list`);
    else if (steps.size) {
      const bad = [...exp.keys()].filter((n) => !steps.has(n)).sort((x, y) => x - y);
      if (bad.length) E(`${t}: Expected refers to missing step(s) ${listStr(bad)}`);
      const last = stepNos[stepNos.length - 1];
      if (!exp.has(last)) E(`${t}: last step ${last} has no Expected`);
    }
    for (const [n, txt] of exp) {
      const low = txt.toLowerCase();
      const hit = VAGUE.find((v) => low.includes(v));
      if (hit) W(`${t}: Expected #${n} is vague ('${hit}') - state the observable result`);
      else if (charCount(txt) < 12) W(`${t}: Expected #${n} too short to be observable: '${txt}'`);
    }

    const sig = norm(get("Steps")) + "|" + norm(get("Expected"));
    if (sigs.has(sig)) E(`${t}: identical steps+expected as ${sigs.get(sig)} (duplicate)`);
    else sigs.set(sig, t);
  }

  // near-duplicate titles
  for (let i = 0; i < tcs.length; i++) {
    for (let j = i + 1; j < tcs.length; j++) {
      const ratio = sequenceRatio(norm(tcs[i].title), norm(tcs[j].title));
      if (ratio >= 0.9) W(`${tcs[i].id} ~ ${tcs[j].id}: near-identical titles (${percentRounded(ratio)})`);
    }
  }

  // design coverage / over-testing
  for (const [cid, c] of Object.entries(conds)) {
    if (!selected.has(cid)) continue;
    const n = (perCond[cid] ?? []).length;
    const limit = MAX_TC_PER_COND + (c.technique === "BVA" ? 1 : 0);
    if (n === 0) E(`${cid}: no test case covers this condition`);
    else if (n > limit) W(`${cid}: ${n} TCs (> ${limit}) - possible over-testing`);
  }

  if (!a.conds) {
    for (const [rid, r] of Object.entries(reqs)) {
      const types = new Set(tcs.filter((tc) => splitIds(tc.f.REQ ?? "").includes(rid)).map((tc) => tc.f.Type));
      if (r.in_scope && r.risk === "High" && !["Negative", "Boundary", "Security", "Network"].some((x) => types.has(x))) {
        W(`${rid}: High risk but no Negative/Boundary/Security/Network TC`);
      }
    }
  }

  if (!a.conds && tcs.length) {
    const skipped = flat(notTested(designText));
    for (const [g, types] of Object.entries(GROUPS)) {
      if (!tcs.some((tc) => types.has(tc.f.Type)) && !skipped.includes(g.toLowerCase())) {
        W(`coverage group '${g}' has no TC and no reason under '## Not Tested'`);
      }
    }
  }

  const condsOf = (rid: string) => condIds.filter((c) => conds[c].reqs.includes(rid));
  const tcsOf = (cs: string[]) => cs.flatMap((c) => perCond[c] ?? []);
  console.log(`REQs=${reqIds.length} (in scope ${Object.values(reqs).filter((r) => r.in_scope).length})  ` +
    `CONDs=${condIds.length}  TCs=${tcs.length}`);
  console.log("\nCoverage  REQ -> COND -> TC");
  for (const [rid, r] of Object.entries(reqs)) {
    const cs = condsOf(rid);
    const ts = tcsOf(cs);
    console.log(`  ${rid}: ${cs.length} cond, ${ts.length} TC ${listStr(ts)}${r.in_scope ? "" : "  (out of scope)"}`);
  }
  for (const m of errors) console.log("ERROR   " + m);
  for (const m of warns) console.log("WARN    " + m);
  const verdict = errors.length || (a.strict && warns.length) ? "FAIL" : "PASS";
  const byType = new Map<string, number>();
  for (const tc of tcs) byType.set(tc.f.Type ?? "?", (byType.get(tc.f.Type ?? "?") ?? 0) + 1);
  console.log("Types    " + sortCodePoints(byType.keys()).map((k) => `${k}=${byType.get(k)}`).join("  "));
  console.log(`\nVERDICT: ${verdict}  (${errors.length} errors, ${warns.length} warnings)`);

  if (a.export && verdict === "PASS") {
    writeCsv(a.export, ["TC ID", "Title", ...FIELDS.map((k) => (k === "Cond" ? "Condition" : k))],
      tcs.map((tc) => [tc.id, tc.title, ...FIELDS.map((k) => tc.f[k] ?? "")]));
    console.log(`Exported ${tcs.length} test cases -> ${a.export}`);
  }
  if (a.rtm && verdict === "PASS") {
    const rows = Object.entries(reqs).map(([rid, r]) => {
      const cs = condsOf(rid);
      return [rid, r.risk, r.in_scope ? "in" : "out", r.statement, cs.join(" "), tcsOf(cs).join(" ")];
    });
    writeCsv(a.rtm, ["REQ", "Risk", "Scope", "Statement", "Conditions", "Test cases"], rows);
    console.log(`Exported traceability matrix -> ${a.rtm}`);
  }
  return verdict === "PASS" ? 0 : 1;
}

if (isMain(import.meta.url)) process.exitCode = main();
