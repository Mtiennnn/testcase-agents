# Test-case generation team

Run `/gen-testcases <spec file or pasted text>`. Pipeline: requirement-analyst -> test-designer -> testcase-writer -> testcase-reviewer (loop <= 3) with human gates after requirements, design and final.

- Format contract: `templates/testcase-format.md`. Implicit requirements: `templates/baseline-checklist.md`. Verifier: `scripts/validate_testcases.py`.
- Coverage groups: Happy, Negative, Boundary, UI, Security, Network - each has TCs or a reason under `## Not Tested`.
- Every TC is independent (own setup and data) and maps 1:1 to an automated script.
- Automation: `/gen-playwright <slug> <playwright-project>` -> playwright-writer turns Auto UI/API TCs into TypeScript specs (1 TC = 1 test, title starts with the TC id); verifier `scripts/check_playwright_trace.py`.
- Depth follows risk; every TC is classified Auto / Manual / Later.
- Outputs go in `runs/<slug>/`. Never invent requirements, values or messages - ask the human.
- Fewer, sharper test cases beat many overlapping ones. Agent replies use their fixed short format.
