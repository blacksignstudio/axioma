# Developer guide

AXIOMA reviews decisions and quotes sources from a fixed library. The Python and JavaScript versions have the same calls and return the same JSON. Run the commands below in the folder that contains `manifest.json`. No package installation is needed.

- [Calls](#calls)
- [Review a decision](#review-a-decision)
- [Match a question](#match-a-question)
- [Search and quote](#search-and-quote)
- [Work with the graph](#work-with-the-graph)
- [MCP server](#mcp-server)
- [Download files one by one](#download-files-one-by-one)

## Calls

In Python, create `Axioma()` from the `axioma` package. In JavaScript, call `await openAxioma()` from `js/node.mjs`. Both open the folder they are in, or a path that you pass. All file hashes are checked when the library opens.

| Call | Result |
| --- | --- |
| `review(route, observations, at)` | The state of one decision at one step. |
| `context(query, limit)` | The decision type for a question, with passages. |
| `route(uid)` | One decision type, its two checks and the linked passages behind it. |
| `search(query, limit, scope)` | IDs and scores. The scope is `text` or `crossings`. |
| `quote(unit, start, end)` | Exact text with its ID, byte range, SHA-256 and address. |
| `verify(receipt)` | `True` if a quotation matches this version. |
| `crossing(uid)` | One linked pair of passages with its question. |
| `neighbors(uid, relation, reverse, offset, limit)` | The typed links of one unit. |
| `trace(source, target, depth, mode)` | A shortest directed path between two units. |

In JavaScript, `search`, `neighbors` and `trace` return at once and the other calls return a promise. `neighbors` takes its options as one object, for example `{relation: "key_text", limit: 5}`. Python also has `audit()`, which checks every text, link and hash.

The same calls work on the command line. `python -m axioma --help` lists them.

```sh
python -m axioma types
python -m axioma route route/evidence-and-correction
python -m axioma search "change a rule" --limit 3
python -m axioma quote silentium/key-25/thought-right/words --start 956 --end 1022
python -m axioma neighbors silentium/key-25 --relation key_text
```

## Review a decision

A request has three fields. `route` is the ID of a decision type, `observations` is the record and `at` is the step to look at. The [example request](examples/review.json) follows the handover of a service.

```python
import json
from pathlib import Path
from axioma import Axioma

axioma = Axioma()
request = json.loads(Path("examples/review.json").read_bytes())

report = axioma.review(**request)
assert report["status"] == "conflict"
assert report["without"] == {"B": "reconsider", "C": "supported"}

later = axioma.review(**dict(request, at=5))
assert later["status"] == "ask"
assert later["expired"] == ["D"]
```

```js
import {readFile} from "node:fs/promises";
import {openAxioma} from "./js/node.mjs";

const axioma = await openAxioma();
const {route, observations, at} = JSON.parse(await readFile("examples/review.json", "utf8"));
const report = await axioma.review(route, observations, at);
console.log(report.status, report.branches, report.without);
```

To read a record from a file, use `--input`. The second command overrides the step in the file. To edit the example, save a copy under a new name and pass that path instead. AXIOMA checks the original file against the manifest every time it opens.

```sh
python -m axioma review --input examples/review.json
python -m axioma review --input examples/review.json --at 5
```

With no file or `--example`, `review` reads a JSON request from standard input.

### The record

A review covers one subject, one decision type and up to 128 entries. Your application keeps the record and sends it with every call.

| Field | Meaning |
| --- | --- |
| `id` | Unique in this record. 1 to 64 ASCII letters, digits, dots, underscores or hyphens. |
| `subject` | What the decision is about, up to 120 characters. The same in every entry. |
| `route` | The ID of the decision type. The same in every entry. |
| `check` | `basis` or `risk`. |
| `value` | `true` or `false`, the answer to that check. |
| `source` | Where the answer comes from, up to 500 characters. |
| `at` | The step or time from which the entry counts. A whole number from 0 to 2^53 − 1. |
| `until` | Optional. The entry stops counting at this step. |
| `replaces` | Optional. IDs of earlier entries on the same check that this one replaces. |

You choose the unit of time. Step numbers, days and Unix seconds all work if every entry uses the same unit. AXIOMA does not read the meaning of `source`. The answer is in `value`.

A replaced entry stays out for good, even after its replacement expires. Without `replaces`, a newer entry does not override an older one, and different answers count as a conflict.

### The report

| Field | Meaning |
| --- | --- |
| `status` | `supported`, `reconsider`, `unsupported`, `conflict` or `ask`. |
| `basis`, `risk` | The state of each check. `yes`, `no`, `unknown` or `conflict`. |
| `question`, `pending` | The question to settle and the check it belongs to. `null` unless the status is `ask` or `conflict`. |
| `branches` | The result for each answer to the open question. |
| `without` | Entries whose removal changes the status, each with the new status. |
| `advice` | One practical next step. |
| `active`, `retired`, `expired`, `future` | Entries that count now, were replaced, have ended or have not started. |
| `checks` | The two questions of this decision type. |
| `witness`, `caution` | The linked passages behind the checks. |
| `authorized` | Always `false`. A report is not a permission. |

To reproduce a result in `without`, remove that entry and delete its ID from any later `replaces` lists. Replay the remaining entries at the same step. An earlier entry can count again if it is still in date and no other entry replaces it.

The first rule that fits sets the status.

1. The entries for one of the checks disagree. The status is `conflict`.
2. The risk is confirmed. The status is `reconsider`.
3. The basis is denied. The status is `unsupported`.
4. One of the checks has no current answer. The status is `ask`.
5. The basis is confirmed and the risk is ruled out. The status is `supported`.

Call `review` with an empty record to get the two questions first. The [tests](tests/test_decision.py) go through all combinations for all eight types.

## Match a question

`context` takes a question in English, up to 500 characters. Read `status` first.

| Status | Meaning |
| --- | --- |
| `match` | Use `options[0].route` for the suggested type. `question` gives its first check. |
| `clarify` | Two types fit. `question` asks which one you mean. |
| `abstain` | No type selected. `options` is empty and `question` is null. A phrase may still bring up related passages. |

```sh
python -m axioma context "Two reports give different numbers. Which one should we rely on?"
python -m axioma context "former measure memory"
```

Each option lists the words that matched in `cues`. The score ranks candidates by the strength of the matching rules. The vocabulary is in [decisions.json](decisions.json). The second command returns `abstain` with reason `passage_overlap`. You can still read the quotations in `passages`.

If the match is wrong, choose the type yourself. `python -m axioma types` lists all eight.

## Search and quote

`search` ranks passages with BM25 (k1 = 1.2, b = 0.75). It compares English words without case and counts each query word once. Synonyms are not expanded. `limit` is 5 by default and 20 at most.

`quote` returns the exact text of a unit. `start` and `end` count UTF-8 bytes, and `end` is not included. A range that cuts a character in half is refused.

```python
from axioma import Axioma

axioma = Axioma()
hit = axioma.search("change a rule", limit=1)[0]
quotation = axioma.quote(hit["id"])

assert axioma.verify(quotation)
assert not axioma.verify(dict(quotation, text="edited"))
```

A quotation has the fields `version`, `unit`, `start`, `end`, `text`, `sha256` and `url`. If any field changes, `verify` returns `False`. The command `python -m axioma verify` reads one quotation as JSON from standard input and ends with exit code 1 if it does not match. A match proves the wording. It says nothing about whether the text is right.

## Work with the graph

[graph.json](graph.json) holds `units` and `edges`. An edge is `[source, relation, target]`, where both ends are positions in `units`. Use the string IDs in your own data. Positions can change between versions.

| Prefix | Contents |
| --- | --- |
| `node/`, `work/`, `module/` | 438 texts in 29 modules, split into addressable sections |
| `silentium/` | 26 Keys. Each has two Songs, a reflection, an action and a Shadow. |
| `crossing/` | 115 linked pairs. Each connects a section of a text with a passage from the Keys. |
| `route/` | Eight decision types, each with an ordered list of pairs |

To read a unit without the library, follow these steps.

1. For `kind` `node`, take the bytes from `start` to `end` of the file in `path`. For a field in `silentium.json`, parse the JSON and encode the string as UTF-8.
2. Compare the SHA-256 of those bytes with `sha256` of the unit.
3. For a linked pair, count the bytes in `graph.crossings` from the start of **that unit**. Compare the hash of the slice with `span_sha256`. Both ranges exclude the final offset.

```python
import json
from hashlib import sha256
from pathlib import Path

graph = json.loads(Path("graph.json").read_bytes())
units = {u["id"]: u for u in graph["units"]}
span = graph["crossings"]["crossing/bridge-agreement-with-difference"]["node"]
unit = units[span["unit"]]
section = Path(unit["path"]).read_bytes()[unit["start"]:unit["end"]]
assert sha256(section).hexdigest() == unit["sha256"]
excerpt = section[span["start"]:span["end"]]
assert sha256(excerpt).hexdigest() == span["span_sha256"]
```

Sections can overlap, because a chapter contains its own sections. An entry in a table of contents has the field `outlineFor`, which points to the full section.

`trace` uses breadth-first search and stops at `depth`, which is 4 by default and 8 at most. The mode `witness` goes only through linked passages. The mode `all` may use any link. The [list of links](corpus/connections.md) shows the 602 links between sections of the texts.

## MCP server

The server speaks MCP 2025-11-25 over standard input and output. It has no network access and writes no files. This is the usual client configuration.

```json
{
  "mcpServers": {
    "axioma": {
      "command": "python",
      "args": ["-B", "/path/to/axioma-25.0.1.zip", "mcp"]
    }
  }
}
```

If you unpacked the ZIP, use the absolute path to [agent_stdio.py](agent_stdio.py) in place of the ZIP and leave out `mcp`. The nine tools are `review`, `context`, `route`, `search`, `quote`, `verify`, `crossing`, `neighbors` and `trace`. `tools/list` returns the schema of each one. `limit` is 20 at most in every tool and 5 at most in `context`.

A result comes as structured content and as the same JSON in text form. Lists and booleans are in the field `result`. The [example client](examples/client.py) starts the server, finds the decision type and reviews the example step by step.

```sh
python -B examples/client.py
```

## Download files one by one

A program can start from one address, [entry.json](https://raw.githubusercontent.com/blacksignstudio/axioma/v25.0.1/entry.json). It gives the version, the counts and the addresses of `manifest.json`, `catalog.json`, the graph and the decision types.

`manifest.json` lists every file in the ZIP except the manifest itself. Each entry gives the address, size, SHA-256, license and source. Check the size and the hash before you use a file. The hashes detect damage. To confirm where the files come from, compare them with an independent copy.

`entry.json` also contains the size and hash of the browser version. `python -m axioma page AXIOMA-25.0.1.html` builds the same file from the source.
