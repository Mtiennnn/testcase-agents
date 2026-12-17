# Format contract (single source of truth)

All agents and `scripts/validate_testcases.ts` follow this. Keys and headings stay in English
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
- Notes: optional, one line   <!-- e.g. "covers BL-SEC-XSS" when a spec REQ already satisfies a baseline row -->
```

`Source` is either a quote from the spec (machine-checked) or `Baseline <ID>` from the checklist.

### Design text: Fixed UI text vs. Sample data
A Figma snapshot (`00-input.md` § Design) mixes two kinds of text; never treat one as the other:
- **Fixed UI text** (label, button, tab, column header, placeholder, title): quotable as a REQ
  `Source: §Design/<frame> "<text>"`.
- **Sample data** (a person/channel/project name, email, number, date, ID, or the content of a table/card
  row): never becomes part of a Statement or an expected value. Every such string goes, once, into
  `## Design Sample Data` so `02`/`03` know never to reuse it literally:
  ```
  ## Design Sample Data
  - "Nguyễn Văn A"          <!-- §Design/Danh sách kênh -->
  - "kenh-demo-01"
  ```
- **Unsure** (a dropdown option, a status name — could be either): raise a `[BLOCKING]` Open Question
  instead of guessing which it is.

Open questions go in `## Open Questions`:

```
- Q-001 [BLOCKING] <question>  → Answer: <filled by human>
- Q-002 [NON-BLOCKING] <question>  → Assumption: <what we assume, never an invented value>
```

A `[BLOCKING]` line with an empty `Answer:` fails validation. If the human accepts the
risk instead of answering, write `→ Answer: accepted risk - <who>, <what is not tested>`.
A question whose answer changes an Expected result is always `[BLOCKING]`, never `[NON-BLOCKING]`.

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

## 03-testcases.md  (HOW to test — two GFM tables, joined by ID)

Two markdown tables. Every `TC-nnn` appears **exactly once** in each table. A line break inside a cell is
written `<br>` (a real newline would break the table). Keys/headings in English; cell content in
`OUTPUT_LANGUAGE`.

### `## Test Cases` — exactly these 8 columns, for the tester (and the Sheet/Excel export)

```
## Test Cases

| ID | Test Case Description | Test Case Procedure | Test Data | Expected Output | Test date | Result | Note |
|---|---|---|---|---|---|---|---|
| TC-001 | Xác minh rằng khi nhập sai mật khẩu thì đăng nhập thất bại | Precondition: Có 1 tài khoản đang active<br>1. Mở trang đăng nhập<br>2. Nhập username, password<br>3. Ấn "Đăng nhập" | username=<tên đăng nhập của tài khoản active ở trên><br>password=<mật khẩu sai bất kỳ, khác mật khẩu thật> | 3. Đăng nhập thất bại:<br>- Hiện lỗi "Sai tên đăng nhập hoặc mật khẩu"<br>- Vẫn ở trang đăng nhập | | | |
```

Rules
- `ID`: `TC-001`, `TC-002`... sequential, never reused (even across review rounds or after a deletion).
- `Test Case Description`: one sentence, ≤ 25 words, "Xác minh rằng khi <điều kiện> thì <kết quả>".
- `Test Case Procedure`: a `Precondition:` line, then as many numbered steps as the flow needs (`<br>`
  between them; ≤ 6 — split the TC if it needs more), one action per step. No data values here — those go
  in `Test Data`.
- `Test Data`: one `key=value` per line (`<br>`-separated). Write a **placeholder**
  `key=<description detailed enough to prepare the data>` (e.g. `keyword=<tên một kênh đang tồn tại>`,
  never the generic `<data hợp lệ>`) unless the value is pinned by the spec/a human answer (a stated limit,
  boundary or format) or the value itself is what the TC tests (an XSS payload, an empty string, a boundary
  number) — those stay concrete and verbatim. Never reuse a string listed in `01-requirements.md`'s
  `## Design Sample Data` as a literal value. A Negative TC changes exactly one field from the baseline.
- `Expected Output` items are numbered by the step they verify (`<br>` between them); the LAST step MUST
  have one; max 4 items. An item with ONE check stays on one line. With 2+ checks, end the numbered line
  with a short lead-in and a colon, then put each check on its own `- ` line under it (`<br>`-separated,
  never joined with `;`). Describe the **relationship** to placeholder data ("Chỉ hiện các kênh có tên chứa
  keyword"), not a concrete name/number that was never pinned.
- Expected = observable fact (UI text, status code, field value, state). Never "hoạt động đúng" / "hợp lý".
- `Test date`, `Result`, `Note` are left blank for the tester to fill in.
- One TC = one verification goal. No bundling of unrelated checks.
- Independent: own Precondition, own unique Test Data (no user shared with a stateful TC), never refers
  to another TC ("same as TC-002" is forbidden). Runs in any order.
- Text in "double quotes" inside Expected Output must exist in the spec or in a human answer (Fixed UI
  text, or a spec-pinned value) — never a Design Sample Data string. Missing text → `[TBD-Qnnn]` and
  `Automation: Later` in the Traceability row; never invent it and never block waiting for an answer.
- Same rule + same expected result across conditions → merge into one TC instead of two.

### `## Traceability` — for coverage, automation routing and RTM; not shown to the tester

```
## Traceability

| ID | REQ | Cond | Type | Priority | Technique | Suite | Automation | Level | Automation note |
|---|---|---|---|---|---|---|---|---|---|
| TC-001 | REQ-002 | COND-002 | Negative | P1 | EP | Regression | Auto | API | |
```

- `Type` ∈ Positive, Negative, Boundary, UI, Security, Network, Perf (legacy `Usability` = UI).
- `Priority` ∈ P1, P2, P3. `Technique` — same set as `02-test-design.md`. `Suite` ∈ Smoke, Functional,
  Regression. `Automation` ∈ Auto, Manual, Later. `Level` ∈ Unit, API, UI.
- `Automation note`: required only for Manual/Later (why); empty for Auto.
- No TC without a COND; no COND without a TC (every row here must name a real `REQ`/`Cond` from `01`/`02`).
- A High-risk REQ needs at least one Negative, Boundary or Security/Network TC.
