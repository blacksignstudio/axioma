"""AXIOMA 25.0.1. Decision review, exact quotations and graph queries.

Ranges count UTF-8 bytes, end exclusive.
"""
from collections import Counter, defaultdict, deque
from hashlib import sha256
import json
from math import log
from pathlib import Path, PurePosixPath
import re
from zipfile import ZipFile

VERSION = "25.0.1"
ROOT = Path(__file__).resolve().parents[1]
PREFIX = f"https://raw.githubusercontent.com/blacksignstudio/axioma/v{VERSION}/"
WITNESS = {"cross_from_node", "cross_silentium", "cross_from_silentium", "cross_node",
           "text_key", "key_text", "song_shadow", "shadow_song", "text_section", "section_text"}


def digest(data):
    return sha256(data).hexdigest()


def check(ok, label):
    if not ok:
        raise ValueError(f"Invalid data or request: {label}")


def tokens(text):
    return [word.lower() for word in re.findall("[A-Za-z0-9]+", text)]


def _read_manifest(read):
    listing = json.loads(read("manifest.json"))
    check(listing["version"] == VERSION, "manifest version")
    files = {}
    for entry in listing["files"]:
        path = entry["path"]
        check(re.fullmatch(r"[a-zA-Z0-9_./-]+", path) and not path.startswith("/")
              and ".." not in PurePosixPath(path).parts and path not in files, path)
        data = read(path)
        check(len(data) == entry["bytes"] and digest(data) == entry["sha256"]
              and entry["url"] == PREFIX + path, path)
        files[path] = data
    return files


def load(root):
    root = Path(root).resolve()
    archive = getattr(__loader__, "archive", None)
    if archive and root == ROOT:
        with ZipFile(archive) as bundle:
            names = bundle.namelist()
            check(len(names) == len(set(names)), "duplicate archive entry")
            return _read_manifest(bundle.read)

    def read(path):
        source = (root / path).resolve()
        check(source.is_relative_to(root), path)
        return source.read_bytes()

    return _read_manifest(read)


