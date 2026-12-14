#!/usr/bin/env python3
"""Check that generated Playwright specs match the approved test cases (stdlib only).

Usage:
  check_playwright_trace.py --tc runs/<slug>/03-testcases.md --specs <folder with *.spec.ts>

Exit code: 0 = no errors, 1 = errors, 2 = bad input.
Rules (see .claude/agents/playwright-writer.md):
- every Auto TC with Level UI/API has exactly one active test('TC-xxx ...')
- Later TCs may only appear as test.fixme; Manual / Unit TCs must not be automated
- no unknown or duplicated TC ids; no test.only, waitForTimeout or expect(true)
"""
import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate_testcases import parse_tcs  # noqa: E402  (same parser as the validator)

TEST_RE = re.compile(r"\btest(?:\.(fixme|skip|only))?\(\s*['\"`](TC-\d+)\b")
ANY_TEST_RE = re.compile(r"\btest(?:\.(?:fixme|skip|only))?\(\s*['\"`]([^'\"`]*)")
FORBIDDEN = [
    (re.compile(r"\btest\.only\("), "test.only left in the code"),
    (re.compile(r"\bwaitForTimeout\("), "waitForTimeout (fixed sleep) - wait on a condition instead"),
    (re.compile(r"expect\(\s*true\s*\)"), "expect(true) asserts nothing"),
    (re.compile(r"\btest\.describe\.serial\("), "describe.serial makes tests depend on each other"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tc", required=True)
    ap.add_argument("--specs", required=True)
    a = ap.parse_args()
    try:
        tcs = {tc["id"]: tc["f"] for tc in parse_tcs(Path(a.tc).read_text(encoding="utf-8"))}
    except OSError as e:
        print(f"ERROR input: {e}")
        return 2
    spec_dir = Path(a.specs)
    files = sorted(spec_dir.rglob("*.spec.ts")) if spec_dir.is_dir() else []
    if not files:
        print(f"ERROR input: no *.spec.ts under {spec_dir}")
        return 2

    errors, warns = [], []
    found = {}  # TC id -> list of (file, kind)
    for f in files:
        text = f.read_text(encoding="utf-8")
        rel = f.relative_to(spec_dir).as_posix()
        for n, line in enumerate(text.splitlines(), 1):
            for rx, msg in FORBIDDEN:
                if rx.search(line):
                    errors.append(f"{rel}:{n}: {msg}")
        for m in TEST_RE.finditer(text):
            found.setdefault(m.group(2), []).append((rel, m.group(1) or "test"))
        for m in ANY_TEST_RE.finditer(text):
            if not re.match(r"TC-\d+\b", m.group(1)):
                warns.append(f"{rel}: test '{m.group(1)[:50]}' has no TC id - not traceable")

    for tid, hits in sorted(found.items()):
        if tid not in tcs:
            errors.append(f"{tid}: in specs but not in {Path(a.tc).name}")
            continue
        if len(hits) > 1:
            errors.append(f"{tid}: appears {len(hits)} times {[h[0] for h in hits]}")
        auto, level = tcs[tid].get("Automation"), tcs[tid].get("Level")
        kinds = {k for _, k in hits}
        if auto == "Manual" or level == "Unit":
            warns.append(f"{tid}: is {auto}/{level} but was automated in Playwright")
        elif auto == "Later" and kinds - {"fixme"}:
            errors.append(f"{tid}: Automation: Later must be test.fixme until its [TBD] is answered")
        elif auto == "Auto" and kinds & {"fixme", "skip"}:
            warns.append(f"{tid}: Auto TC is {sorted(kinds)} - say why in a comment")

    for tid, f in tcs.items():
        if f.get("Automation") == "Auto" and f.get("Level") in ("UI", "API") and tid not in found:
            errors.append(f"{tid}: Auto {f.get('Level')} TC has no Playwright test")
        if f.get("Automation") == "Later" and tid not in found:
            warns.append(f"{tid}: Later TC has no test.fixme stub")

    auto = [t for t, f in tcs.items() if f.get("Automation") == "Auto" and f.get("Level") in ("UI", "API")]
    print(f"Spec files={len(files)}  tests with TC id={len(found)}  Auto UI/API TCs={len(auto)}  "
          f"covered={len([t for t in auto if t in found])}")
    for m in errors: print("ERROR  ", m)
    for m in warns: print("WARN   ", m)
    verdict = "FAIL" if errors else "PASS"
    print(f"\nVERDICT: {verdict}  ({len(errors)} errors, {len(warns)} warnings)")
    return 0 if verdict == "PASS" else 1


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
