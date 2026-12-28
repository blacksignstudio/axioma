"""Library, quotations, graph and the MCP server."""
import json
import subprocess
import sys
import unittest

from axioma import Axioma, ROOT, VERSION

PAIR = "crossing/bridge-correction-and-version-memory"
QUERY = "former measure memory"


class Library(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lib = Axioma()

    def test_counts(self):
        report = self.lib.audit()
        report.pop("files")
        self.assertEqual(report, dict(version=VERSION, units=8871, edges=34355, nodes=7607,
                                      fields=605, pairs=26, crossings=115, routes=8))

    def test_linked_pair(self):
        hit = self.lib.context(QUERY, limit=1)["passages"][0]
        self.assertEqual(hit["id"], PAIR)
        self.assertEqual(hit["caution"]["unit"], "silentium/key-25/shadow/words")
        self.assertEqual(hit["silentium"]["text"], "Keep the former measure as memory, separate from what is in force.")
        self.assertEqual(hit["silentium"]["sha256"], "d365a2cf9bebd2285b7981ecedb86a8d7066a55497edf6b1db3bbd2cd69a608d")
        self.assertTrue(self.lib.verify(hit["node"]))

    def test_search(self):
        self.assertEqual(self.lib.search(QUERY, limit=1)[0]["id"], "silentium/key-25/thought-right/words")
        self.assertEqual(self.lib.search("zzzzxyyyqqq"), [])
        self.assertEqual(self.lib.context("zzzzxyyyqqq")["passages"], [])
        with self.assertRaises(ValueError):
            self.lib.context("!", 1)

    def test_trace(self):
        pair = self.lib.crossing(PAIR)
        source, target = pair["node"]["unit"], pair["shadow"]
        self.assertEqual(self.lib.trace(source, target, 3), {"found": False, "steps": []})
        path = self.lib.trace(source, target)
        self.assertEqual([s["target"] for s in path["steps"]],
                         [PAIR, pair["silentium"]["unit"], "silentium/key-25", target])
        self.assertEqual(len(self.lib.trace(source, target, 2, "all")["steps"]), 2)
        self.assertEqual(self.lib.trace(source, source, 0), {"found": True, "steps": []})

    def test_contents_link_to_sections(self):
        refs = {k: u["outlineFor"] for k, u in self.lib.units.items() if "outlineFor" in u}
        self.assertEqual(len(refs), 1504)
        indexed = dict(self.lib._documents("text"))
        self.assertTrue(set(refs.values()) <= indexed.keys())
        self.assertTrue(refs.keys().isdisjoint(indexed))
        for before, after in (("12 — Hollow Indica", "12 — Hollow Indication"),
                              ("13 — AXIOMA’s Proximity Law", "13 — AXIOMA’s Access Threshold")):
            target, = [v for k, v in refs.items() if self.lib.units[k]["title"] == before]
            self.assertEqual(self.lib.units[target]["title"], after)

    def test_edited_quotation(self):
        q = self.lib.crossing(PAIR)["silentium"]
        self.assertTrue(self.lib.verify(q))
        for k in q:
            self.assertFalse(self.lib.verify(dict(q, **{k: "edited"})), k)
        self.assertFalse(self.lib.verify(dict(q, extra=True)))
        self.assertFalse(self.lib.verify({}))

    def test_byte_ranges(self):
        uid = "node/24_correction/00_readme#02-no-trace-logic"
        start = self.lib.text(uid).index("—".encode())
        self.assertEqual(self.lib.quote(uid, start, start + 3)["text"], "—")
        for a, b in [(start, start+1), (start+2, start+3), (0, 0), (-1, 10), (0, 10**9), (False, 3)]:
            with self.assertRaises(ValueError):
                self.lib.quote(uid, a, b)

    def test_link_direction(self):
        key = "silentium/key-25"
        links = self.lib.neighbors(key, "key_text", offset=20, limit=2)
        self.assertEqual(links["total"], 22)
        for link in links["items"]:
            items = self.lib.neighbors(link["unit"], "key_text", reverse=True)["items"]
            self.assertIn({"unit": key, "relation": "key_text"}, items)

    def test_changed_file(self):
        files = self.lib.files.copy()
        q = self.lib.crossing(PAIR)["node"]
        path = self.lib.units[q["unit"]]["path"]
        files[path] = files[path].replace(q["text"].encode(), b"x" * len(q["text"].encode()))
        self.assertFalse(Axioma(files=files).verify(q))

    def test_decision_types(self):
        self.assertEqual(self.lib.route(self.lib.graph["start"])["steps"][-1]["id"], PAIR)
        self.assertEqual(sum(self.lib.crossing(uid)["shadow"] is None for uid in self.lib.graph["crossings"]), 6)
        for uid, spec in self.lib.decisions["routes"].items():
            found = self.lib.route(uid)
            self.assertEqual([s["id"] for s in found["steps"]], self.lib.graph["routes"][uid])
            self.assertEqual(found["name"], spec["name"])
            self.assertEqual(found["checks"], {"basis": spec["basis"], "risk": spec["risk"]})


class Server(unittest.TestCase):
    def test_stdio(self):
        def message(method, n=None, **params):
            m = dict(jsonrpc="2.0", method=method, params=params)
            if n is not None:
                m["id"] = n
            return m

        def call(n, name, **args):
            return message("tools/call", n, name=name, arguments=args)
        quotation = Axioma().crossing(PAIR)["silentium"]
        requests = [
            message("initialize", 1, protocolVersion="2025-11-25", capabilities={},
                    clientInfo={"name": "example", "version": "1"}),
            message("notifications/initialized"), message("tools/list", 2),
            call(3, "context", query=QUERY, limit=1), call(4, "verify", receipt=quotation),
            call(5, "search", query=QUERY, limit=1), call(6, "quote", unit=quotation["unit"], start=956, end=1022),
            call(7, "crossing", uid=PAIR), call(8, "route", uid="route/evidence-and-correction"),
            call(9, "neighbors", uid="silentium/key-25", limit=1),
            call(10, "quote", unit="unknown"), call(11, "save"), call(12, "search", query=QUERY, limit=0),
            message("ping", 13), call(14, "trace", source="node/24_correction/00_readme#02-no-trace-logic",
                                      target="silentium/key-25/shadow"),
            call(15, "review", route="route/evidence-and-correction", observations=[], at=1)]
        data = b"".join((json.dumps(r)+"\n").encode() for r in requests)
        for argv in (["-m", "axioma", "mcp"], [str(ROOT/"agent_stdio.py")]):
            process = subprocess.run([sys.executable, "-B", *argv], input=data, capture_output=True,
                                     check=True, timeout=30, cwd=ROOT if len(argv) > 1 else ROOT/"tests")
            result = [json.loads(row) for row in process.stdout.splitlines()]
            self.assertEqual([x["id"] for x in result], list(range(1, 16)))
            self.assertEqual(len(result[1]["result"]["tools"]), 9)
            content = [r["result"]["structuredContent"] for r in result[2:9]]
            self.assertEqual(content[0]["passages"][0]["silentium"], quotation)
            self.assertTrue(content[1]["result"])
            self.assertEqual(content[2]["result"][0]["id"], quotation["unit"])
            self.assertEqual(content[3], quotation)
            self.assertEqual(content[4]["silentium"], quotation)
            self.assertEqual(content[5]["steps"][-1], content[4])
            self.assertEqual(len(content[6]["items"]), 1)
            self.assertTrue(result[9]["result"]["isError"])
            self.assertEqual([r["error"]["code"] for r in result[10:12]], [-32602, -32602])
            self.assertEqual(result[12]["result"], {})
            self.assertEqual(len(result[13]["result"]["structuredContent"]["steps"]), 4)
            self.assertEqual(result[14]["result"]["structuredContent"]["status"], "ask")
