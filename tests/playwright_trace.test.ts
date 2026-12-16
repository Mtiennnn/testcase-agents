// Run: npm test
import assert from "node:assert/strict";
import { copyFileSync, cpSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { SAMPLE, editFile, runScript, tempDir } from "./helpers.ts";

describe("check_playwright_trace", () => {
  let dir = "";
  let cleanup = () => {};
  beforeEach(() => {
    ({ dir, cleanup } = tempDir());
    cpSync(join(SAMPLE, "playwright"), join(dir, "pw"), { recursive: true });
    copyFileSync(join(SAMPLE, "03-testcases.md"), join(dir, "03.md"));
  });
  afterEach(() => cleanup());

  const runIt = () => runScript("check_playwright_trace.ts", ["--tc", join(dir, "03.md"), "--specs", join(dir, "pw")]);
  const edit = (name: string, old: string, next: string) => editFile(join(dir, "pw", name), old, next);

  test("sample passes", () => {
    const [code, out] = runIt();
    assert.equal(code, 0, out);
    assert.ok(out.includes("covered=13"), out);
  });

  test("missing Auto TC fails", () => {
    unlinkSync(join(dir, "pw", "req-008-password-mask.spec.ts"));
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("TC-015: Auto UI TC has no Playwright test"), out);
  });

  test("Later TC must be fixme", () => {
    edit("req-007-offline.spec.ts", "test.fixme('TC-014", "test('TC-014");
    assert.ok(runIt()[1].includes("must be test.fixme"));
  });

  test("unknown and duplicate ids fail", () => {
    edit("req-001-login.spec.ts", "TC-001 Valid", "TC-099 Valid");
    edit("req-002-generic-error.spec.ts", "TC-003 Wrong", "TC-002 Wrong");
    const [code, out] = runIt();
    assert.equal(code, 1);
    assert.ok(out.includes("TC-099: in specs but not in"), out);
    assert.ok(out.includes("TC-002: appears 2 times"), out);
  });

  test("forbidden patterns fail", () => {
    edit("req-001-login.spec.ts", "await login.goto();", "await page.waitForTimeout(500);\n    await login.goto();");
    edit("req-002-generic-error.spec.ts", "test('TC-002", "test.only('TC-002");
    const out = runIt()[1];
    assert.ok(out.includes("waitForTimeout"), out);
    assert.ok(out.includes("test.only"), out);
  });

  test("untraceable test is warned", () => {
    edit("req-001-login.spec.ts", "test.describe(", "test('smoke without id', async () => {});\ntest.describe(");
    assert.ok(runIt()[1].includes("has no TC id"));
  });
});
