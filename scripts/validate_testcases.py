#!/usr/bin/env python3
"""Deterministic verifier for the test-case pipeline (stdlib only).

Usage:
  validate_testcases.py --input 00-input.md --reqs 01-requirements.md --design 02-test-design.md \
      --tc 03-testcases.md [--conds COND-001,..] [--strict] [--export testcases.csv] [--rtm rtm.csv]

Exit code: 0 = no errors, 1 = errors (or warnings with --strict), 2 = bad input.
Checks the contract in templates/testcase-format.md.
"""
import argparse
import csv
import difflib
import re
import sys
from pathlib import Path

TYPES = {"Positive", "Negative", "Boundary", "UI", "Usability", "Security", "Network", "Perf"}
# coverage group -> Types that satisfy it (user-facing names used in "## Not Tested")
GROUPS = {"Happy": {"Positive"}, "Negative": {"Negative"}, "Boundary": {"Boundary"},
          "UI": {"UI", "Usability"}, "Security": {"Security"}, "Network": {"Network", "Perf"}}
CHECKLIST = Path(__file__).resolve().parent.parent / "templates" / "baseline-checklist.md"
PRIORITIES = {"P1", "P2", "P3"}
TECHNIQUES = {"EP", "BVA", "DecisionTable", "StateTransition", "ErrorGuessing",
              "UseCase", "Security", "Usability", "Perf"}
RISKS = {"High", "Medium", "Low"}
SUITES = {"Smoke", "Functional", "Regression"}
AUTOMATION = {"Auto", "Manual", "Later"}
LEVELS = {"Unit", "API", "UI"}
FIELDS = ["REQ", "Cond", "Type", "Priority", "Technique", "Suite",
          "Automation", "Level", "Automation note", "Preconditions", "Test data", "Steps", "Expected"]
VAGUE = [
    "works correctly", "work correctly", "as expected", "works properly",
    "works fine", "is correct", "displayed correctly", "behaves normally",
    "successfully" , "hoạt động bình thường", "hoạt động đúng", "đúng như mong đợi",
    "như mong đợi", "hiển thị đúng", "xử lý đúng", "không có lỗi",
]
MAX_TC_PER_COND = 3
MAX_STEPS = 10


def quoted(s):
    return re.findall(r'["“]([^"”\n]+)["”]', s)


def flat(s):
    return " ".join(s.lower().split())


def safe_cell(v):
    """Stop spreadsheet apps from running test data such as =HYPERLINK(...) as a formula."""
    return "'" + v if v.startswith(("=", "+", "-", "@")) else v


def write_csv(path, header, rows):
    with open(path, "w", newline="", encoding="utf-8-sig") as fh:  # BOM: Excel-friendly
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows([[safe_cell(c) for c in row] for row in rows])


def baseline_ids():
    try:
        return set(re.findall(r"^\|\s*(BL-[A-Z-]+)\s*\|", CHECKLIST.read_text(encoding="utf-8"), re.M))
    except OSError:
        return set()


def check_source(spec, req_text, reqs, E, W):
    """Trace REQs back to the original spec: quotes exist, listed rules are all cited."""
    spec_flat = flat(spec)
    cited = []
    known_bl = baseline_ids()
    for rid, r in reqs.items():
        if r["baseline"]:
            if r["baseline"] not in known_bl:
                E(f"{rid}: unknown baseline item {r['baseline']} (see templates/baseline-checklist.md)")
            continue
        if not r["quotes"]:
            E(f"{rid}: Source has no quoted text from the spec")
        for q in r["quotes"]:
            if flat(q) not in spec_flat:
                E(f"{rid}: Source quote not found in spec: '{q}'")
            else:
                cited.append(flat(q))
    for line in spec.splitlines():
        m = re.match(r"^\s*(?:\d+[.)]|[-*])\s+(.+)$", line)
        if m:
            rule = flat(m.group(1))
            if not any(q in rule for q in cited):
                W(f"spec rule not cited by any REQ: '{m.group(1).strip()}'")


def blocks(text, header_re):
    """Split text into (match, body) for each '### ' header matching header_re."""
    ms = list(re.finditer(header_re, text, re.M))
    out = []
    for i, m in enumerate(ms):
        end = ms[i + 1].start() if i + 1 < len(ms) else len(text)
        # stop at next level-2 heading so trailing sections don't leak in
        body = text[m.end():end]
        body = re.split(r"^## ", body, maxsplit=1, flags=re.M)[0]
        out.append((m, body))
    return out


