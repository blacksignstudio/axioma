"""Question matching and every combination of answers in a review."""
from copy import deepcopy
from hashlib import sha256
from itertools import product
import json
import unittest

from axioma import Axioma

# SHA-256 of the six example reports as sorted JSON. The JavaScript tests expect the same value.
REPORTS = "3a44890bc4c0aecfe9eab001073c2b92c9814f749f3e3b4ea071530fbdaca4be"


class Decision(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lib = Axioma()
        cls.case = json.loads(cls.lib.files["examples/review.json"])

    def test_each_type_finds_its_own_example(self):
        for uid, spec in self.lib.decisions["routes"].items():
            result = self.lib.context(spec["example"])
            self.assertEqual((result["status"], result["options"][0]["route"]), ("match", uid), spec["example"])
            self.assertEqual(result["question"], spec["question"])

    def test_no_match(self):
        for prompt in ("What is the boiling point of water?", "How much memory does a 4K bitmap occupy?",
                       "What is the exchange rate today?", "How do I center a div?", "vxyz"):
            result = self.lib.context(prompt)
            self.assertEqual((result["status"], result["passages"], result["options"]), ("abstain", [], []))
        for prompt in ("!!!?", "???"):
            with self.assertRaises(ValueError):
                self.lib.context(prompt)

    def test_two_types(self):
        for prompt in ("Should we settle our disagreement or verify the evidence first?",
                       "Should we believe two conflicting reports?"):
            result = self.lib.context(prompt)
            self.assertEqual(result["status"], "clarify")
            self.assertEqual(len(result["options"]), 2)
            for option in result["options"]:
                self.assertIn(option["focus"], result["question"])
            self.assertFalse(result["authorized"])

    def test_words_in_a_text(self):
        hit = self.lib.context("former measure memory")
        self.assertEqual((hit["status"], hit["reason"]), ("abstain", "passage_overlap"))
        self.assertTrue(hit["passages"])
        self.assertEqual(hit["options"], [])
        self.assertIsNone(hit["question"])

    def test_decision_routing_in_context(self):
        examples = (
            ("I handed payroll over in March. Why does each payment still need my signature?", "Handover"),
            ("We handed invoice checks off to Sam. Why do they still require my approval?", "Handover"),
            ("May a supplier still see our files once the contract ends?", "Access and approval"),
            ("Two clients booked the same slot. We can only serve one. Who gets it?", "Priorities and delivery"),
            ("A customer sent two conflicting reports. Which source should we trust?", "Evidence"),
            ("The weekly sign-off rule now causes delays. Should we drop it?", "Rules and processes"),
            ("The site looks good, but it no longer feels like us. Is this a good redesign?", "Intent"),
        )
        for query, name in examples:
            with self.subTest(query=query):
                result = self.lib.context(query)
                self.assertEqual(result["status"], "match")
                self.assertEqual(result["options"][0]["name"], name)
        for q in ("I handed the order to a courier. Is the work still pending?",
                  "My signature is on a receipt. May I share a private file?"):
            self.assertNotIn("Handover", [o["name"] for o in self.lib.context(q)["options"]])

    def test_title_and_control(self):
        """A new title alone is not a handover question. The work must still depend on someone else."""
        for q in ("The service has a new owner. Can they release it without my approval?",
                  "My successor signs every order, but I still have to approve each one. Have I handed over control?",
                  "The new manager signs the contracts, but the founder still has the final say. Who is in charge?",
                  "The previous maintainer still approves every pull request. Is the project really handed over?"):
            result = self.lib.context(q)
            self.assertEqual(result["status"], "match", q)
            self.assertEqual(result["options"][0]["route"], self.case["route"])
            self.assertEqual(result["passages"][0]["shadow"], "silentium/key-26/shadow")
        for q in ("What do those road signs mean?", "Who runs the marathon?",
                  "The client still needs my signature. May I share a private file?"):
            result = self.lib.context(q)
            self.assertNotIn(self.case["route"], [o["route"] for o in result["options"]], q)

    def test_source_text_does_not_change_the_result(self):
        a, b = self.case["observations"][:2]

        def replay(row):
            return self.lib.review(self.case["route"], [a, row], 2)["status"]
        reworded = dict(b, source="Release calendar. The former owner approves every release.")
        self.assertEqual(replay(b), replay(reworded))
        self.assertEqual(replay(dict(reworded, value=True)), "reconsider")

    def test_history(self):
        source = deepcopy(self.case)

        def replay(at):
            return self.lib.review(**dict(source, at=at))
        statuses = ["ask", "ask", "supported", "conflict", "reconsider", "ask"]
        for at, status in enumerate(statuses):
            result = replay(at)
            self.assertEqual(result["status"], status)
            self.assertFalse(result["authorized"])
            self.assertTrue(self.lib.verify(result["caution"]))
        self.assertEqual(replay(2)["future"], ["C", "D"])
        self.assertEqual(replay(3)["without"], {"B": "reconsider", "C": "supported"})
        self.assertEqual(replay(4)["retired"], ["B", "C"])
        self.assertEqual(replay(5)["expired"], ["D"])
        self.assertEqual(replay(5)["risk"], "unknown")
        self.assertEqual(replay(2)["status"], "supported")
        self.assertEqual(source, self.case)

    def test_without_is_a_replay_of_the_shorter_record(self):
        """Delete each entry by hand and compare the result with the report."""
        def drop(rows, key):
            return [dict(row, replaces=[k for k in row.get("replaces", []) if k != key])
                    for row in rows if row["id"] != key]
        route, rows = self.case["route"], self.case["observations"]
        later = dict(rows[1], id="E", at=6, replaces=["D"], source="Release policy. The change freeze is over.")
        for record in (rows, rows+[later]):
            for at in range(8):
                report, expected = self.lib.review(route, record, at), {}
                for row in record:
                    status = self.lib.review(route, drop(record, row["id"]), at)["status"]
                    if status != report["status"]:
                        expected[row["id"]] = status
                self.assertEqual(report["without"], expected)
        # The policy entry replaced B and C. Without it they disagree again, before and after it expires.
        for at in (4, 5):
            self.assertEqual(self.lib.review(route, rows, at)["without"], {"D": "conflict"})

    def test_same_reports_in_python_and_javascript(self):
        reports = [self.lib.review(**dict(self.case, at=at)) for at in range(6)]
        text = json.dumps(reports, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        self.assertEqual(sha256(text.encode()).hexdigest(), REPORTS)

    def test_every_combination(self):
        states = {"unknown": [], "yes": [True], "no": [False], "conflict": [True, False]}
        # Rows are states of the basis. Columns are states of the risk in the same order.
        expected = [
            ["ask", "reconsider", "ask", "conflict"],
            ["ask", "reconsider", "supported", "conflict"],
            ["unsupported", "reconsider", "unsupported", "conflict"],
            ["conflict", "conflict", "conflict", "conflict"],
        ]
        for route in self.lib.graph["routes"]:
            for (i, b), (j, s) in product(enumerate(states), repeat=2):
                rows = []
                for key, state in [("basis", b), ("risk", s)]:
                    for value in states[state]:
                        rows.append(dict(id=f"R{len(rows)}", subject="Release", route=route, source="Log",
                                         check=key, at=1, value=value))
                r = self.lib.review(route, rows, 1)
                self.assertEqual((r["basis"], r["risk"], r["status"]), (b, s, expected[i][j]))
                self.assertFalse(r["authorized"])
                self.assertEqual(r["witness"]["shadow"]+"/words", r["caution"]["unit"])
                self.assertEqual(bool(r["question"]), r["status"] in ("ask", "conflict"))
                self.assertEqual(set(r["branches"]), {"yes", "no"} if r["question"] else set())
                for answer, branch in r["branches"].items():
                    ids = [row["id"] for row in rows if row["check"] == r["pending"]]
                    extra = dict(id="N", subject="Release", route=route, check=r["pending"], source="New check",
                                 at=2, value=answer == "yes", replaces=ids)
                    actual = self.lib.review(route, rows+[extra], 2)
                    self.assertEqual(branch, {k: actual[k] for k in ("basis", "risk", "status")})
                changed = {}
                for row in rows:
                    actual = self.lib.review(route, [v for v in rows if v != row], 1)
                    if actual["status"] != r["status"]:
                        changed[row["id"]] = actual["status"]
                self.assertEqual(changed, r["without"])

    def test_repetition_does_not_settle_a_conflict(self):
        a, b, c, _ = self.case["observations"]
        duplicate = [dict(b, id=f"rep{i}") for i in range(125)]
        r = self.lib.review(self.case["route"], [a, b, c]+duplicate, 5)
        self.assertEqual(r["status"], "conflict")
        self.assertEqual(r["without"], {"C": "supported"})
        with self.assertRaises(ValueError):
            self.lib.review(self.case["route"], [a, b, c]+duplicate+[dict(a, id="end")], 5)

    def test_invalid_records(self):
        a, b, c, d = self.case["observations"]
        for edits in [dict(route="unknown"), dict(subject="another"), dict(subject="  "),
                      dict(id="A"), dict(id=""), dict(source=" "), dict(value=1), dict(extra=1),
                      dict(at=True), dict(at=-1), dict(at=2**53), dict(until=3), dict(until=None),
                      dict(check="unknown"), dict(replaces=["A"]), dict(replaces=["D"]),
                      dict(replaces=["B", "B"]), dict(replaces=["B"], at=1)]:
            with self.subTest(edits=edits), self.assertRaises(ValueError):
                self.lib.review(self.case["route"], [a, b, dict(c, **edits), d], 4)
        for edits in [dict(at=True), dict(at=-1), dict(at=2**53), dict(route="missing"), dict(observations={})]:
            with self.assertRaises(ValueError):
                self.lib.review(**dict(self.case, **edits))
