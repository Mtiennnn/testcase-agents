# Baseline checklist (implicit requirements)

Specs rarely state these, but every release is expected to meet them. The analyst turns each
**applicable** row into a REQ with `Source: Baseline BL-xxx` (no spec quote needed); the human
approves them at Gate 1. A row that does not apply goes to `## Not Tested` with a one-line reason.

Rules
- The generic expected below is allowed without a spec quote. Exact UI text is still `[TBD-Qnnn]`.
- Limits, timeouts and perf targets are NEVER invented: if the spec has none, raise a question.

| ID | Group | Applies when | Generic expected (observable) |
|---|---|---|---|
| BL-NEG-REQUIRED | Negative | form has required fields | Empty / whitespace-only value is rejected; field-level error; nothing saved |
| BL-NEG-FORMAT | Negative | typed input (email, phone, number, date) | Wrong format is rejected; nothing saved; other input kept |
| BL-BVA-LENGTH | Boundary | free-text field | Stated max is enforced; no stated max -> question (do not guess) |
| BL-UI-FEEDBACK | UI | interactive form | Submit shows loading and is disabled while pending; error is shown next to the field |
| BL-UI-MASK | UI | password / secret field | Value is masked; not pre-filled after a failed submit |
| BL-UI-LAYOUT | UI | screen | Usable at 375 px and 1366 px width: no overlap, no horizontal scroll (Manual) |
| BL-SEC-XSS | Security | input that is shown back to any user | `<script>alert(1)</script>` is stored/shown as literal text; no script runs |
| BL-SEC-SQLI | Security | input used in a lookup/query | `' OR '1'='1` is treated as data: no bypass, no DB error or stack trace in the response |
| BL-SEC-AUTHN | Security | page/API behind login | No/expired session -> 401 or redirect to login; no data returned |
| BL-SEC-AUTHZ | Security | roles or user-owned data | Other role / other user's ID -> 403 or 404; no data returned or changed |
| BL-SEC-LEAK | Security | secrets / PII handled | Secret not in URL, response body, client logs or error text |
| BL-NET-OFFLINE | Network | client calls a server | Connection lost on submit: error shown, input kept, no partial save |
| BL-NET-TIMEOUT | Network | client calls a server | Server slower than the client timeout: error shown, retry possible, no duplicate |
| BL-NET-DOUBLE | Network | create / pay / submit action | Double-click or resend: exactly one request is processed, one record / charge |
| BL-PERF-TARGET | Perf | spec states a response/load target | Target from the spec is met; no target -> question |