def parse_reqs(text):
    reqs = {}
    for m, body in blocks(text, r"^###\s+(REQ-\d+)\b.*$"):
        scope = re.search(r"^-\s*Scope:\s*(\w+)", body, re.M)
        stmt = re.search(r"^-\s*Statement:\s*(.+)$", body, re.M)
        risk = re.search(r"^-\s*Risk:\s*(\w+)", body, re.M)
        source = re.search(r"^-\s*Source:\s*(.+)$", body, re.M)
        reqs[m.group(1)] = {
            "risk": risk.group(1) if risk else "",
            "quotes": quoted(source.group(1)) if source else [],
            "baseline": (re.match(r"\s*Baseline\s+(BL-[A-Z-]+)", source.group(1)) or [None, None])[1]
                        if source else None,
            "in_scope": not (scope and scope.group(1).lower() == "out"),
            "statement": stmt.group(1).strip() if stmt else "",
        }
    return reqs


def not_tested(text):
    parts = re.split(r"^##\s+Not Tested\s*$", text, maxsplit=1, flags=re.M)
    return re.split(r"^## ", parts[1], maxsplit=1, flags=re.M)[0] if len(parts) > 1 else ""


def parse_design(text):
    conds = {}
    for m, body in blocks(text, r"^###\s+(COND-\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*(.*)$"):
        conds[m.group(1)] = {
            "reqs": [r.strip() for r in m.group(2).split(",") if r.strip()],
            "technique": m.group(3).strip(),
            "title": m.group(4).strip(),
        }
    return conds


def parse_tcs(text):
    tcs = []
    for m, body in blocks(text, r"^###\s+(TC-\d+)\s*\|\s*(.*)$"):
        tc = {"id": m.group(1), "title": m.group(2).strip(), "f": {}}
        cur = None
        for line in body.splitlines():
            h = re.match(r"^-\s*(" + "|".join(re.escape(f) for f in FIELDS) + r"):\s*(.*)$", line)
            if h:
                cur = h.group(1)
                tc["f"][cur] = h.group(2).strip()
            elif cur and line.strip():
                tc["f"][cur] += "\n" + line.strip()
        tcs.append(tc)
    return tcs


def numbered(s):
    """'1. a\n2. b' -> {1:'a', 2:'b'}"""
    out = {}
    for line in s.splitlines():
        m = re.match(r"^\s*(\d+)[.)]\s*(.+)$", line)
        if m:
            out[int(m.group(1))] = m.group(2).strip()
    return out