class Axioma:
    """Load verified files once. Construct with a directory or an in-memory path -> bytes mapping."""

    def __init__(self, root=ROOT, *, files=None):
        self.files = load(root) if files is None else files
        self.graph = g = json.loads(self.files["graph.json"])
        self.fields = json.loads(self.files["silentium.json"])
        self.decisions = json.loads(self.files["decisions.json"])
        check(g["version"] == VERSION and g["schema"] == "axioma.graph.v1", "graph version")
        self.units = {u["id"]: u for u in g["units"]}
        check(len(self.units) == len(g["units"]), "duplicate ID")
        self.outgoing, self.incoming = defaultdict(list), defaultdict(list)
        for src, relation, dst in g["edges"]:
            check(all(type(n) is int and 0 <= n < len(self.units) for n in (src, dst)), "edge")
            a, b = g["units"][src]["id"], g["units"][dst]["id"]
            self.outgoing[a].append((relation, b))
            self.incoming[b].append((relation, a))
        self._indexes = {}

    def text(self, uid):
        u = self.units[uid]
        check("sha256" in u, "choose a text unit")
        if u["path"] == "silentium.json":
            return self.fields[uid].encode()
        check(0 <= u["start"] < u["end"] <= len(self.files[u["path"]]), uid)
        return self.files[u["path"]][u["start"]:u["end"]]

    def quote(self, unit, start=0, end=None):
        """Exact text with its ID, byte range, SHA-256 and address."""
        u, data = self.units[unit], self.text(unit)
        if end is None:
            end = len(data)
        check(type(start) is int and type(end) is int and 0 <= start < end <= len(data), "byte span")
        check(digest(data) == u["sha256"], unit)
        raw = data[start:end]
        return dict(version=VERSION, unit=unit, start=start, end=end, text=raw.decode(),
                    sha256=digest(raw), url=PREFIX + u["path"])

    def verify(self, receipt):
        try:
            return receipt == self.quote(receipt["unit"], receipt["start"], receipt["end"])
        except (ValueError, KeyError, TypeError):
            return False

    def _span(self, span):
        q = self.quote(span["unit"], span["start"], span["end"])
        check(q["sha256"] == span["span_sha256"], span["unit"])
        return q

    def crossing(self, uid):
        """Two linked passages, plus the ID of the Shadow when the pair belongs to a Key."""
        spans = self.graph["crossings"][uid]
        result = {side: self._span(spans[side]) for side in ("node", "silentium")}
        key = self.units[uid].get("key")
        return dict(id=uid, **result, reflection=self.units[uid]["reflection"],
                    shadow=self.graph["pairs"][str(key)][2] if key else None)

    def route(self, uid):
        """One decision type with its two checks and the linked passages behind it."""
        spec = self.decisions["routes"][uid]
        return dict(id=uid, name=spec["name"], example=spec["example"],
                    checks=dict(basis=spec["basis"], risk=spec["risk"]),
                    steps=[self.crossing(c) for c in self.graph["routes"][uid]])

    def neighbors(self, uid, relation=None, *, reverse=False, offset=0, limit=20):
        check(uid in self.units and type(reverse) is bool, "unit or direction")
        check(type(limit) is int and type(offset) is int and 1 <= limit <= 100 and offset >= 0, "page")
        edges = (self.incoming if reverse else self.outgoing).get(uid, ())
        matches = [dict(relation=r, unit=k) for r, k in edges if relation is None or relation == r]
        return dict(total=len(matches), items=matches[offset:offset + limit])

    def trace(self, source, target, depth=4, mode="witness"):
        """One shortest directed path. Witness mode goes through the linked passages and skips shortcuts."""
        check(source in self.units and target in self.units, "source or target")
        check(type(depth) is int and 0 <= depth <= 8 and mode in ("witness", "all"), "trace settings")
        queue, previous = deque([(source, 0)]), {source: None}
        while queue:
            current, distance = queue.popleft()
            if current == target:
                steps = []
                while current != source:
                    parent, edge = previous[current]
                    steps.append(dict(source=parent, relation=edge, target=current))
                    current = parent
                return dict(found=True, steps=steps[::-1])
            if distance == depth:
                continue
            for edge, nxt in self.outgoing.get(current, ()):
                if nxt in previous or (mode == "witness" and edge not in WITNESS):
                    continue
                previous[nxt] = (current, edge)
                queue.append((nxt, distance + 1))
        return dict(found=False, steps=[])

    def _documents(self, scope):
        if scope == "crossings":
            for uid in self.graph["crossings"]:
                c = self.crossing(uid)
                yield uid, c["node"]["text"] + "\n" + c["silentium"]["text"]
            return
        for uid, u in self.units.items():
            if "sha256" not in u:
                continue
            if u["kind"] == "node":
                if "outlineFor" in u or u["path"].endswith("/README.md"):
                    continue
                if self.text(uid).startswith(b"# ") and b"\n### " in self.text(uid):
                    continue  # large parent headings duplicate their children
            elif not (uid.endswith(("/words", "/transition", "/heading")) or u["kind"] == "song"):
                continue
            yield uid, self.text(uid).decode()

    def search(self, query, limit=5, scope="text"):
        """Lexical BM25, k1=1.2 and b=0.75. Each query term counts once."""
        check(isinstance(query, str) and 1 <= len(query) <= 500, "query length")
        check(type(limit) is int and 1 <= limit <= 20 and scope in ("text", "crossings"), "search")
        terms = sorted(set(tokens(query)))
        check(terms, "use English words")
        if scope not in self._indexes:
            postings, lengths = defaultdict(list), {}
            for uid, text in self._documents(scope):
                words = tokens(text)
                lengths[uid] = len(words)
                for term, freq in Counter(words).items():
                    postings[term].append((uid, freq))
            self._indexes[scope] = postings, lengths, sum(lengths.values()) / len(lengths)
        postings, lengths, avg = self._indexes[scope]
        scores = Counter()
        for term in terms:
            hits = postings.get(term, ())
            weight = log((len(lengths) + 1) / (len(hits) + 0.5))
            for uid, freq in hits:
                scores[uid] += weight * 2.2 * freq / (freq + 1.2 * (0.25 + 0.75 * lengths[uid] / avg))
        best = sorted(scores, key=lambda uid: (-scores[uid], uid))[:limit]
        return [dict(id=k, score=round(scores[k], 6)) for k in best]

    def context(self, query, limit=2):
        from .decision import rank
        check(type(limit) is int and 1 <= limit <= 5, "context limit")
        status, reason, options, hits, question = rank(self, query)
        passages = []
        for hit in hits[:limit]:
            c = self.crossing(hit["id"])
            caution = self.quote(c["shadow"] + "/words") if c["shadow"] else None
            passages.append(dict(score=hit["score"], **c, caution=caution))
        return dict(version=VERSION, query=query, status=status, reason=reason,
                    options=options, question=question, authorized=False, passages=passages,
                    use="Check the sources before you act. A match is not a permission.")

    def review(self, route, observations, at):
        from .decision import anchors, evaluate
        outcome = evaluate(self.decisions, route, observations, at)
        spec = self.decisions["routes"][route]
        pair = self.crossing(anchors(self, route))
        return dict(version=VERSION, **outcome, checks=dict(basis=spec["basis"], risk=spec["risk"]),
                    witness=pair, caution=self.quote(pair["shadow"] + "/words"))

    def audit(self):
        from .decision import anchors
        g = self.graph
        check(self.decisions["schema"] == "axioma.decisions.v1" and
              set(g["routes"]) == set(self.decisions["routes"]), "decision types")
        for uid in g["routes"]:
            check(self.crossing(anchors(self, uid))["shadow"], uid)
            check(self.decisions["routes"][uid]["companion"] in
                  [self.units[k].get("key") for k in g["routes"][uid]], "companion")
        for uid, u in self.units.items():
            if "sha256" in u:
                self.quote(uid)
            if "path" in u:
                check(u["path"] in self.files, uid)
            if "outlineFor" in u:
                target = self.units[u["outlineFor"]]
                check(target["path"] == u["path"] and target["start"] >= u["end"] and
                      b"\n" not in self.text(uid).strip() and b"\n" in self.text(target["id"]).strip(), uid)
        check(set(self.fields) == {x for x, u in self.units.items() if u.get("path") == "silentium.json"}, "fields")
        check(set(g["crossings"]) == {k for k,u in self.units.items() if u["kind"]=="crossing"}, "crossings")
        questions = set()
        for uid in g["crossings"]:
            item = self.crossing(uid)
            question = item["reflection"]
            check(isinstance(question, str) and question.endswith("?") and question not in questions, uid)
            questions.add(question)
            for side in ("node", "silentium"):
                check((f"cross_{side}", item[side]["unit"]) in self.outgoing[uid], uid)
                check((f"cross_from_{side}", uid) in self.outgoing[item[side]["unit"]], uid)
                check(self.units[item[side]["unit"]]["kind"] in (
                    ("node",) if side == "node" else ("silentium", "song", "shadow")), uid)
            check(self.units[item["silentium"]["unit"]].get("key") == self.units[uid].get("key"), uid)
        for solo in g["single_readings"]:
            self._span(solo)
        for k in range(1, 27):
            base = f"silentium/key-{k:02}"
            left, right, shade = g["pairs"][str(k)]
            check([left, right, shade] == [base + part for part in ("/song/1", "/song/2", "/shadow")], base)
            for song in (left, right):
                check(("song_shadow", shade) in self.outgoing[song]
                      and ("shadow_song", song) in self.outgoing[shade], song)
        for route, ids in g["routes"].items():
            self.route(route)
            check(len(set(ids)) == len(ids), "duplicate route step")
            check(set(ids) == {k for r, k in self.outgoing[route] if r == "route_step"}, route)
        seen, pending = set(), ["axioma"]
        while pending:
            uid = pending.pop()
            if uid not in seen:
                seen.add(uid)
                pending.extend(k for _, k in self.outgoing.get(uid, ()))
        check(len(seen) == len(self.units), f"unreachable {sorted(set(self.units) - seen)[:3]}")
        return dict(version=VERSION, files=len(self.files), units=len(seen), edges=len(g["edges"]),
                    nodes=sum(u["kind"] == "node" for u in self.units.values()), fields=len(self.fields),
                    pairs=len(g["pairs"]), crossings=len(g["crossings"]), routes=len(g["routes"]))
