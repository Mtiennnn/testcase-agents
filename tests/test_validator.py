"""Run: python3 -m unittest discover -s tests"""
import csv
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ["00-input.md", "01-requirements.md", "02-test-design.md", "03-testcases.md"]


class ValidatorTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for f in FILES:
            shutil.copy(ROOT / "examples" / "sample-run" / f, self.dir / f)
        self.addCleanup(shutil.rmtree, self.dir)

    def run_it(self, *extra):
        flags = ["--input", "--reqs", "--design", "--tc"]
        args = [x for flag, f in zip(flags, FILES) for x in (flag, str(self.dir / f))]
        p = subprocess.run([sys.executable, str(ROOT / "scripts" / "validate_testcases.py"), *args, *extra],
                           capture_output=True, text=True, encoding="utf-8")
        return p.returncode, p.stdout

    def edit(self, name, old, new):
        p = self.dir / name
        s = p.read_text(encoding="utf-8")
        self.assertIn(old, s)
        p.write_text(s.replace(old, new, 1), encoding="utf-8")

    def test_sample_passes_with_only_open_item_warnings(self):
        code, out = self.run_it()
        self.assertEqual(code, 0, out)
        warns = [line for line in out.splitlines() if line.startswith("WARN")]
        self.assertTrue(warns and all("TBD" in w for w in warns), out)

    def test_uncited_spec_rule_is_reported(self):
        self.edit("00-input.md", "4. Password", "5. Users can reset a forgotten password.\n4. Password")
        self.assertIn("spec rule not cited", self.run_it()[1])

    def test_fake_source_quote_fails(self):
        self.edit("01-requirements.md", "locked for 15 minutes.", "locked for 30 minutes.")
        code, out = self.run_it()
        self.assertEqual(code, 1)
        self.assertIn("quote not found", out)

    def test_invented_message_is_reported(self):
        self.edit("03-testcases.md", "[TBD-Q002]", '"Your account is locked"')
        self.assertIn("invented?", self.run_it()[1])

    def test_unanswered_blocking_question_fails(self):
        self.edit("01-requirements.md", "## Open Questions",
                  "## Open Questions\n- Q-009 [BLOCKING] Who can unlock?  → Answer:")
        self.assertIn("unanswered blocking", self.run_it()[1])

    def test_tbd_case_cannot_be_auto(self):
        self.edit("03-testcases.md", "Automation: Later", "Automation: Auto")
        self.assertEqual(self.run_it()[0], 1)

    def test_slice_ignores_other_conditions(self):
        p = self.dir / "03-testcases.md"
        p.write_text(p.read_text(encoding="utf-8").split("### TC-002")[0], encoding="utf-8")
        self.assertEqual(self.run_it("--conds", "COND-001")[0], 0)
        self.assertEqual(self.run_it()[0], 1)

    def test_export_escapes_formulas_and_writes_rtm(self):
        self.edit("03-testcases.md", "Test data: username=alice", "Test data: =1+1; username=alice")
        tc, rtm = self.dir / "tc.csv", self.dir / "rtm.csv"
        code, out = self.run_it("--export", str(tc), "--rtm", str(rtm))
        self.assertEqual(code, 0, out)
        with open(tc, encoding="utf-8-sig", newline="") as fh:
            self.assertTrue(next(csv.DictReader(fh))["Test data"].startswith("'="))
        with open(rtm, encoding="utf-8-sig", newline="") as fh:
            self.assertEqual(len(list(csv.DictReader(fh))), 8)

    def test_unknown_baseline_id_fails(self):
        self.edit("01-requirements.md", "Baseline BL-SEC-SQLI", "Baseline BL-SEC-MADEUP")
        code, out = self.run_it()
        self.assertEqual(code, 1)
        self.assertIn("unknown baseline item", out)

    def test_missing_coverage_group_is_reported(self):
        p = self.dir / "03-testcases.md"
        p.write_text(p.read_text(encoding="utf-8").replace("Type: Security", "Type: Negative"), encoding="utf-8")
        self.assertIn("coverage group 'Security'", self.run_it()[1])

    def test_group_listed_in_not_tested_is_accepted(self):
        p = self.dir / "03-testcases.md"
        p.write_text(p.read_text(encoding="utf-8").replace("Type: UI", "Type: Positive"), encoding="utf-8")
        self.edit("02-test-design.md", "## Not Tested", "## Not Tested\n- UI: API-only service, no screen.")
        self.assertNotIn("coverage group", self.run_it()[1])

    def test_dependent_test_case_is_reported(self):
        self.edit("03-testcases.md", "(same text as for an unknown username)", "(same as TC-002)")
        self.assertIn("must be independent", self.run_it()[1])

    def test_manual_case_needs_automation_note(self):
        self.edit("03-testcases.md", "- Automation note: offline message unknown (Q-005); then automate with browser offline mode\n", "")
        self.assertIn("'Automation note'", self.run_it()[1])

    def test_design_snapshot_texts_are_quotable_not_rules(self):
        p = self.dir / "00-input.md"
        p.write_text(p.read_text(encoding="utf-8") + "\n## Design (Figma snapshot)\n### Login | figma.com/x | fetched 2026-12-14\n"
                     "- \"Đăng nhập\"\n- \"Quên mật khẩu?\"\n\n## Notes\n- New rule outside design\n", encoding="utf-8")
        self.edit("03-testcases.md", "Login form is shown with empty username and password fields",
                  'Form "Đăng nhập" is shown with empty username and password fields')
        out = self.run_it()[1]
        self.assertNotIn("Đăng nhập", out)            # quoted design text is known; design bullets are not rules
        self.assertIn("New rule outside design", out)  # bullets after the design section are still checked

    def test_vietnamese_content_passes(self):
        self.edit("03-testcases.md", "### TC-002 | Unknown username shows generic error",
                  "### TC-002 | Username không tồn tại → hiện lỗi chung")
        self.edit("03-testcases.md", "- Preconditions: No user \"ghost\" exists",
                  "- Preconditions: Không tồn tại user \"ghost\"")
        self.edit("03-testcases.md", "  1. Open the login page\n  2. Enter the test data and click \"Login\"\n- Expected:\n  1. Login form is shown with empty fields\n  2. Error \"Invalid username or password\" is shown; user is not signed in",
                  "  1. Mở trang đăng nhập\n  2. Nhập test data và bấm \"Login\"\n- Expected:\n  1. Form đăng nhập hiển thị với các ô trống\n  2. Hiện lỗi \"Invalid username or password\"; người dùng chưa đăng nhập")
        code, out = self.run_it()
        self.assertEqual(code, 0, out)
        self.assertNotIn("TC-002", "".join(l for l in out.splitlines() if l.startswith(("WARN", "ERROR"))))

    def test_translated_ui_text_is_reported(self):
        self.edit("03-testcases.md", 'Error "Invalid username or password" is shown; user is not signed in',
                  'Hiện lỗi "Sai tên đăng nhập hoặc mật khẩu"; người dùng chưa đăng nhập')
        self.assertIn("invented?", self.run_it()[1])


if __name__ == "__main__":
    unittest.main()
