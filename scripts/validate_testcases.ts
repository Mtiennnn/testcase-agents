#!/usr/bin/env -S npx tsx
/**
 * Deterministic verifier for the test-case pipeline (no runtime dependencies).
 *
 * Usage:
 *   npx tsx scripts/validate_testcases.ts --mode design --reqs 01-requirements.md --design 02-test-design.md
 *   npx tsx scripts/validate_testcases.ts --reqs 01-requirements.md --design 02-test-design.md \
 *       --tc 03-testcases.md [--input 00-input.md] [--strict] [--export testcases.csv] [--rtm rtm.csv]
 *
 * "design" mode runs before any 03-testcases.md exists (checks 01 + 02 only: missing, duplicate or
 * over-provisioned conditions). "testcase" mode (default, needs --tc) also checks the two 03-testcases.md
 * tables ("## Test Cases", 8 columns; "## Traceability", REQ/Cond/Type/...), joined by ID.
 *
 * Exit code: 0 = no errors, 1 = errors (or warnings with --strict), 2 = bad input.
 * Checks the contract in templates/testcase-format.md.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  B_AFTER, B_BEFORE, NOT_WORD, WORD, isMain, charCount, readText, listStr, similarity, sortCodePoints,
  splitLines, parseCli, writeCsvFile,
} from "./lib/text.ts";

export const TYPES = new Set(["Positive", "Negative", "Boundary", "UI", "Usability", "Security", "Network", "Perf"]);
// coverage group -> Types (Traceability table) that satisfy it (user-facing names used in "## Not Tested")
export const GROUPS: Record<string, Set<string>> = {
  Happy: new Set(["Positive"]), Negative: new Set(["Negative"]), Boundary: new Set(["Boundary"]),
  UI: new Set(["UI", "Usability"]), Security: new Set(["Security"]), Network: new Set(["Network", "Perf"]),
};
// coverage group -> Technique (02-test-design.md) that satisfies it, for "design" mode (no Type yet)
const GROUPS_BY_TECHNIQUE: Record<string, Set<string>> = {
  Happy: new Set(["UseCase"]), Negative: new Set(["EP"]), Boundary: new Set(["BVA"]),
  UI: new Set(["Usability"]), Security: new Set(["Security"]), Network: new Set(["ErrorGuessing", "Perf"]),
};
const CHECKLIST = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates", "baseline-checklist.md");
export const PRIORITIES = new Set(["P1", "P2", "P3"]);
export const TECHNIQUES = new Set(["EP", "BVA", "DecisionTable", "StateTransition", "ErrorGuessing",
  "UseCase", "Security", "Usability", "Perf"]);
export const RISKS = new Set(["High", "Medium", "Low"]);
export const SUITES = new Set(["Smoke", "Functional", "Regression"]);
export const AUTOMATION = new Set(["Auto", "Manual", "Later"]);
export const LEVELS = new Set(["Unit", "API", "UI"]);
/** Traceability columns that only accept a fixed set of values, in the order they are reported. */
const ENUM_FIELDS = [["Type", TYPES], ["Priority", PRIORITIES], ["Technique", TECHNIQUES], ["Suite", SUITES],
  ["Automation", AUTOMATION], ["Level", LEVELS]] as const;
/** "## Test Cases" columns, in order. */
const TC_COLUMNS = ["ID", "Test Case Description", "Test Case Procedure", "Test Data", "Expected Output",
  "Test date", "Result", "Note"] as const;
const VAGUE = [
  "works correctly", "work correctly", "as expected", "works properly",
  "works fine", "is correct", "displayed correctly", "behaves normally",
  "successfully", "hoạt động bình thường", "hoạt động đúng", "đúng như mong đợi",
  "như mong đợi", "hiển thị đúng", "xử lý đúng", "không có lỗi", "hợp lý",
];
const GENERIC_PLACEHOLDER = [
  "data hợp lệ", "giá trị hợp lệ", "dữ liệu hợp lệ", "valid data", "valid value", "valid input", "any value",
];
const MAX_TC_PER_COND = 3;
const MAX_STEPS = 6;
const MAX_EXPECTED_ITEMS = 4;
const MAX_DESC_WORDS = 25;

