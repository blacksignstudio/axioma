<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.svg">
    <img src="docs/banner-light.svg" alt="AXIOMA" width="100%">
  </picture>
</p>

<h1 align="center">Know which decisions still hold.</h1>

<p align="center">
  <a href="https://github.com/blacksignstudio/axioma/releases/download/v25.0.1/AXIOMA-25.0.1.html">Browser version</a> ·
  <a href="https://github.com/blacksignstudio/axioma/releases/download/v25.0.1/axioma-25.0.1.zip">Download</a> ·
  <a href="API.md">Developer guide</a> ·
  <a href="https://blacksign.studio/en/lab/axioma/">Project page</a>
</p>

AXIOMA checks a decision against a dated record of facts. You see what the decision relies on, why it holds or no longer holds, and what to find out next. Use it to hand over a service, return to a project after a break or explain an old decision to an auditor.

It runs on your own computer, with no account and no dependencies. Call it from Python, JavaScript, the command line or an MCP client, or open it in a browser.

<table>
<tr><td width="28%"><b>A clear status</b></td><td>Every review ends with one of five results: <code>supported</code>, <code>reconsider</code>, <code>unsupported</code>, <code>conflict</code> or <code>ask</code>. The rules are fixed, so the same record always gives the same result.</td></tr>
<tr><td><b>The facts that matter</b></td><td>The report names every entry whose removal would change the result.</td></tr>
<tr><td><b>The next question</b></td><td>When the status is <code>ask</code> or <code>conflict</code>, you get one question to settle and the outcome of each answer.</td></tr>
<tr><td><b>The full history</b></td><td>Go back to any step and see what was known at that point. Replaced and expired entries stay in the record.</td></tr>
<tr><td><b>Sources you can check</b></td><td>A built-in library of 438 texts and 26 Keys, connected by 34,355 links. Every quotation carries its ID, byte range and SHA-256.</td></tr>
<tr><td><b>Ready for agents</b></td><td>Nine read-only tools over MCP. Every report is plain JSON.</td></tr>
</table>

## Quick start

