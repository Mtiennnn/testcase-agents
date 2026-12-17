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
  const runDesign = (...extra: string[]) =>
    runScript("validate_testcases.ts", ["--mode", "design", "--input", join(dir, FILES[0]),
      "--reqs", join(dir, FILES[1]), "--design", join(dir, FILES[2]), ...extra]);
  const edit = (name: string, old: string, next: string) => editFile(join(dir, name), old, next);
  const rewrite = (name: string, fn: (s: string) => string) => write(join(dir, name), fn(read(join(dir, name))));

  test("sample passes with only open item warnings", () => {
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    const warns = out.split("\n").filter((l) => l.startsWith("WARN"));
    assert.ok(warns.length && warns.every((w) => w.includes("TBD")), out);
  });

  test("design mode passes on 01+02 alone, before any 03 exists", () => {
    const [code, out] = runDesign();
    assert.equal(code, 0, out);
    assert.ok(out.includes("Mode design"), out);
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
    edit("03-testcases.md", "Regression | Later | API | locked message still unknown (Q-002) |",
      "Regression | Auto | API | locked message still unknown (Q-002) |");
    assert.equal(runIt()[0], 1);
  });

  test("missing Traceability table is reported", () => {
    rewrite("03-testcases.md", (s) => s.split("## Traceability")[0]);
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("no '## Traceability' table found"), out);
  });

  test("ID mismatch between the two tables is reported", () => {
    edit("03-testcases.md", "| TC-015 | REQ-008 | COND-009 | UI | P2 | Usability | Functional | Auto | UI | |",
      "| TC-099 | REQ-008 | COND-009 | UI | P2 | Usability | Functional | Auto | UI | |");
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("TC-015: in Test Cases table but missing from Traceability"), out);
    assert.ok(out.includes("TC-099: in Traceability table but missing from Test Cases"), out);
  });

  test("a well-described <...> placeholder is accepted, a generic one is not", () => {
    const [code0, out0] = runIt();
    assert.equal(code0, 0, out0);
    assert.ok(!out0.includes("too generic"), out0); // every placeholder in the sample is descriptive enough
    edit("03-testcases.md", "password=<any password>", "password=<data hợp lệ>");
    assert.ok(runIt()[1].includes("too generic"));
  });

  test("literal reuse of a Design Sample Data string fails, the matching run passes", () => {
    rewrite("01-requirements.md", (s) => s + "\n## Design Sample Data\n- \"kenh-demo-01\"\n");
    edit("03-testcases.md", "username=<username of the active user above><br>password=<that user's real password>",
      "username=kenh-demo-01<br>password=<that user's real password>");
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("reuses Figma sample data 'kenh-demo-01' as a literal value"), out);
  });

  test("export escapes formulas and writes RTM", () => {
    edit("03-testcases.md", "username=<a username that does not exist><br>password=Aa1!Aa1 |", "=1+1 |");
    const tc = join(dir, "tc.csv"), rtm = join(dir, "rtm.csv");
    const [code, out] = runIt("--export", tc, "--rtm", rtm);
    assert.equal(code, 0, out);
    assert.ok(readCsv(tc)[6]["Test Data"].startsWith("'="), JSON.stringify(readCsv(tc)[6]));
    assert.equal(readCsv(rtm).length, 8);
  });

  test("export keeps <br> cells and the 8 columns verbatim", () => {
    const tc = join(dir, "tc.csv");
    const [code, out] = runIt("--export", tc);
    assert.equal(code, 0, out);
    const row = readCsv(tc).find((r) => r.ID === "TC-015")!;
    assert.ok(row["Test Case Procedure"].startsWith("Precondition:"), JSON.stringify(row));
    assert.ok(row["Expected Output"].startsWith("1."), JSON.stringify(row));
    assert.ok(row["Expected Output"].includes('2. Login fails and the form is reset safely:<br>- "Invalid username or password" is shown'), row["Expected Output"]);
  });

  test("bullet lines count toward the Expected Output item", () => {
    edit("03-testcases.md", "2. Login fails and the form is reset safely:<br>", "2. Done:<br>");
    assert.ok(!runIt()[1].includes("TC-015: Expected Output #2 too short"));
  });

  test("unknown baseline id fails", () => {
    edit("01-requirements.md", "Baseline BL-SEC-SQLI", "Baseline BL-SEC-MADEUP");
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("unknown baseline item"), out);
  });

  test("missing coverage group is reported", () => {
    rewrite("03-testcases.md", (s) => s.replaceAll(
      "| Security | P1 | Security | Regression | Auto | API | |", "| Negative | P1 | Security | Regression | Auto | API | |"));
    assert.ok(runIt()[1].includes("coverage group 'Security'"));
  });

  test("group listed in Not Tested is accepted", () => {
    edit("03-testcases.md", "| COND-009 | UI | P2 |", "| COND-009 | Positive | P2 |");
    edit("02-test-design.md", "## Not Tested", "## Not Tested\n- UI: API-only service, no screen.");
    assert.ok(!runIt()[1].includes("coverage group"));
  });

  test("dependent test case is reported", () => {
    edit("03-testcases.md", "(same text as for an unknown username)", "(same as TC-002)");
    assert.ok(runIt()[1].includes("must be independent"));
  });

  test("manual case needs automation note", () => {
    edit("03-testcases.md",
      "Later | UI | offline message unknown (Q-005); then automate with browser offline mode |", "Later | UI |  |");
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
    edit("03-testcases.md",
      '| TC-002 | Verify that logging in with a username that does not exist shows the generic error. | Precondition: No user with the test username exists.<br>1. Open the login page<br>2. Enter the test data and click "Login" | username=<a username that does not exist><br>password=<any password> | 1. Login form is shown with empty fields<br>2. Error "Invalid username or password" is shown; user is not signed in | | | |',
      '| TC-002 | Xác minh rằng khi nhập username không tồn tại thì hiện lỗi chung. | Precondition: Không tồn tại user với username test.<br>1. Mở trang đăng nhập<br>2. Nhập test data và bấm "Login" | username=<một username không tồn tại><br>password=<mật khẩu bất kỳ> | 1. Form đăng nhập hiển thị với các ô trống<br>2. Hiện lỗi "Invalid username or password"; người dùng chưa đăng nhập | | | |');
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    const flagged = out.split("\n").filter((l) => l.startsWith("WARN") || l.startsWith("ERROR")).join("");
    assert.ok(!flagged.includes("TC-002"), out);
  });

  test("BOM and CRLF files are read like plain LF files", () => {
    rewrite("03-testcases.md", (s) => "﻿" + s.slice(s.indexOf("## Test Cases")).replace(/\n/g, "\r\n"));
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    assert.ok(out.includes("TCs=15"), out);
  });

  test("near-identical descriptions are reported, different ones are not", () => {
    assert.ok(!runIt()[1].includes("near-identical"));
    edit("03-testcases.md",
      "Verify that logging in with a username that does not exist shows the generic error.",
      "Verify that logging in with a valid username and its real password signs the user out.");
    assert.ok(runIt()[1].includes("TC-001 ~ TC-002: near-identical descriptions"));
  });

  test("translated UI text is reported", () => {
    edit("03-testcases.md", 'Error "Invalid username or password" is shown; user is not signed in',
      'Hiện lỗi "Sai tên đăng nhập hoặc mật khẩu"; người dùng chưa đăng nhập');
    assert.ok(runIt()[1].includes("invented?"));
  });
});
