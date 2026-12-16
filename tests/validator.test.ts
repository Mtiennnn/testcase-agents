// Run: npm test
import assert from "node:assert/strict";
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, afterEach, describe, test } from "node:test";
import { SAMPLE, editFile, read, readCsv, runScript, tempDir, write } from "./helpers.ts";

const FILES = ["00-input.md", "01-requirements.md", "02-test-design.md", "03-testcases.md"];

describe("validate_testcases", () => {
  let dir = "";
  let cleanup = () => {};
  beforeEach(() => {
    ({ dir, cleanup } = tempDir());
    for (const f of FILES) copyFileSync(join(SAMPLE, f), join(dir, f));
  });
  afterEach(() => cleanup());

  const runIt = (...extra: string[]) => {
    const flags = ["--input", "--reqs", "--design", "--tc"];
    const args = flags.flatMap((flag, i) => [flag, join(dir, FILES[i])]);
    return runScript("validate_testcases.ts", [...args, ...extra]);
  };
  const edit = (name: string, old: string, next: string) => editFile(join(dir, name), old, next);
  const rewrite = (name: string, fn: (s: string) => string) => write(join(dir, name), fn(read(join(dir, name))));

  test("sample passes with only open item warnings", () => {
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    const warns = out.split("\n").filter((l) => l.startsWith("WARN"));
    assert.ok(warns.length && warns.every((w) => w.includes("TBD")), out);
  });

  test("uncited spec rule is reported", () => {
    edit("00-input.md", "4. Password", "5. Users can reset a forgotten password.\n4. Password");
    assert.ok(runIt()[1].includes("spec rule not cited"));
  });

  test("fake source quote fails", () => {
    edit("01-requirements.md", "locked for 15 minutes.", "locked for 30 minutes.");
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("quote not found"), out);
  });

  test("invented message is reported", () => {
    edit("03-testcases.md", "[TBD-Q002]", '"Your account is locked"');
    assert.ok(runIt()[1].includes("invented?"));
  });

  test("unanswered blocking question fails", () => {
    edit("01-requirements.md", "## Open Questions",
      "## Open Questions\n- Q-009 [BLOCKING] Who can unlock?  → Answer:");
    assert.ok(runIt()[1].includes("unanswered blocking"));
  });

  test("TBD case cannot be Auto", () => {
    edit("03-testcases.md", "Automation: Later", "Automation: Auto");
    assert.equal(runIt()[0], 1);
  });

  test("slice ignores other conditions", () => {
    rewrite("03-testcases.md", (s) => s.split("### TC-002")[0]);
    assert.equal(runIt("--conds", "COND-001")[0], 0);
    assert.equal(runIt()[0], 1);
  });

  test("export escapes formulas and writes RTM", () => {
    edit("03-testcases.md", "Test data: username=alice", "Test data: =1+1; username=alice");
    const tc = join(dir, "tc.csv"), rtm = join(dir, "rtm.csv");
    const [code, out] = runIt("--export", tc, "--rtm", rtm);
    assert.equal(code, 0, out);
    assert.ok(readCsv(tc)[0]["Test data"].startsWith("'="));
    assert.equal(readCsv(rtm).length, 8);
  });

  test("export has no blank first line and keeps bullets", () => {
    const tc = join(dir, "tc.csv");
    const [code, out] = runIt("--export", tc);
    assert.equal(code, 0, out);
    const row = readCsv(tc).find((r) => r["TC ID"] === "TC-015")!;
    assert.ok(row.Steps.startsWith("1."), JSON.stringify(row.Steps));
    assert.ok(row.Expected.startsWith("1."), JSON.stringify(row.Expected));
    assert.ok(row.Expected.includes('2. Login fails and the form is reset safely:\n- "Invalid username or password" is shown\n' +
      "- The password field is empty\n- The username field still contains ivan"), row.Expected);
  });

  test("bullet lines count toward expected item", () => {
    edit("03-testcases.md", "  2. Login fails and the form is reset safely:\n", "  2. Done:\n");
    assert.ok(!runIt()[1].includes("TC-015: Expected #2 too short"));
  });

  test("unknown baseline id fails", () => {
    edit("01-requirements.md", "Baseline BL-SEC-SQLI", "Baseline BL-SEC-MADEUP");
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("unknown baseline item"), out);
  });

  test("missing coverage group is reported", () => {
    rewrite("03-testcases.md", (s) => s.replaceAll("Type: Security", "Type: Negative"));
    assert.ok(runIt()[1].includes("coverage group 'Security'"));
  });

  test("group listed in Not Tested is accepted", () => {
    rewrite("03-testcases.md", (s) => s.replaceAll("Type: UI", "Type: Positive"));
    edit("02-test-design.md", "## Not Tested", "## Not Tested\n- UI: API-only service, no screen.");
    assert.ok(!runIt()[1].includes("coverage group"));
  });

  test("dependent test case is reported", () => {
    edit("03-testcases.md", "(same text as for an unknown username)", "(same as TC-002)");
    assert.ok(runIt()[1].includes("must be independent"));
  });

  test("manual case needs automation note", () => {
    edit("03-testcases.md",
      "- Automation note: offline message unknown (Q-005); then automate with browser offline mode\n", "");
    assert.ok(runIt()[1].includes("'Automation note'"));
  });

  test("design snapshot texts are quotable, not rules", () => {
    rewrite("00-input.md", (s) => s + "\n## Design (Figma snapshot)\n### Login | figma.com/x | fetched 2026-12-14\n" +
      '- "Đăng nhập"\n- "Quên mật khẩu?"\n\n## Notes\n- New rule outside design\n');
    edit("03-testcases.md", "Login form is shown with empty username and password fields",
      'Form "Đăng nhập" is shown with empty username and password fields');
    const out = runIt()[1];
    assert.ok(!out.includes("Đăng nhập"), out); // quoted design text is known; design bullets are not rules
    assert.ok(out.includes("New rule outside design"), out); // bullets after the design section are still checked
  });

  test("Vietnamese content passes", () => {
    edit("03-testcases.md", "### TC-002 | Unknown username shows generic error",
      "### TC-002 | Username không tồn tại → hiện lỗi chung");
    edit("03-testcases.md", '- Preconditions: No user "ghost" exists', '- Preconditions: Không tồn tại user "ghost"');
    edit("03-testcases.md",
      '  1. Open the login page\n  2. Enter the test data and click "Login"\n- Expected:\n  1. Login form is shown with empty fields\n  2. Error "Invalid username or password" is shown; user is not signed in',
      '  1. Mở trang đăng nhập\n  2. Nhập test data và bấm "Login"\n- Expected:\n  1. Form đăng nhập hiển thị với các ô trống\n  2. Hiện lỗi "Invalid username or password"; người dùng chưa đăng nhập');
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    const flagged = out.split("\n").filter((l) => l.startsWith("WARN") || l.startsWith("ERROR")).join("");
    assert.ok(!flagged.includes("TC-002"), out);
  });

  test("BOM and CRLF files are read like plain LF files", () => {
    rewrite("03-testcases.md", (s) => "﻿" + s.slice(s.indexOf("### TC-001")).replace(/\n/g, "\r\n"));
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    assert.ok(out.includes("TCs=15"), out);
  });

  test("near-identical titles are reported, different ones are not", () => {
    assert.ok(!runIt()[1].includes("near-identical"));
    edit("03-testcases.md", "### TC-002 | Unknown username shows generic error",
      "### TC-002 | Valid credentials log the users in");
    assert.ok(runIt()[1].includes("TC-001 ~ TC-002: near-identical titles (97%)"));
  });

  test("translated UI text is reported", () => {
    edit("03-testcases.md", 'Error "Invalid username or password" is shown; user is not signed in',
      'Hiện lỗi "Sai tên đăng nhập hoặc mật khẩu"; người dùng chưa đăng nhập');
    assert.ok(runIt()[1].includes("invented?"));
  });
});
