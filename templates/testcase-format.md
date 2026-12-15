# Format contract (single source of truth)

All agents and `scripts/validate_testcases.ts` follow this. Keys stay in English
(parseable); the *content* is written in `OUTPUT_LANGUAGE` (see `CLAUDE.md` § Output language).
Source quotes and UI text in "double quotes" are never translated.
Implicit requirements (security, network, UI...) come from `templates/baseline-checklist.md`.

## 01-requirements.md

```
### REQ-001 — Short title
- Source: §section "exact quote copied from 00-input.md"   <!-- or: Baseline BL-SEC-XSS -->
- Risk: High          <!-- High | Medium | Low = likelihood x impact -->
- Statement: ONE atomic, testable sentence (one "shall" only)
- Scope: in            <!-- or: out (excluded from coverage) -->
- Notes: optional, one line
```

`Source` is either a quote from the spec (machine-checked) or `Baseline <ID>` from the checklist.
UI texts from the Figma snapshot are quoted as `§Design/<frame> "<text>"` (they live in `00-input.md`).

Open questions go in `## Open Questions`:

```
- Q-001 [BLOCKING] <question>  → Answer: <filled by human>
- Q-002 [NON-BLOCKING] <question>  → Assumption: <what we assume>
```

A `[BLOCKING]` line with an empty `Answer:` fails validation. If the human accepts the
risk instead of answering, write `→ Answer: accepted risk - <who>, <what is not tested>`.

## 02-test-design.md  (WHAT to test — no steps yet)

```
### COND-001 | REQ-001 | BVA | Password length boundary 8/64
- Check: one line, the condition under test
- Rationale: one line, why (risk)
- Planned-TCs: 4        <!-- 1..3; BVA may use 4 (min-1, min, max, max+1) -->
```

`COND-nnn | REQ-id[, REQ-id] | Technique | Title`.
Technique ∈ EP, BVA, DecisionTable, StateTransition, ErrorGuessing, UseCase, Security, Usability, Perf.

End the file with:
- `## Not Tested` — one line per item: what, why, who accepts the risk. A coverage group
  (Happy, Negative, Boundary, UI, Security, Network) with no TC MUST be named here with its reason.
- `## Coverage` — REQ -> COND list and `Total planned TCs: N`.

## 03-testcases.md  (HOW to test)

```
### TC-001 | Login fails with wrong password
- REQ: REQ-001
- Cond: COND-001
- Type: Negative            <!-- Positive | Negative | Boundary | UI | Security | Network | Perf -->
- Priority: P1              <!-- P1 critical | P2 major | P3 minor -->
- Technique: EP
- Suite: Regression          <!-- Smoke | Functional | Regression -->
- Automation: Auto           <!-- Auto | Manual | Later -->
- Level: API                 <!-- Unit | API | UI -->
- Automation note: required only for Manual / Later: why
- Preconditions: User "alice" exists and is active
- Test data: username=alice; password=WrongPass1
- Steps:
  1. Open the login page
  2. Enter the test data and click "Login"
- Expected:
  2. Login is rejected:
  - Error "Invalid username or password" is shown
  - User stays on the login page
  - No session cookie is set
```

Type ↔ coverage group: Positive = Happy path · Negative · Boundary · UI (also legacy `Usability`)
· Security (XSS, SQLi, authN/authZ, leaks) · Network (offline, timeout, double submit) · Perf.

Rules
- Every TC traces to ≥1 REQ and exactly 1 COND.
- `Expected` items are numbered by the step they verify; the LAST step MUST have one.
  Intermediate steps need an Expected only when there is something worth checking.
- An Expected item with ONE check stays on one line. With 2+ checks, end the numbered line with a short
  lead-in and a colon, then put each check on its own `- ` line under it (never join checks with `;`).
  One observable fact per bullet, so a tester ticks them one by one and automation gets one assert each.
- Expected = observable fact (UI text, status code, DB value, state). Never "works correctly".
- One TC = one verification goal. No bundling of unrelated checks. Steps ≤ 6 where possible.
- Independent: own Preconditions, own unique data (no user shared with a stateful TC),
  never refers to another TC ("same as TC-002" is forbidden). Runs in any order.
- `Test data` is `key=value; key=value` (or `N/A`) so it can become a data table in automation.
- Text in "double quotes" inside Expected must exist in the spec or in a human answer.
  Unknown text = `[TBD-Qnnn]`, pointing to an open question.
- A High-risk REQ needs at least one Negative, Boundary or Security TC.
- No TC without a COND. No COND without a TC. No in-scope REQ without a COND.
