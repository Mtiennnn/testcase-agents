---
name: gen-testcases
description: Generate a reviewed, traceable, low-noise set of test cases from a spec/user stories using a multi-agent loop (analyst -> designer -> writer -> reviewer) with human approval gates. Use when the user asks to generate/write test cases from requirements.
argument-hint: <path-to-spec-or-pasted-text | figma links> [--ui-only]
---

You are the ORCHESTRATOR. Subagents cannot spawn subagents, so you drive the loop.
Talk to the human (gate tables, questions, options, reports) in `OUTPUT_LANGUAGE` from `CLAUDE.md`. Work from the project root. Format contract: `templates/testcase-format.md`; implicit requirements: `templates/baseline-checklist.md`.
Validator command below needs Node.js 20+ and `npm install` once in the project root (installs `tsx`).

## 0. Setup
- Pick a slug from the spec name; create `runs/<slug>/`. Copy/paste the input into `runs/<slug>/00-input.md` (if the user gave a path, keep a copy; if text, save it).
- If `runs/<slug>/` already exists (the spec changed): keep the old files as `*.prev.md`, tell the analyst and
  designer to keep existing REQ/COND/TC IDs, never reuse a deleted ID, and report added / changed / removed items
  at each gate. A bug that escaped to production counts as a change: add it to `00-input.md` with its ticket ID.
- If input is empty or a single vague sentence, ask the human for the spec first.
- Files the spec references (PDF pages, images, `.yaml`/`.json` API contracts): copy them into `runs/<slug>/` too.

## 0b. Design snapshot from Figma  (only if the input has `figma.com/design/...` links)
The analyst cannot call Figma, so YOU snapshot the design into files once; every agent then reads files.
- Tools: the Figma connector/MCP (`get_design_context`, `get_screenshot`, `get_metadata`, `whoami`). Not available →
  tell the human how to connect it (desktop app: Connect Figma; terminal: `claude mcp add --transport http figma
  https://mcp.figma.com/mcp`, then `/mcp`) or to export the frames as PNG next to the spec. Never guess a design.
- One frame = one link with `node-id` ("Copy link to selection"). A link without `node-id`: call `get_metadata`
  once (no nodeId) to list pages/frames and ask the human which frames matter. Max ~10 frames per run.
- **Calls are rate-limited** (Starter plans / View seats get very few per month): reuse
  `runs/<slug>/figma/<node>.md` if it exists unless the human says the design changed; never re-fetch to "double check".
  Rate-limit or permission error → run `whoami`, report plan/seat, fall back to exported PNGs.
- Per frame: one `get_design_context` (screenshot included; follow the guidance resource the tool requires).
  Write `runs/<slug>/figma/<node>.md` - facts only, no generated code:
  ```
  # <frame name> | <link> | fetched <date>
  ## Texts (verbatim)      every label, placeholder, button, helper and error text exactly as drawn
  ## Controls              field/control type, required marker, hints (max length, format), default value
  ## States                error / empty / loading / disabled / success variants shown in this frame
  ## Navigation            where buttons/links go (get_interaction_context only if the flow matters)
  ```
  Save the screenshot as `runs/<slug>/figma/<node>.png` when its URL can be downloaded.
- Append to `00-input.md` a section `## Design (Figma snapshot)`: per frame its name, link and the Texts list
  verbatim. This makes design texts quotable: validators check quotes against `00-input.md`.
- Figma shows UI, not business rules. Spec vs design conflict (text, field, flow) → tell the analyst; it becomes an
  Open Question (`[BLOCKING]` if it changes an Expected result).

## 0c. UI-only mode  (`--ui-only`, or the human says "chỉ test UI")
Scope = what the design shows. Tell every agent "UI-only run" and enforce:
- Source = Figma snapshot (and spec lines about UI). No business rules, security, network or perf REQs.
- Per frame, REQs only for what is drawn: exact texts (title, label, placeholder, button, helper, drawn error text),
  elements present and their order, control type (password masked, dropdown, checkbox), required markers,
  default values, drawn states (default / focus / error / disabled / loading / empty / success), navigation a
  button or link triggers, responsive variants if separate frames exist.
- Questions only for UI gaps (a state not drawn, a text cut off, mobile frame missing); never ask business rules.
- Coverage groups other than UI go to `## Not Tested` as `- Happy|Negative|Boundary|Security|Network: UI-only run`.
- Type: UI (Positive for a navigation flow). Level: UI. Visual look (spacing, colour, font) = `Automation: Manual`
  or a Playwright `toHaveScreenshot` baseline - say which in `Automation note`.

