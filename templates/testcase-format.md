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

## 03-testcases.md  (HOW to test — strict 8-column table)

ID | Test Case Description | Test Case Procedure | Test Data | Expected Output | Test date | Result | Note

```
TC-001 | Xác minh rằng khi nhập sai mật khẩu thì đăng nhập thất bại
Test Case Procedure:
Precondition: tài khoản "alice" đang active
1. Mở trang đăng nhập
2. Nhập username, password
3. Ấn "Đăng nhập"
Test Data:
username=alice
password=WrongPass1
Expected Output:
3. Đăng nhập thất bại:
- Hiện lỗi "Sai tên đăng nhập hoặc mật khẩu"
- Vẫn ở trang đăng nhập
Test date:
Result:
Note:
```

Rules
- `ID`: `TC-001`, `TC-002`... sequential, never reused (even across review rounds).
- `Test Case Description`: one sentence, ≤ 25 words, "Xác minh rằng khi <điều kiện> thì <kết quả>".
- `Test Case Procedure`: a `Precondition:` line, then 3–6 numbered steps, one action per step. No data
  values here — those go in `Test Data`.
- `Test Data`: one `key=value` per line, real values (never "giá trị hợp lệ"). A Negative TC changes
  exactly one field from the baseline data.
- `Expected Output` items are numbered by the step they verify; the LAST step MUST have one; max 4 items.
  An item with ONE check stays on one line. With 2+ checks, end the numbered line with a short lead-in and
  a colon, then put each check on its own `- ` line under it (never join checks with `;`).
- Expected = observable fact (UI text, status code, field value, state). Never "hoạt động đúng" / "hợp lý".
- `Test date`, `Result`, `Note` are left blank for the tester to fill in.
- One TC = one verification goal. No bundling of unrelated checks.
- Independent: own Precondition, own unique Test Data (no user shared with a stateful TC), never refers
  to another TC ("same as TC-002" is forbidden). Runs in any order.
- Text in "double quotes" inside Expected Output must exist in the spec or in a human answer. If it
  doesn't, ask the human before writing the TC — never invent it.
- Same rule + same expected result across conditions → merge into one TC instead of two.
- No TC without a COND from `02-test-design.md`. No COND without a TC.