For the browser, [download AXIOMA-25.0.1.html](https://github.com/blacksignstudio/axioma/releases/download/v25.0.1/AXIOMA-25.0.1.html) and open the saved file. Select **Open the example** to step through a handover or **Check your decision** to enter your own facts.

For the command line, [download the ZIP](https://github.com/blacksignstudio/axioma/releases/download/v25.0.1/axioma-25.0.1.zip). Open a terminal in the download folder and run this command with Python 3.11 or newer. Leave the ZIP packed.

```sh
python axioma-25.0.1.zip review --example --at 3
```

Look for `"status": "conflict"` near the top. The manager and the deployment log disagree. Change `--at 3` to `--at 5` to see which question is still open. On macOS and Linux the command may be `python3`.

| Command | What it does |
| --- | --- |
| `python axioma-25.0.1.zip types` | Lists the eight decision types |
| `python axioma-25.0.1.zip context "The service has a new owner. Can they release it without my approval?"` | Finds the decision type for a question |
| `python axioma-25.0.1.zip review --example --at 5` | Checks the record after the temporary policy expires |
| `python axioma-25.0.1.zip search "change a rule"` | Searches the library |
| `python axioma-25.0.1.zip audit` | Checks every text, link and hash |
| `python axioma-25.0.1.zip mcp` | Starts the MCP server |

### Check your own record

In the browser, choose **Save request.json** before closing the tab. Each tab keeps one record per decision type until you reload it. Choose **New record in a new tab** to start a second one.

You can also save the [example record](https://raw.githubusercontent.com/blacksignstudio/axioma/v25.0.1/examples/review.json) as `request.json`. Keep it beside the ZIP and edit your copy using the [record format](API.md#the-record). Run this command in the same folder in PowerShell, Command Prompt or a Unix shell.

```sh
python axioma-25.0.1.zip review --input request.json
```

## Example: a service changes owner

A billing service has a new owner. Can they release it without the former owner’s approval? The record grows by one entry at a time.

| Step | What the record says | Status |
| ---: | --- | --- |
| 1 | Deploy log. Release 1 went out on the new owner’s approval alone. | `ask` |
| 2 | Engineering manager. The new owner approves every release. | `supported` |
| 3 | CI log. Release 2 was blocked until the former owner approved it. | `conflict` |
| 4 | Release policy. During the change freeze every release needs the former owner’s approval. This entry replaces the two before it. | `reconsider` |
| 5 | The change freeze is over and the policy entry has expired. | `ask` |

At step 3 the manager (B) and the CI log (C) disagree. This is the part of the report you act on:

```json
{
  "status": "conflict",
  "question": "Does the work still depend on the former owner’s approval?",
  "branches": {
    "yes": {"status": "reconsider", "basis": "yes", "risk": "yes"},
    "no": {"status": "supported", "basis": "yes", "risk": "no"}
  },
  "without": {"B": "reconsider", "C": "supported"},
  "advice": "Keep both entries. Get an independent check before you rely on either one."
}
```

`branches` shows the result of each answer. `without` shows what would change if one entry had never been recorded. Here either entry changes the result, so this is the question to settle before the next release.

At step 5 the replaced entries do not come back. AXIOMA asks for current evidence.

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
    <img src="docs/architecture-light.svg" alt="A question is matched to a decision type. The review replays your record against that type and returns a report. The library supplies the passages behind each check." width="100%">
  </picture>
</p>

1. `context` matches a question to one of eight decision types. If two types fit, it asks which one you mean. If none fits, it says so.
2. Each type has two checks. `basis` asks whether the evidence supports the decision. `risk` asks whether there is a reason to stop.
3. `review` replays the record up to the step you choose and applies the first rule that fits.

| Status | Rule |
| --- | --- |
| `conflict` | Current entries disagree on one of the checks. |
| `reconsider` | The risk is confirmed. |
| `unsupported` | The evidence speaks against the decision. |
| `ask` | One of the checks has no current answer. |
| `supported` | The basis is confirmed and the risk is ruled out. |

An entry can have an end date, and a newer entry can replace older ones. Repeating an entry does not settle a conflict. AXIOMA never edits your record and never approves an action.

## Decision types

| Type | Example |
| --- | --- |
| [Evidence](routes/evidence-and-correction.md) | Two reports give different numbers. Which one should we rely on? |
| [Access and approval](routes/authority-and-proportion.md) | Who may approve access to the customer database, and for how long? |
| [Disagreement](routes/alliance-and-conflict.md) | Two teams disagree on the design. How can they keep working together? |
| [Intent](routes/centre-and-motive.md) | The new version is smoother, but it no longer sounds like us. Should we keep it? |
| [Priorities and delivery](routes/choose-and-complete.md) | We promised two features and only one can ship today. Which should we finish first? |
| [Handover](routes/delegation-and-continuation.md) | The service has a new owner. Can they release it without my approval? |
| [Rules and processes](routes/living-order.md) | Our approval process slows every release and people work around it. Should the rule change? |
| [Workload](routes/resilience-and-return.md) | The team has worked overtime for two weeks. Can it keep this pace until launch? |

## Use it in your application

Unpack the ZIP and open the folder that contains `manifest.json`. Save the Python example as `first.py` or the JavaScript example as `first.mjs` there. Run `python first.py` or `node first.mjs`.

**Python**

```python
import json
from pathlib import Path
from axioma import Axioma

axioma = Axioma()
request = json.loads(Path("examples/review.json").read_bytes())
report = axioma.review(**request)

print(report["status"])    # conflict
print(report["question"])  # Does the work still depend on the former owner’s approval?
```

**JavaScript** (Node.js 22 or newer)

```js
import {readFile} from "node:fs/promises";
import {openAxioma} from "./js/node.mjs";

const axioma = await openAxioma();
const {route, observations, at} = JSON.parse(await readFile("examples/review.json", "utf8"));
const report = await axioma.review(route, observations, at);

console.log(report.status);    // conflict
console.log(report.question);  // Does the work still depend on the former owner’s approval?
```

**MCP client**

Replace the ZIP path with its absolute path on your machine. On Windows, use forward slashes after the drive letter so the path stays valid JSON.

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

## Documentation

| Document | Contents |
| --- | --- |
| [Developer guide](API.md) | All calls, the record format, search and quotations |
| [Guide for agents](AGENTS.md) | How an agent should read a report |
| [Decision types](routes/README.md) | The two checks of each type and the passages behind them |
| [Library](corpus/README.md) | 438 texts in 29 modules, [115 linked pairs](corpus/pairs.md) and [26 Keys](silentium/README.md) |
| [entry.json](entry.json) | Version and links to the graph, catalog and [file hashes](manifest.json) |

## Repository layout

| Path | Contents |
| --- | --- |
| `axioma/` | Python library, command line and MCP server |
| `js/` | JavaScript library for Node.js and browsers |
| `web/` | Browser version |
| `decisions.json` | Decision types, checks and matching rules |
| `graph.json` | 8,871 units and 34,355 typed links |
| `corpus/`, `silentium/`, `routes/` | The library as Markdown pages |
| `examples/`, `tests/` | Runnable examples and tests |

## Limits

- Matching works with English words. If a question is worded differently, choose the type yourself with `types`.
- AXIOMA works with the record you give it. It does not check whether an entry is true.
- A `supported` result is not a permission. The field `authorized` is always `false`.
- Nothing is stored between calls. Your application keeps the record, up to 128 entries on one subject per review.

## Tests

```sh
python -m unittest discover -s tests
node --test tests/axioma.test.mjs
```

The tests cover every combination of answers for all eight types, the quotations, the graph and the MCP server. They also run the examples on this page. GitHub Actions repeats them on Windows and Ubuntu.

## What comes next

Version 25.0.1 checks one decision at a time. The next step is a whole task. Work should be able to stop halfway, move to another machine and continue, with every earlier decision still explained. The [project page](https://blacksign.studio/en/lab/axioma/) describes how we test this.

## Check the download

Save [SHA256SUMS](https://github.com/blacksignstudio/axioma/releases/download/v25.0.1/SHA256SUMS) beside your download. In PowerShell, compare the hash with the line for the same filename. For the browser download, use `Get-FileHash AXIOMA-25.0.1.html`.

```powershell
Get-FileHash axioma-25.0.1.zip   # Windows
```

```sh
sha256sum --ignore-missing -c SHA256SUMS       # Linux
shasum -a 256 --ignore-missing -c SHA256SUMS   # macOS
```

## License

The code is under the [MIT License](LICENSE). The texts and data are under [CC0 1.0](LICENSES/CC0-1.0.txt). The Montserrat font is under the [SIL Open Font License 1.1](LICENSES/OFL-1.1.txt). See [NOTICE](NOTICE) for the scope of each license.