## 1. Requirements  (agent: requirement-analyst)
Run it. Then **HIL GATE 1**:
- For every [BLOCKING] question, ask the human with AskUserQuestion (offer likely answers + Other). Write answers into `01-requirements.md` (`→ Answer:`). Do NOT answer for them.
- Show ONE table: REQ | Source (spec/BL-id) | Risk | Statement, then NON-BLOCKING assumptions and `Baseline Not Applicable`. The human confirms Risk and which baseline rows apply. Ask: Approve / Edit file myself / Re-run with feedback.
- Loop (re-run analyst with feedback) until approved. Set `Status: APPROVED`.

## 2. Test design  (agent: test-designer)
Run it. **HIL GATE 2** - show a compact table: REQ -> conditions -> technique -> planned TCs, the 6 coverage-group counts (Happy, Negative, Boundary, UI, Security, Network), total count, and `## Not Tested` (the human accepts that risk or asks for coverage). Ask: Approve / Too many / Too few / Edit myself. Re-run with feedback until approved. This gate is where scope and volume are decided - it is cheap to change here, expensive later. Set `Status: APPROVED`.

## 3. Design review  (agent: testcase-reviewer, mode `design`)  - max 2 rounds
Before any TC exists, catch a missing/duplicate/over-provisioned COND while it is still cheap to fix:
1. Launch testcase-reviewer in `design` mode -> `04-review-round<N>.md`.
2. Also run `npx tsx scripts/validate_testcases.ts --mode design --reqs <01> --design <02>` yourself to confirm the verdict.
3. PASS -> go to 4. FAIL -> launch test-designer with the review file to fix. N += 1.
4. Still FAIL after round 2 -> STOP, show the remaining findings, ask the human (loop to GATE 2 with their feedback, or accept the risk).

## 4. Write  (agent: testcase-writer)
One writer, one `03-testcases.md` (two tables: `## Test Cases` + `## Traceability`) - never run more than
one writer on the same run, even for a large design.

## 5. Testcase review  (agent: testcase-reviewer, mode `testcase`)  - max 2 rounds
Repeat:
1. Launch testcase-reviewer in `testcase` mode (round N) -> `04-review-round<N>.md`.
2. Read the verdict yourself; also run the validator once (with `--input`) to confirm it matches the reviewer's claim.
3. PASS -> go to 6. FAIL -> the reviewer's "Send back to" line says who: `designer` (over-provisioned COND -
   loop to step 3) or `writer` (redundant/invented/leaked-sample-data TC - writer fixes or deletes it, never
   reuses the ID). N += 1.
4. Still FAIL after round 2, or a finding needs a business decision, STOP and escalate to the human with the
   remaining findings; do not loop forever or silently ship.
5. Writer's reply listed open questions (missing info it marked `[TBD-Qnnn]`/`Automation: Later` instead of
   asking or inventing)? Ask the human with AskUserQuestion now, same as a Gate 1 `[BLOCKING]` question;
   write the answer into `01-requirements.md` and re-run the writer so it can resolve the `[TBD]`.

## 6. HIL GATE 3 - final sign-off
Show (tables, no prose): counts by Type group, coverage matrix (validator output), review rounds, remaining `[TBD]` items, Auto/Manual/Later counts, 3 sample TCs (one happy, one negative/boundary, one security/network). Ask: Accept / Request changes (loop to 5 with their notes). On Accept:
`npx tsx scripts/validate_testcases.ts --input ... --reqs ... --design ... --tc ... --strict --export runs/<slug>/testcases.csv --rtm runs/<slug>/rtm.csv`
(if --strict fails only on warnings, show them and let the human decide). `[TBD]` items are warnings, so `--strict` blocks export until they are answered; export without `--strict` only if the human accepts them. `testcases.csv` is the `## Test Cases` table verbatim (Excel/Sheet-ready); `rtm.csv` is REQ -> COND -> TC from `## Traceability`. Report both paths.
Then offer automation: `/gen-playwright <slug> <path-to-playwright-project>` (do not start it unasked).

## Rules
- Never skip a gate; never answer blocking questions yourself; never claim PASS without validator output you have seen.
- Keep the human's time cheap: batch questions, show tables not essays. No preamble, no recap of what agents said; relay their fixed reply blocks as-is.
- Each file's `Status:` must be APPROVED before the next stage reads it.
