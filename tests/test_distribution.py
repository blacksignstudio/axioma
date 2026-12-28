"""Files, links, hashes and the browser version. The tests make no network requests."""
import base64
import hashlib
import json
from pathlib import PurePosixPath
import posixpath
import re
import unittest

from axioma import ROOT, Axioma, VERSION
from axioma.page import render

HOST = f"https://raw.githubusercontent.com/blacksignstudio/axioma/v{VERSION}/"
RELEASE = f"https://github.com/blacksignstudio/axioma/releases/download/v{VERSION}/"
HTML_LINK = r'(?:href|src|srcset)="([^"]+)"'


class Distribution(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((ROOT / "manifest.json").read_bytes())
        cls.files = {row["path"]: (ROOT / row["path"]).read_bytes() for row in cls.manifest["files"]}
        cls.listed = dict(cls.files)
        cls.files["manifest.json"] = (ROOT / "manifest.json").read_bytes()

    def test_browser_version(self):
        expected = json.loads(self.files["entry.json"])["page"]
        self.assertEqual(expected["url"], RELEASE + f"AXIOMA-{VERSION}.html")
        for files in (self.listed, dict(reversed(self.listed.items()))):
            page = render(Axioma(files=files))
            self.assertEqual(len(page), expected["bytes"])
            self.assertEqual(hashlib.sha256(page).hexdigest(), expected["sha256"])

    def test_font(self):
        data = base64.b64decode(b"".join(self.files["fonts/montserrat.woff2.txt"].split()), validate=True)
        self.assertEqual(hashlib.sha256(data).hexdigest(),
                         "72056626c5efef0369ecfb9098971030f41da86644684c1be80d456db3457572")
        self.assertIn(b"Copyright 2024 The Montserrat.Git Project Authors", self.files["LICENSES/OFL-1.1.txt"])

    def test_every_file_from_one_address(self):
        def read(url):
            self.assertTrue(url.startswith(HOST), url)
            return self.files[url[len(HOST):]]
        url, = re.findall(r"\((https://[^)]+/entry\.json)\)", self.files["llms.txt"].decode())
        entry = json.loads(read(url))
        self.assertEqual((entry["version"], entry["tag"]), (VERSION, "v" + VERSION))
        for key in ("interface", "license", "decisions", "graph"):
            self.assertTrue(read(entry[key]))
        listing = {row["path"]: row for row in json.loads(read(entry["manifest"]))["files"]}
        self.assertEqual(len(listing), len(self.manifest["files"]))
        self.assertEqual(len(listing), entry["counts"]["files"])
        for row in listing.values():
            data = read(row["url"])
            self.assertEqual(row["sha256"], hashlib.sha256(data).hexdigest())
            self.assertEqual(len(data), row["bytes"])
            self.assertTrue(row["license"] and row["source"])
        catalog = json.loads(read(entry["catalog"]))
        self.assertEqual(catalog["graph"], entry["graph"])
        for row in catalog["files"]:
            self.assertEqual(row, listing[row["path"]])
        self.assertIn("decisions.json", {row["path"] for row in catalog["files"]})
        graph = json.loads(read(entry["graph"]))
        self.assertEqual(set(json.loads(read(entry["decisions"]))["routes"]), set(graph["routes"]))
        self.assertIn(entry["first_route"], graph["routes"])

    def test_read_pairs_without_the_library(self):
        """The three steps from the developer guide."""
        graph, fields = (json.loads(self.files[name]) for name in ("graph.json", "silentium.json"))
        units = {u["id"]: u for u in graph["units"]}
        self.assertEqual(len(graph["crossings"]), 115)
        for pair in graph["crossings"].values():
            for span in pair.values():
                u = units[span["unit"]]
                data = (self.files[u["path"]][u["start"]:u["end"]] if u["kind"] == "node"
                        else fields[u["id"]].encode())
                self.assertEqual(hashlib.sha256(data).hexdigest(), u["sha256"])
                quote = data[span["start"]:span["end"]]
                self.assertEqual(hashlib.sha256(quote).hexdigest(), span["span_sha256"])
                self.assertTrue(quote.decode().strip())

    def test_pairs_keep_their_lines(self):
        graph = json.loads(self.files["graph.json"])
        units = {u["id"]: u for u in graph["units"]}
        fields = json.loads(self.files["silentium.json"])
        blocks = re.split(r"^## Pair \d{3}\n", self.files["corpus/pairs.md"].decode(), flags=re.M)[1:]
        for (uid, pair), block in zip(graph["crossings"].items(), blocks, strict=True):
            self.assertIn(units[uid]["reflection"], block)
            self.assertIn(f"`{uid}`", block)
            expected = []
            for name in ("node", "silentium"):
                span = pair[name]
                u = units[span["unit"]]
                raw = (self.files[u["path"]][u["start"]:u["end"]] if name == "node"
                       else fields[u["id"]].encode())
                text = raw[span["start"]:span["end"]].decode().strip().replace("**", "")
                expected += [s.strip() for s in text.splitlines()]
            self.assertEqual([s[1:].strip() for s in block.splitlines() if s.startswith(">")], expected, uid)

    def test_keys_are_complete(self):
        fields = json.loads(self.files["silentium.json"])
        for n in range(1, 27):
            uid = f"silentium/key-{n:02}"
            page = self.files[uid+".md"].decode().split("## Linked texts")[0]
            body = "\n".join(line.rstrip() for line in page.splitlines())
            for section in ("entry/words", "song/1", "song/2", "thought-left/words", "thought-right/words",
                            "action-left/words", "action-right/words", "shadow/words", "shadow/transition"):
                lines = fields[uid+"/"+section].strip().splitlines()
                self.assertIn("\n".join(v.rstrip() for v in lines), body, uid+"/"+section)

    def test_links_between_the_texts(self):
        data = json.loads(self.files["graph.json"])
        rows = [row for row in self.files["corpus/connections.md"].decode().splitlines() if row.startswith("| [")]
        self.assertEqual(len(rows), 602)

        def link(u):
            return "("+u["path"][7:]+("#"+u["anchor"] if u.get("anchor") else "")+")"

        def parse(row):
            a, r, b = row.strip("|").strip().split(" | ")
            return a.split("]")[-1], r, b.split("]")[-1]
        actual = []
        for a, r, b in data["edges"]:
            if r.startswith(("curated_link", "curated_reading:", "semantic_review:")):
                left, right = data["units"][a], data["units"][b]
                actual.append((link(left), r.split(":")[-1].replace("_", " "), link(right)))
        self.assertCountEqual([parse(row) for row in rows], actual)

    def test_downloads(self):
        links = re.findall(re.escape(RELEASE) + r'([^)"]+)', self.files["README.md"].decode())
        self.assertEqual(set(links), {f"AXIOMA-{VERSION}.html", f"axioma-{VERSION}.zip", "SHA256SUMS"})

    def test_markdown_links(self):
        anchors = {}
        for path, data in self.files.items():
            if path.endswith(".md"):
                text = data.decode()
                names = re.findall(r'<a name="([^"]+)"></a>', text)
                self.assertEqual(len(names), len(set(names)), path)
                headings = [re.sub(r"[^\w\- ]", "", h.lower()).replace(" ", "-")
                            for h in re.findall(r"^#+ (.+)$", text, re.M)]
                anchors[path] = set(names) | set(headings)
        for path in anchors:
            text = self.files[path].decode()
            for dest in re.findall(r"\]\(([^)]+)\)", text) + re.findall(HTML_LINK, text):
                if dest.startswith(HOST):
                    dest = dest.removeprefix(HOST)
                elif dest.startswith("https://"):
                    continue
                elif dest.startswith("#"):
                    dest = path + dest
                else:
                    dest = posixpath.join(str(PurePosixPath(path).parent), dest)
                target, _, fragment = posixpath.normpath(dest).partition("#")
                self.assertIn(target, self.files, path + " -> " + target)
                if fragment:
                    self.assertIn(fragment, anchors[target], path + " -> " + dest)