export type Req = { risk: string; quotes: string[]; baseline: string | null; in_scope: boolean; statement: string };
export type Cond = { reqs: string[]; technique: string; title: string; check: string; rationale: string; plannedTcs: number | null };
export type TestCase = { id: string; description: string; f: Record<string, string> };
type Report = (msg: string) => void;

const quoted = (s: string): string[] => [...s.matchAll(/["“]([^"”\n]+)["”]/g)].map((m) => m[1]);
/** Strip `<...>` placeholders so their free-text description never trips another check. */
const stripPlaceholders = (s: string): string => s.replace(/<[^<>]*>/g, " ");

/** "REQ-001, REQ-002" -> ["REQ-001", "REQ-002"] (empty parts dropped). */
const splitIds = (s: string): string[] => s.split(",").map((x) => x.trim()).filter(Boolean);

const flat = (s: string): string => s.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;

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
  let inDesign = false; // "## Design (Figma snapshot)" and "## Design Sample Data" list UI/sample text, not rules
  for (const line of splitLines(spec)) {
    if (line.startsWith("## ")) inDesign = /^## design/i.test(line);
    const m = /^\s*(?:\d+[.)]|[-*])\s+(.+)$/.exec(line);
    if (m && !inDesign) {
      const rule = flat(m[1]);
      if (!cited.some((q) => rule.includes(q))) W(`spec rule not cited by any REQ: '${m[1].trim()}'`);
    }
  }
}

