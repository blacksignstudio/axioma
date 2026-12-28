"""The examples in the documentation run and give the printed output."""
from contextlib import redirect_stdout
from io import StringIO
import json
import os
import re
import subprocess
import sys
import unittest

from axioma import Axioma, ROOT

GUIDES = ("README.md", "API.md")


def blocks(page, language):
    return re.findall(rf"^```{language}\n(.*?)^```$", page, re.M | re.S)


class Documentation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lib = Axioma()
        cls.case = json.loads(cls.lib.files["examples/review.json"])
        cls.pages = {name: cls.lib.files[name].decode() for name in GUIDES}

    def test_python_examples(self):
        previous = os.getcwd()
        os.chdir(ROOT)
        try:
            for name, page in self.pages.items():
                for code in blocks(page, "python"):
                    out = StringIO()
                    with redirect_stdout(out):
                        exec(compile(code, name, "exec"), {})
                    printed = re.findall(r"^print\(.*\)\s+# (.+)$", code, re.M)
                    self.assertEqual(out.getvalue().splitlines(), printed, name)
        finally:
            os.chdir(previous)

    def test_report_on_the_first_page(self):
        excerpt, _ = [json.loads(b) for b in blocks(self.pages["README.md"], "json")]
        report = self.lib.review(**self.case)
        self.assertEqual(excerpt, {k: report[k] for k in excerpt})

    def test_steps_on_the_first_page(self):
        rows = re.findall(r"^\| (\d) \| (.+?) \| `(\w+)` \|$", self.pages["README.md"], re.M)
        self.assertEqual([int(n) for n, _, _ in rows], [1, 2, 3, 4, 5])
        for (n, text, status), entry in zip(rows, self.case["observations"] + [None]):
            self.assertEqual(self.lib.review(**dict(self.case, at=int(n)))["status"], status)
            if entry:
                self.assertTrue(text.startswith(entry["source"]), text)

    def test_type_tables(self):
        for name, folder in (("README.md", "routes/"), ("routes/README.md", "")):
            page = self.lib.files[name].decode()
            for uid, spec in self.lib.decisions["routes"].items():
                link = f"| [{spec['name']}]({folder}{uid.removeprefix('route/')}.md) | {spec['example']} |"
                self.assertIn(link, page)

    def test_commands(self):
        prefix = "python -m axioma "
        lines = [line for block in blocks(self.pages["API.md"], "sh") for line in block.splitlines()
                 if line.startswith(prefix)]
        self.assertGreater(len(lines), 5)
        for line in lines + [line.replace("axioma-25.0.zip", "-m axioma") for line in
                             re.findall(r"^\| `(python axioma-25\.0\.zip (?!mcp|review <).+?)` \|", self.pages["README.md"], re.M)]:
            words = [a or b for a, b in re.findall(r'"([^"]+)"|(\S+)', line)][1:]
            done = subprocess.run([sys.executable, "-B", *words], cwd=ROOT, capture_output=True, timeout=60)
            self.assertEqual(done.returncode, 0, line + done.stderr.decode())
            self.assertTrue(json.loads(done.stdout), line)

    def test_example_scripts(self):
        for name in ("examples/review.py", "examples/client.py"):
            done = subprocess.run([sys.executable, "-B", name], cwd=ROOT, capture_output=True, timeout=60)
            self.assertEqual(done.returncode, 0, done.stderr.decode())
            steps = re.findall(r"^(\d) (\w+) \|", done.stdout.decode(), re.M)
            self.assertEqual(steps, [("1", "ask"), ("2", "supported"), ("3", "conflict"),
                                     ("4", "reconsider"), ("5", "ask")])
