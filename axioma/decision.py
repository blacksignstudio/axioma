"""Question matching and the replay of a dated record. Every rule is written out here."""
from functools import lru_cache
import re
from . import check, tokens


@lru_cache(maxsize=256)
def patterns(group):
    parts = []
    for phrase in group.lower().replace("'", " ").split("|"):
        atoms = [re.escape(x[:-1]) + "[a-z0-9]*" if x.endswith("*") else re.escape(x)
                 for x in phrase.split()]
        parts.append(" ".join(atoms))
    return re.compile(r"\b(?:" + "|".join(parts) + r")\b")


def match(group, text):
    found = patterns(group).search(text)
    return found[0] if found else ""


def anchors(lib, uid):
    spec = lib.decisions["routes"][uid]
    return next(cid for cid in lib.graph["routes"][uid] if lib.units[cid].get("key") == spec["key"])


def rank(lib, query):
    """Match a question to the decision types. Words shared with the texts are a secondary signal."""
    check(isinstance(query, str) and 1 <= len(query) <= 500, "query length")
    normal = " ".join(t for t in tokens(query) if t not in {"actually","really"})
    check(normal or any(c.isalpha() for c in query), "use a question or phrase")
    rules = lib.decisions
    blocked = match(rules["facts"], normal)
    if blocked or not normal:
        return "abstain", "outside_scope", [], [], None
    content = {t for t in normal.split() if len(t) >= 4} - set(rules["stop"].split())
    candidates, contrasts = [], set()
    for uid, spec in rules["routes"].items():
        signals = [v for group in spec["signals"] if (v := match(group, normal))]
        facets = [v for group in spec["facets"] if (v := match(group, normal))]
        pattern = [match(group, normal) for group in spec["pattern"]]
        joint = all(pattern) and len(set(pattern)) == 2
        # A contrast needs two independent cues. The object can split a phrasal verb.
        contrast = []
        if "contrast" in spec:
            role, gate = spec["contrast"]
            first = patterns(role).search(normal)
            if not first and uid == "route/delegation-and-continuation":
                first = re.search(r"\bhand(?:s|ed|ing)?(?: [a-z0-9]+){1,4} (?:over|off)\b", normal)
            if first:
                # The same words cannot supply both parts of the contrast.
                other = match(gate, normal[:first.start()] + " / " + normal[first.end():])
                if other:
                    contrast = [first[0], other]
                    contrasts.add(uid)
        paired = bool(contrast)
        cues = list(dict.fromkeys(signals + facets + (pattern if joint else []) + (contrast if paired else [])))
        if not signals and not joint and not paired and len(set(facets)) < 2:
            continue
        overlap = content.intersection(tokens(lib.units[uid.replace("route/", "case/")]["title"]))
        score = (7 if signals or joint or paired else 4) + min(2, len(cues)-1) + min(1,len(overlap)) + 2*joint
        if paired:
            score += 8
        candidates.append(dict(route=uid, name=spec["name"], focus=spec["focus"], note=spec["note"],
                               score=score, cues=cues))
    candidates.sort(key=lambda c: (-c["score"], c["route"]))
    options = candidates[:2]
    lexical = lib.search(query, 20, "crossings")
    def literal(cid, single=False):
        pair = lib.graph["crossings"][cid]
        words = set()
        for span in pair.values():
            part = set(tokens(lib.text(span["unit"])[span["start"]:span["end"]].decode()))
            if single:
                words = part
            else:
                words.update(part)
            overlap = len(content & words)
            if overlap >= 2 and overlap * 2 >= len(content):
                return True
        return False
    # A passage lookup can stand on its own. Two isolated words across
    # different texts cannot supply a missing interpretation of a question.
    exact = [h for h in lexical if literal(h["id"], single=not options)]
    if not options:
        question = "?" in query or normal.split()[0] in rules["interrogatives"].split()
        if exact and not question:
            return "abstain", "passage_overlap", [], exact, None
        return "abstain", "insufficient_support", [], [], None
    leader = options[0]
    split = len(options) == 2 and (leader["score"] - options[1]["score"] <= 1 or
                                   options[1]["score"] >= 7 and leader["score"] - options[1]["score"] <= 4)
    def best(item):
        uid = item["route"]
        steps = lib.graph["routes"][uid]
        spec = rules["routes"][uid]
        companion = next(cid for cid in steps if lib.units[cid].get("key") == spec["companion"])
        preferred = companion if uid not in contrasts and match(spec["highlight"], normal) else anchors(lib, uid)
        return next((h["id"] for h in exact if h["id"] in steps), preferred), companion
    front, companion = best(leader)
    chosen = [front]
    if split:
        alternate, _ = best(options[1])
        chosen.append(alternate if alternate != front else anchors(lib, options[1]["route"]))
    chosen.extend([anchors(lib, leader["route"]), companion])
    ranked = [h["id"] for h in lexical if h["id"] in lib.graph["routes"][leader["route"]]]
    chosen = dict.fromkeys(chosen + ranked + lib.graph["routes"][leader["route"]])
    weights = {h["id"]: h["score"] for h in lexical}
    passages = [dict(id=k, score=weights.get(k, 0.0)) for k in chosen]
    if split:
        question = f"What do you need to settle first, {leader['focus']} or {options[1]['focus']}?"
        return "clarify", "two_types", options, passages, question
    return "match", "type_signals", options, passages, rules["routes"][leader["route"]]["question"]


