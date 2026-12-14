"""Run: python -m unittest discover -s tests"""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "examples" / "sample-run"


class PlaywrightTraceTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        shutil.copytree(SAMPLE / "playwright", self.dir / "pw")
        shutil.copy(SAMPLE / "03-testcases.md", self.dir / "03.md")
        self.addCleanup(shutil.rmtree, self.dir)

    def run_it(self):
        p = subprocess.run([sys.executable, str(ROOT / "scripts" / "check_playwright_trace.py"),
                            "--tc", str(self.dir / "03.md"), "--specs", str(self.dir / "pw")],
                           capture_output=True, text=True, encoding="utf-8")
        return p.returncode, p.stdout

    def edit(self, name, old, new):
        p = self.dir / "pw" / name
        s = p.read_text(encoding="utf-8")
        self.assertIn(old, s)
        p.write_text(s.replace(old, new, 1), encoding="utf-8")

    def test_sample_passes(self):
        code, out = self.run_it()
        self.assertEqual(code, 0, out)
        self.assertIn("covered=13", out)

    def test_missing_auto_tc_fails(self):
        (self.dir / "pw" / "req-008-password-mask.spec.ts").unlink()
        code, out = self.run_it()
        self.assertEqual(code, 1)
        self.assertIn("TC-015: Auto UI TC has no Playwright test", out)

    def test_later_tc_must_be_fixme(self):
        self.edit("req-007-offline.spec.ts", "test.fixme('TC-014", "test('TC-014")
        self.assertIn("must be test.fixme", self.run_it()[1])

    def test_unknown_and_duplicate_ids_fail(self):
        self.edit("req-001-login.spec.ts", "TC-001 Valid", "TC-099 Valid")
        self.edit("req-002-generic-error.spec.ts", "TC-003 Wrong", "TC-002 Wrong")
        code, out = self.run_it()
        self.assertEqual(code, 1)
        self.assertIn("TC-099: in specs but not in", out)
        self.assertIn("TC-002: appears 2 times", out)

    def test_forbidden_patterns_fail(self):
        self.edit("req-001-login.spec.ts", "await login.goto();", "await page.waitForTimeout(500);\n    await login.goto();")
        self.edit("req-002-generic-error.spec.ts", "test('TC-002", "test.only('TC-002")
        out = self.run_it()[1]
        self.assertIn("waitForTimeout", out)
        self.assertIn("test.only", out)

    def test_untraceable_test_is_warned(self):
        self.edit("req-001-login.spec.ts", "test.describe(", "test('smoke without id', async () => {});\ntest.describe(")
        self.assertIn("has no TC id", self.run_it()[1])


if __name__ == "__main__":
    unittest.main()