def norm(s):
    return re.sub(r"\W+", " ", s.lower()).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reqs", required=True)
    ap.add_argument("--design", required=True)
    ap.add_argument("--tc", required=True)
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--export")
    ap.add_argument("--rtm")
    ap.add_argument("--input")
    ap.add_argument("--conds", help="check only this slice (parallel writers)")
    a = ap.parse_args()

    try:
        req_text = Path(a.reqs).read_text(encoding="utf-8")
        reqs = parse_reqs(req_text)
        spec = Path(a.input).read_text(encoding="utf-8") if a.input else None
        design_text = Path(a.design).read_text(encoding="utf-8")
        conds = parse_design(design_text)
        tcs = parse_tcs(Path(a.tc).read_text(encoding="utf-8"))
    except OSError as e:
        print(f"ERROR input: {e}")
        return 2
    errors, warns = [], []
    E = lambda m: errors.append(m)
    W = lambda m: warns.append(m)

    if not reqs: E("no REQ-xxx blocks found in requirements file")
    if not conds: E("no COND-xxx blocks found in design file")
    if not tcs: E("no TC-xxx blocks found in test case file")

    if spec is None:
        W("no --input: REQs were not traced back to the spec")
    else:
        check_source(spec, req_text, reqs, E, W)
    for line in req_text.splitlines():
        if re.match(r"^-\s*Q-\d+\s*\[BLOCKING\]", line) and not re.search(r"Answer:[ \t]*(?!<)\S", line):
            E(f"unanswered blocking question: {line[2:].strip()}")
    for rid, r in reqs.items():
        if r["in_scope"] and r["risk"] not in RISKS:
            E(f"{rid}: Risk must be one of {sorted(RISKS)}")

    selected = {c.strip() for c in a.conds.split(",")} if a.conds else set(conds)
    for c in sorted(selected - set(conds)):
        E(f"--conds: unknown condition {c}")
    if a.conds and (a.export or a.rtm):
        E("--conds checks a slice only; export needs the full set")

    # design -> requirements
    for cid, c in conds.items():
        for r in c["reqs"]:
            if r not in reqs: E(f"{cid}: unknown requirement {r}")
        if c["technique"] not in TECHNIQUES:
            E(f"{cid}: technique '{c['technique']}' not in {sorted(TECHNIQUES)}")
    covered_reqs = {r for c in conds.values() for r in c["reqs"]}
    for rid, r in reqs.items():
        if r["in_scope"] and rid not in covered_reqs:
            E(f"{rid}: in-scope requirement has no COND in design")
        if not r["statement"]:
            W(f"{rid}: missing Statement")

    # test cases
    seen_ids, per_cond, sigs = set(), {}, {}
    for tc in tcs:
        t, f = tc["id"], tc["f"]
        if t in seen_ids: E(f"{t}: duplicate id")
        seen_ids.add(t)
        for k in FIELDS:
            if k == "Automation note" and f.get("Automation") == "Auto":
                continue  # only Manual / Later must explain why
            if not f.get(k, "").strip(): E(f"{t}: missing/empty field '{k}'")
        others = sorted(set(re.findall(r"\bTC-\d+\b", " ".join(
            f.get(k, "") for k in ("Preconditions", "Test data", "Steps", "Expected")))) - {t})
        if others: W(f"{t}: refers to {others} - test cases must be independent")
        data = f.get("Test data", "").strip()
        if data and data.upper() != "N/A" and "=" not in data:
            W(f"{t}: Test data should be 'key=value; ...' (or N/A) for automation")
        trs = [x.strip() for x in f.get("REQ", "").split(",") if x.strip()]
        for r in trs:
            if r not in reqs: E(f"{t}: unknown requirement {r}")
        cond = f.get("Cond", "").strip()
        if cond and cond not in conds: E(f"{t}: unknown condition {cond}")
        elif cond:
            per_cond.setdefault(cond, []).append(t)
            if trs and not set(trs) & set(conds[cond]["reqs"]):
                E(f"{t}: REQ {trs} not linked to {cond} (design says {conds[cond]['reqs']})")
        if f.get("Type") and f["Type"] not in TYPES: E(f"{t}: Type '{f['Type']}' invalid")
        if f.get("Priority") and f["Priority"] not in PRIORITIES: E(f"{t}: Priority '{f['Priority']}' invalid")
        if f.get("Technique") and f["Technique"] not in TECHNIQUES: E(f"{t}: Technique '{f['Technique']}' invalid")

        for key, allowed in (("Suite", SUITES), ("Automation", AUTOMATION), ("Level", LEVELS)):
            if f.get(key) and f[key] not in allowed:
                E(f"{t}: {key} '{f[key]}' invalid")
        everything = " ".join(f.values())
        tbd = sorted(set(re.findall(r"\[TBD[^\]]*\]", everything)))
        if tbd:
            W(f"{t}: open item(s) {tbd}")
            if f.get("Automation") == "Auto":
                E(f"{t}: cannot be Automation: Auto while {tbd} is open")
        if spec is not None:
            answers = " ".join(re.findall(r"(?:Answer|Assumption):(.*)$", req_text, re.M))
            known = flat(spec + " " + answers)
            for text in quoted(f.get("Expected", "")):
                if flat(text) not in known:
                    W(f"{t}: quoted text '{text}' is not in the spec or answers - invented?")

        steps, exp = numbered(f.get("Steps", "")), numbered(f.get("Expected", ""))
        if not steps: E(f"{t}: Steps must be a numbered list")
        else:
            if sorted(steps) != list(range(1, len(steps) + 1)): E(f"{t}: step numbers not 1..n")
            if len(steps) > MAX_STEPS: W(f"{t}: {len(steps)} steps (> {MAX_STEPS}) - split the TC?")
        if not exp: E(f"{t}: Expected must be a numbered list")
        elif steps:
            bad = set(exp) - set(steps)
            if bad: E(f"{t}: Expected refers to missing step(s) {sorted(bad)}")
            if max(steps) not in exp: E(f"{t}: last step {max(steps)} has no Expected")
        for n, txt in exp.items():
            low = txt.lower()
            hit = next((v for v in VAGUE if v in low), None)
            if hit: W(f"{t}: Expected #{n} is vague ('{hit}') - state the observable result")
            elif len(txt) < 12: W(f"{t}: Expected #{n} too short to be observable: '{txt}'")

        sig = norm(f.get("Steps", "")) + "|" + norm(f.get("Expected", ""))
        if sig in sigs: E(f"{t}: identical steps+expected as {sigs[sig]} (duplicate)")
        else: sigs[sig] = t

    # near-duplicate titles
    for i in range(len(tcs)):
        for j in range(i + 1, len(tcs)):
            ratio = difflib.SequenceMatcher(None, norm(tcs[i]["title"]), norm(tcs[j]["title"])).ratio()
            if ratio >= 0.9:
                W(f"{tcs[i]['id']} ~ {tcs[j]['id']}: near-identical titles ({ratio:.0%})")

    # design coverage / over-testing
    for cid, c in conds.items():
        if cid not in selected:
            continue
        n = len(per_cond.get(cid, []))
        if n == 0: E(f"{cid}: no test case covers this condition")
        elif n > (limit := MAX_TC_PER_COND + (c["technique"] == "BVA")):
            W(f"{cid}: {n} TCs (> {limit}) - possible over-testing")

    if not a.conds:
        for rid, r in reqs.items():
            types = {tc["f"].get("Type") for tc in tcs
                     if rid in [x.strip() for x in tc["f"].get("REQ", "").split(",")]}
            if r["in_scope"] and r["risk"] == "High" and not types & {"Negative", "Boundary", "Security", "Network"}:
                W(f"{rid}: High risk but no Negative/Boundary/Security/Network TC")

    if not a.conds and tcs:
        skipped = flat(not_tested(design_text))
        for g, types in GROUPS.items():
            if not any(tc["f"].get("Type") in types for tc in tcs) and g.lower() not in skipped:
                W(f"coverage group '{g}' has no TC and no reason under '## Not Tested'")

    print(f"REQs={len(reqs)} (in scope {sum(r['in_scope'] for r in reqs.values())})  "
          f"CONDs={len(conds)}  TCs={len(tcs)}")
    print("\nCoverage  REQ -> COND -> TC")
    for rid, r in reqs.items():
        cs = [c for c, v in conds.items() if rid in v["reqs"]]
        ts = [t for c in cs for t in per_cond.get(c, [])]
        flag = "" if r["in_scope"] else "  (out of scope)"
        print(f"  {rid}: {len(cs)} cond, {len(ts)} TC {ts}{flag}")
    for m in errors: print("ERROR  ", m)
    for m in warns: print("WARN   ", m)
    verdict = "FAIL" if errors or (a.strict and warns) else "PASS"
    by_type = {}
    for tc in tcs:
        by_type[tc["f"].get("Type", "?")] = by_type.get(tc["f"].get("Type", "?"), 0) + 1
    print("Types   ", "  ".join(f"{k}={v}" for k, v in sorted(by_type.items())))
    print(f"\nVERDICT: {verdict}  ({len(errors)} errors, {len(warns)} warnings)")

    if a.export and verdict == "PASS":
        write_csv(a.export, ["TC ID", "Title"] + ["Condition" if k == "Cond" else k for k in FIELDS],
                  [[tc["id"], tc["title"]] + [tc["f"].get(k, "") for k in FIELDS] for tc in tcs])
        print(f"Exported {len(tcs)} test cases -> {a.export}")
    if a.rtm and verdict == "PASS":
        rows = []
        for rid, r in reqs.items():
            cs = [c for c, v in conds.items() if rid in v["reqs"]]
            ts = [t for c in cs for t in per_cond.get(c, [])]
            rows.append([rid, r["risk"], "in" if r["in_scope"] else "out", r["statement"],
                         " ".join(cs), " ".join(ts)])
        write_csv(a.rtm, ["REQ", "Risk", "Scope", "Statement", "Conditions", "Test cases"], rows)
        print(f"Exported traceability matrix -> {a.rtm}")
    return 0 if verdict == "PASS" else 1


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):  # Windows consoles default to cp1252: keep Vietnamese / arrows printable
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