/** Text up to the next level-2 heading, so trailing sections don't leak in. */
function untilH2(s: string): string {
  const cut = s.search(/^## /m);
  return cut >= 0 ? s.slice(0, cut) : s;
}

/** Split text into [match, body] for each '### ' header matching headerRe (needs flags gm). */
function blocks(text: string, headerRe: RegExp): [RegExpExecArray, string][] {
  const ms = [...text.matchAll(headerRe)] as RegExpExecArray[];
  return ms.map((m, i) => {
    const end = i + 1 < ms.length ? ms[i + 1].index : text.length;
    return [m, untilH2(text.slice(m.index + m[0].length, end))];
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

/** Raw strings under "## Design Sample Data" (one per "- " bullet; surrounding quotes stripped). */
export function parseDesignSampleData(text: string): string[] {
  const m = /^##\s+Design Sample Data\s*$/m.exec(text);
  if (!m) return [];
  const section = untilH2(text.slice(m.index + m[0].length));
  return splitLines(section)
    .map((l) => /^\s*-\s*(.+?)\s*(?:<!--.*-->)?\s*$/.exec(l)?.[1])
    .filter((x): x is string => !!x)
    .map((x) => x.replace(/^["“](.+)["”]$/, "$1").trim())
    .filter(Boolean);
}

function notTested(text: string): string {
  const m = /^##\s+Not Tested\s*$/m.exec(text);
  return m ? untilH2(text.slice(m.index + m[0].length)) : "";
}

export function parseDesign(text: string): Record<string, Cond> {
  const conds: Record<string, Cond> = {};
  for (const [m, body] of blocks(text, /^###\s+(COND-\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*(.*)$/gm)) {
    const check = /^-\s*Check:\s*(.+)$/m.exec(body);
    const rationale = /^-\s*Rationale:\s*(.+)$/m.exec(body);
    const planned = /^-\s*Planned-TCs:\s*(\d+)/m.exec(body);
    conds[m[1]] = {
      reqs: splitIds(m[2]),
      technique: m[3].trim(),
      title: m[4].trim(),
      check: check ? check[1].trim() : "",
      rationale: rationale ? rationale[1].trim() : "",
      plannedTcs: planned ? Number(planned[1]) : null,
    };
  }
  return conds;
}

/** A GFM pipe table under a "## <heading>" section: header row, separator row, then data rows. */
function parseTable(text: string, heading: string): { headers: string[]; rows: string[][] } | null {
  const h = new RegExp(String.raw`^##\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\s*$`, "mi").exec(text);
  if (!h) return null;
  const section = untilH2(text.slice(h.index + h[0].length));
  const lines = splitLines(section).map((l) => l.trim()).filter((l) => l.startsWith("|"));
  if (lines.length < 2) return null;
  const splitRow = (line: string): string[] => {
    let s = line;
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split("|").map((c) => c.trim());
  };
  return { headers: splitRow(lines[0]), rows: lines.slice(2).map(splitRow) };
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

const br2nl = (s: string): string => s.replace(/<br\s*\/?>/gi, "\n");
const norm = (s: string): string => s.toLowerCase().replace(new RegExp(`${NOT_WORD}+`, "gu"), " ").trim();

/** Parse the two "03-testcases.md" tables and merge them by ID into one TestCase per row. */
export function parseTcs(text: string): TestCase[] {
  const tcTable = parseTable(text, "Test Cases");
  const traceTable = parseTable(text, "Traceability");
  const tcs: TestCase[] = [];
  if (!tcTable) return tcs;
  const traceById = new Map<string, Record<string, string>>();
  if (traceTable) {
    for (const row of traceTable.rows) {
      const rec: Record<string, string> = {};
      traceTable.headers.forEach((h, i) => (rec[h] = (row[i] ?? "").trim()));
      if (rec.ID) traceById.set(rec.ID, rec);
    }
  }
  for (const row of tcTable.rows) {
    const rec: Record<string, string> = {};
    tcTable.headers.forEach((h, i) => (rec[h] = (row[i] ?? "").trim()));
    if (!rec.ID) continue;
    const f: Record<string, string> = { ...rec, ...(traceById.get(rec.ID) ?? {}) };
    delete f.ID;
    tcs.push({ id: rec.ID, description: rec["Test Case Description"] ?? "", f });
  }
  return tcs;
}

const USAGE = "validate_testcases.ts [-h] --reqs REQS --design DESIGN [--mode design|testcase] [--tc TC] " +
  "[--strict] [--export EXPORT] [--rtm RTM] [--input INPUT]";

type Args = { reqs: string; design: string; tc?: string; mode?: string; strict?: boolean; export?: string;
  rtm?: string; input?: string };

/** Everything shared by both modes: REQ/baseline/question checks, REQ -> COND coverage. */
function checkReqsAndDesign(reqText: string, reqs: Record<string, Req>, designText: string,
  conds: Record<string, Cond>, spec: string | null, E: Report, W: Report): void {
  if (!Object.keys(reqs).length) E("no REQ-xxx blocks found in requirements file");
  if (!Object.keys(conds).length) E("no COND-xxx blocks found in design file");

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

  for (const [cid, c] of Object.entries(conds)) {
    for (const r of c.reqs) if (!Object.hasOwn(reqs, r)) E(`${cid}: unknown requirement ${r}`);
    if (!TECHNIQUES.has(c.technique)) E(`${cid}: technique '${c.technique}' not in ${listStr(sortCodePoints(TECHNIQUES))}`);
  }
  const coveredReqs = new Set(Object.values(conds).flatMap((c) => c.reqs));
  for (const [rid, r] of Object.entries(reqs)) {
    if (r.in_scope && !coveredReqs.has(rid)) E(`${rid}: in-scope requirement has no COND in design`);
    if (!r.statement) W(`${rid}: missing Statement`);
  }

  // duplicate / over-provisioned conditions (shortcut: Rationale presence isn't quality-checked, just existence)
  const condSigs = new Map<string, string>();
  for (const [cid, c] of Object.entries(conds)) {
    const sig = sortCodePoints(c.reqs).join(",") + "|" + c.technique + "|" + norm(c.check);
    if (c.check && condSigs.has(sig)) W(`${cid} ~ ${condSigs.get(sig)}: duplicate condition (same REQ + technique + check)`);
    else if (c.check) condSigs.set(sig, cid);
    const limit = MAX_TC_PER_COND + (c.technique === "BVA" ? 1 : 0);
    if (c.plannedTcs === null) W(`${cid}: missing Planned-TCs`);
    else if (c.plannedTcs > limit && !c.rationale) W(`${cid}: Planned-TCs ${c.plannedTcs} (> ${limit}) with no Rationale - over-provisioned?`);
  }
  const totalPlanned = [...new RegExp(String.raw`Total planned TCs:\s*(\d+)`).exec(designText) ?? []][1];
  if (totalPlanned) {
    const sum = Object.values(conds).reduce((s, c) => s + (c.plannedTcs ?? 0), 0);
    if (sum !== Number(totalPlanned)) W(`## Coverage says Total planned TCs: ${totalPlanned}, but CONDs sum to ${sum}`);
  }

  const skipped = flat(notTested(designText));
  for (const [g, techs] of Object.entries(GROUPS_BY_TECHNIQUE)) {
    if (!Object.values(conds).some((c) => techs.has(c.technique)) && !skipped.includes(g.toLowerCase())) {
      W(`coverage group '${g}' has no COND and no reason under '## Not Tested'`);
    }
  }
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const a = parseCli<Args>("validate_testcases.ts", USAGE, argv, {
    reqs: { type: "string" }, design: { type: "string" }, tc: { type: "string" }, mode: { type: "string" },
    strict: { type: "boolean" }, export: { type: "string" }, rtm: { type: "string" }, input: { type: "string" },
  }, ["reqs", "design"], "\n\n--mode  design (01+02 only, before 03 exists) or testcase (default, needs --tc)");

  const mode = a.mode === "design" ? "design" : "testcase";
  if (mode === "testcase" && !a.tc) {
    console.log("ERROR input: --tc is required in testcase mode (or pass --mode design)");
    return 2;
  }

  let reqText: string, reqs: Record<string, Req>, spec: string | null, designText: string,
    conds: Record<string, Cond>, tcs: TestCase[] = [], tcText = "";
  try {
    reqText = readText(a.reqs);
    reqs = parseReqs(reqText);
    spec = a.input ? readText(a.input) : null;
    designText = readText(a.design);
    conds = parseDesign(designText);
    if (mode === "testcase") {
      tcText = readText(a.tc!);
      tcs = parseTcs(tcText);
    }
  } catch (e) {
    console.log(`ERROR input: ${(e as Error).message}`);
    return 2;
  }
  const errors: string[] = [];
  const warns: string[] = [];
  const E: Report = (m) => void errors.push(m);
  const W: Report = (m) => void warns.push(m);

  checkReqsAndDesign(reqText, reqs, designText, conds, spec, E, W);

  if (mode === "design") {
    const verdict = errors.length || (a.strict && warns.length) ? "FAIL" : "PASS";
    console.log(`Mode design  REQs=${Object.keys(reqs).length}  CONDs=${Object.keys(conds).length}`);
    for (const m of errors) console.log("ERROR   " + m);
    for (const m of warns) console.log("WARN    " + m);
    console.log(`\nVERDICT: ${verdict}  (${errors.length} errors, ${warns.length} warnings)`);
    return verdict === "PASS" ? 0 : 1;
  }

  // ---- testcase mode: the two 03-testcases.md tables ----
  if (!/^##\s+Test Cases\s*$/m.test(tcText)) E("no '## Test Cases' table found");
  if (!/^##\s+Traceability\s*$/m.test(tcText)) E("no '## Traceability' table found");
  if (!tcs.length) E("no rows found in the Test Cases / Traceability tables");

  const idsOf = (table: { rows: string[][] } | null): string[] => (table?.rows ?? []).map((r) => r[0]?.trim() ?? "").filter(Boolean);
  const reportDuplicates = (ids: string[], tableName: string): void => {
    for (const id of sortCodePoints(new Set(ids))) {
      if (ids.filter((x) => x === id).length > 1) E(`${id}: duplicate row in ${tableName} table`);
    }
  };
  const tc1Ids = idsOf(parseTable(tcText, "Test Cases"));
  const tc2Ids = idsOf(parseTable(tcText, "Traceability"));
  reportDuplicates(tc1Ids, "Test Cases");
  reportDuplicates(tc2Ids, "Traceability");
  for (const id of sortCodePoints(new Set(tc1Ids))) if (!tc2Ids.includes(id)) E(`${id}: in Test Cases table but missing from Traceability`);
  for (const id of sortCodePoints(new Set(tc2Ids))) if (!tc1Ids.includes(id)) E(`${id}: in Traceability table but missing from Test Cases`);

  const sampleData = spec !== null ? parseDesignSampleData(reqText) : [];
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
    if (seenIds.has(t)) continue; // already reported as a duplicate row above
    seenIds.add(t);

    for (const col of TC_COLUMNS) {
      if (["ID", "Test date", "Result", "Note"].includes(col)) continue; // ID is tc.id; the rest are left blank
      if (!get(col).trim()) E(`${t}: missing/empty column '${col}'`);
    }
    for (const col of ["Test date", "Result", "Note"]) {
      if (get(col).trim()) W(`${t}: '${col}' should be left blank for the tester`);
    }

    if (wordCount(get("Test Case Description")) > MAX_DESC_WORDS) {
      W(`${t}: Test Case Description is ${wordCount(get("Test Case Description"))} words (> ${MAX_DESC_WORDS})`);
    }

    const procedure = br2nl(get("Test Case Procedure"));
    const precondition = /^Precondition:\s*(.*)$/im.exec(procedure)?.[1]?.trim() ?? "";
    if (!precondition) E(`${t}: Test Case Procedure has no 'Precondition:' line`);
    const steps = numbered(procedure);
    const stepNos = [...steps.keys()].sort((x, y) => x - y);
    if (!steps.size) E(`${t}: Test Case Procedure has no numbered steps`);
    else {
      if (stepNos.some((n, i) => n !== i + 1)) E(`${t}: step numbers not 1..n`);
      if (steps.size > MAX_STEPS) W(`${t}: ${steps.size} steps (> ${MAX_STEPS}) - split the TC?`);
    }

    const dataLines = br2nl(get("Test Data")).split("\n").map((l) => l.trim()).filter(Boolean);
    for (const line of dataLines) {
      if (!line.includes("=")) { E(`${t}: Test Data line '${line}' should be 'key=value' or 'key=<description>'`); continue; }
      const value = line.slice(line.indexOf("=") + 1).trim();
      const ph = /^<(.+)>$/.exec(value);
      if (ph && (wordCount(ph[1]) < 2 || GENERIC_PLACEHOLDER.some((g) => flat(ph[1]).includes(g)))) {
        W(`${t}: Test Data placeholder '${value}' is too generic - describe enough to prepare the data`);
      }
    }

    const expectedRaw = br2nl(get("Expected Output"));
    const exp = numbered(expectedRaw);
    if (!exp.size) E(`${t}: Expected Output must be a numbered list`);
    else {
      if (exp.size > MAX_EXPECTED_ITEMS) W(`${t}: ${exp.size} Expected items (> ${MAX_EXPECTED_ITEMS})`);
      if (steps.size) {
        const bad = [...exp.keys()].filter((n) => !steps.has(n)).sort((x, y) => x - y);
        if (bad.length) E(`${t}: Expected Output refers to missing step(s) ${listStr(bad)}`);
        const last = stepNos[stepNos.length - 1];
        if (!exp.has(last)) E(`${t}: last step ${last} has no Expected Output`);
      }
    }
    for (const [n, txt] of exp) {
      const low = txt.toLowerCase();
      const hit = VAGUE.find((v) => low.includes(v));
      if (hit) W(`${t}: Expected Output #${n} is vague ('${hit}') - state the observable result`);
      else if (charCount(txt) < 12) W(`${t}: Expected Output #${n} too short to be observable: '${txt}'`);
    }

    // sample-data leak: a Figma sample-data string used as a literal value, outside any <...> placeholder
    if (sampleData.length) {
      const haystacks: [string, string][] = [
        ["Precondition", stripPlaceholders(precondition)],
        ["Test Data", dataLines.filter((l) => !/=\s*<.+>$/.test(l)).join(" ")],
        ["Expected Output", stripPlaceholders(expectedRaw)],
      ];
      for (const [field, text] of haystacks) {
        const lowText = flat(text);
        for (const sample of sampleData) {
          if (sample.length >= 3 && lowText.includes(flat(sample))) {
            E(`${t}: ${field} reuses Figma sample data '${sample}' as a literal value - use a <description> placeholder`);
          }
        }
      }
    }

    const refText = [precondition, get("Test Data"), expectedRaw].join(" ");
    const others = sortCodePoints(new Set([...refText.matchAll(tcRe)].map((m) => m[0]).filter((x) => x !== t)));
    if (others.length) W(`${t}: refers to ${listStr(others)} - test cases must be independent`);

    if (spec !== null) {
      for (const text of quoted(stripPlaceholders(expectedRaw))) {
        if (!known.includes(flat(text))) W(`${t}: quoted text '${text}' is not in the spec or answers - invented?`);
      }
    }

    const trs = splitIds(get("REQ"));
    for (const r of trs) if (!Object.hasOwn(reqs, r)) E(`${t}: unknown requirement ${r}`);
    const cond = get("Cond").trim();
    if (cond && !Object.hasOwn(conds, cond)) E(`${t}: unknown condition ${cond}`);
    else if (cond) {
      (perCond[cond] ??= []).push(t);
      if (trs.length && !trs.some((r) => conds[cond].reqs.includes(r))) {
        E(`${t}: REQ ${listStr(trs)} not linked to ${cond} (design says ${listStr(conds[cond].reqs)})`);
      }
    }
    for (const [key, allowed] of ENUM_FIELDS) {
      if (f[key] && !allowed.has(f[key])) E(`${t}: ${key} '${f[key]}' invalid`);
    }
    if (f.Automation === "Manual" || f.Automation === "Later") {
      if (!get("Automation note").trim()) E(`${t}: missing/empty field 'Automation note'`);
    }

    const everything = Object.values(f).join(" ") + " " + get("Test Case Description") + " " + procedure + " " + get("Test Data") + " " + expectedRaw;
    const tbd = sortCodePoints(new Set([...everything.matchAll(/\[TBD[^\]]*\]/g)].map((m) => m[0])));
    if (tbd.length) {
      W(`${t}: open item(s) ${listStr(tbd)}`);
      if (f.Automation === "Auto") E(`${t}: cannot be Automation: Auto while ${listStr(tbd)} is open`);
    }

    // Test Data is part of the signature too: a BVA set reuses the same Procedure/Expected wording on
    // purpose and is only told apart by its (concrete) data.
    const sig = norm(procedure) + "|" + norm(get("Test Data")) + "|" + norm(expectedRaw);
    if (sigs.has(sig)) E(`${t}: identical procedure+data+expected as ${sigs.get(sig)} (duplicate)`);
    else sigs.set(sig, t);
  }

  // near-duplicate descriptions
  for (let i = 0; i < tcs.length; i++) {
    for (let j = i + 1; j < tcs.length; j++) {
      const ratio = similarity(norm(tcs[i].description), norm(tcs[j].description));
      if (ratio >= 0.9) W(`${tcs[i].id} ~ ${tcs[j].id}: near-identical descriptions (${Math.round(ratio * 100)}%)`);
    }
  }

  // design coverage / over-testing (cause: design, since it is a per-COND TC count)
  for (const [cid, c] of Object.entries(conds)) {
    const n = (perCond[cid] ?? []).length;
    const limit = MAX_TC_PER_COND + (c.technique === "BVA" ? 1 : 0);
    if (n === 0) E(`${cid}: no test case covers this condition`);
    else if (n > limit) W(`${cid}: ${n} TCs (> ${limit}) - possible over-testing (design cause: raise Planned-TCs or writer cause: duplicate/redundant TC)`);
  }

  for (const [rid, r] of Object.entries(reqs)) {
    const types = new Set(tcs.filter((tc) => splitIds(tc.f.REQ ?? "").includes(rid)).map((tc) => tc.f.Type));
    if (r.in_scope && r.risk === "High" && !["Negative", "Boundary", "Security", "Network"].some((x) => types.has(x))) {
      W(`${rid}: High risk but no Negative/Boundary/Security/Network TC`);
    }
  }

  if (tcs.length) {
    const skipped = flat(notTested(designText));
    for (const [g, types] of Object.entries(GROUPS)) {
      if (!tcs.some((tc) => types.has(tc.f.Type)) && !skipped.includes(g.toLowerCase())) {
        W(`coverage group '${g}' has no TC and no reason under '## Not Tested'`);
      }
    }
  }

  const condsOf = (rid: string) => Object.keys(conds).filter((c) => conds[c].reqs.includes(rid));
  const tcsOf = (cs: string[]) => cs.flatMap((c) => perCond[c] ?? []);
  console.log(`REQs=${Object.keys(reqs).length} (in scope ${Object.values(reqs).filter((r) => r.in_scope).length})  ` +
    `CONDs=${Object.keys(conds).length}  TCs=${tcs.length}`);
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
    writeCsv(a.export, [...TC_COLUMNS], tcs.map((tc) => [tc.id, ...TC_COLUMNS.slice(1).map((c) => tc.f[c] ?? "")]));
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
