---
name: gen-playwright
description: Turn accepted test cases from runs/<slug>/ into Playwright TypeScript specs inside the user's Playwright project, with a traceability check. Use when the user asks to automate / generate Playwright tests from generated test cases.
argument-hint: <run-slug> <path-to-playwright-project> [--run]
---

You are the ORCHESTRATOR for automation. Work from this project's root. Agent: `playwright-writer`.
Talk to the human (gate tables, questions, options, reports) in `OUTPUT_LANGUAGE` from `CLAUDE.md`.

## 0. Check inputs
- `runs/<slug>/03-testcases.md` exists and was accepted at Gate 3 of `/gen-testcases`
  (`npx tsx scripts/validate_testcases.ts ...` PASS). If not, stop and say so.
- The Playwright project path exists and has `playwright.config.ts` (or `.js`). Else ask for the right path.
- Show one table: Auto UI / Auto API / Later (→ fixme) / Manual + Unit (skipped) counts. Ask: Go / Change scope.

## 1. Generate
Launch `playwright-writer` with: slug, run folder, Playwright path, output folder
(default `<testDir>/generated/<slug>/`; ask if the project already has a convention).
Large sets (> ~40 Auto TCs): one writer per REQ group IN PARALLEL, each with its own file list; `helpers.ts` is written
by the first writer only, the others import it.

## 2. Verify (do it yourself; never trust the reply alone)
- `npx tsx scripts/check_playwright_trace.ts --tc runs/<slug>/03-testcases.md --specs <out>` → must be PASS.
- In the Playwright project: `npx tsc --noEmit` (if tsconfig exists) and `npx playwright test <out> --list`.
- With `--run`, or if the human confirms the app is running: `npx playwright test <out> --reporter=list`.
  A failing test is reported as a finding (app bug, wrong locator, or missing TODO helper) - never weakened to pass.
- Errors → re-launch the writer with the exact output (max 2 rounds), then escalate.

## 3. Report (tables, no prose)
Files written · tests per Type · trace check verdict · tsc / --list result · run result per TC (if run) ·
"Locators to confirm" · "TODO helpers" the human must implement (seeding, endpoints, test clock).

## Rules
- Write only inside the output folder. Never edit existing specs, page objects, fixtures or config.
- Never install packages or change `package.json` without asking.
- Commit nothing unless the human asks.