def decide(basis, risk):
    if "conflict" in (basis, risk):
        return "conflict"
    if risk == "yes":
        return "reconsider"
    if basis == "no":
        return "unsupported"
    return "ask" if "unknown" in (basis, risk) else "supported"


def evaluate(decisions, route, observations, at):
    """Replay one subject at one step. The caller supplies the whole record."""
    check(type(route) is str and route in decisions["routes"], "route")
    spec = decisions["routes"][route]
    def tick(n):
        return type(n) is int and 0 <= n <= 9007199254740991
    check(tick(at) and type(observations) is list and len(observations) <= 128, "history or time")
    known = {}
    required = {"id", "subject", "route", "check", "value", "source", "at"}
    subject = None
    for row in observations:
        check(type(row) is dict and required <= row.keys() <= required | {"until", "replaces"}, "record fields")
        key = row["id"]
        check(type(row["subject"]) is str and row["subject"].strip() and len(row["subject"]) <= 120
              and subject in (None,row["subject"]), "one subject per review")
        subject = row["subject"]
        check(type(key) is str and re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", key) and key not in known, "unique ID")
        check(row["route"] == route and row["check"] in ("basis", "risk")
              and type(row["value"]) is bool, "observation scope or value")
        check(type(row["source"]) is str and row["source"].strip() and len(row["source"]) <= 500, "source")
        check(tick(row["at"]) and ("until" not in row or tick(row["until"]) and row["until"] > row["at"]), "interval")
        changed = row.get("replaces", [])
        check(type(changed) is list and all(type(k) is str and k in known and
              known[k]["check"] == row["check"] and known[k]["at"] <= row["at"]
              for k in changed) and len(set(changed)) == len(changed), "revision chain")
        known[key] = row

    def replay(skip=None):
        """Sort the entries at this step. A skipped entry replaces nothing."""
        past = {k: row for k, row in known.items() if row["at"] <= at and k != skip}
        retired = {k for row in past.values() for k in row.get("replaces", [])}
        state, expired = {"basis": [], "risk": []}, []
        for k, row in past.items():
            if k in retired:
                continue
            if "until" in row and at >= row["until"]:
                expired.append(k)
            else:
                state[row["check"]].append(row)
        return state, retired, expired

    state, retired, expired = replay()
    future = [k for k, row in known.items() if row["at"] > at]
    def verdict(rows):
        values = {row["value"] for row in rows}
        if len(values) == 2:
            return "conflict"
        return "unknown" if not values else "yes" if True in values else "no"
    basis, risk = verdict(state["basis"]), verdict(state["risk"])
    status = decide(basis, risk)
    name = None
    if status == "conflict":
        name = "risk" if risk == "conflict" else "basis"
        advice = "Keep both entries. Get an independent check before you rely on either one."
    elif status == "reconsider":
        advice = spec["advice"]["reconsider"]
    elif status == "unsupported":
        advice = "The evidence does not support this decision. Revise it or find new evidence."
    elif status == "ask":
        advice = "Answer the open question before you rely on this decision."
        name = "basis" if basis == "unknown" else "risk"
    else:
        advice = spec["advice"]["supported"]
    branches = {}
    if name:
        for answer in ("yes", "no"):
            b, r = (answer, risk) if name == "basis" else (basis, answer)
            branches[answer] = {"status": decide(b, r), "basis": b, "risk": r}
    impacts = {}
    for k, row in known.items():
        if row["at"] <= at:
            rest = replay(k)[0]
            changed = decide(verdict(rest["basis"]), verdict(rest["risk"]))
            if changed != status:
                impacts[k] = changed
    return dict(route=route, subject=subject, at=at, status=status, basis=basis, risk=risk,
                question=spec[name] if name else None, pending=name, branches=branches, without=impacts,
                advice=advice, authorized=False, active=state, retired=sorted(retired),
                expired=expired, future=future)
