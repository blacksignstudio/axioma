"""Command line."""
import argparse
import json
from pathlib import Path
import sys
from . import Axioma, VERSION
from .agent import serve


def run():
    cli = argparse.ArgumentParser(prog="axioma", description="Check decisions against dated evidence.")
    cli.add_argument("--version", action="version", version=VERSION)
    commands = cli.add_subparsers(dest="action", required=True)
    review = commands.add_parser("review", help="Check a decision. Reads a JSON request from standard input")
    source = review.add_mutually_exclusive_group()
    source.add_argument("--example", action="store_true", help="Use the included record of a service handover")
    source.add_argument("--input", type=Path, metavar="FILE", help="Read the JSON record from a file instead of stdin")
    review.add_argument("--at", type=int, help="Show the report at this step")
    p = commands.add_parser("context", help="Match a question to a decision type")
    p.add_argument("query")
    p.add_argument("--limit", type=int, default=2)
    commands.add_parser("types", help="List the eight decision types")
    p = commands.add_parser("search", help="Search the texts")
    p.add_argument("query")
    p.add_argument("--limit", type=int, default=5)
    p.add_argument("--scope", choices=("text", "crossings"), default="text")
    p = commands.add_parser("quote", help="Read exact text by ID")
    p.add_argument("unit")
    p.add_argument("--start", type=int, default=0)
    p.add_argument("--end", type=int)
    commands.add_parser("verify", help="Check a quotation. Reads JSON from standard input")
    commands.add_parser("route", help="Show one decision type with the passages behind it").add_argument("uid")
    commands.add_parser("crossing", help="Show one linked pair of passages").add_argument("uid")
    p = commands.add_parser("neighbors", help="List the links of a unit")
    p.add_argument("uid")
    p.add_argument("--relation")
    p.add_argument("--reverse", action="store_true")
    p.add_argument("--offset", type=int, default=0)
    p.add_argument("--limit", type=int, default=20)
    p = commands.add_parser("trace", help="Find a shortest path between two units")
    p.add_argument("source")
    p.add_argument("target")
    p.add_argument("--depth", type=int, default=4)
    p.add_argument("--mode", choices=("witness", "all"), default="witness")
    commands.add_parser("audit", help="Check every text, link and hash")
    commands.add_parser("mcp", help="Start the local MCP server")
    commands.add_parser("page", help="Build the browser version").add_argument("output", type=Path)
    args = vars(cli.parse_args())
    action = args.pop("action")
    axioma = Axioma()
    if action == "mcp":
        serve(axioma)
        return
    if action == "page":
        from .page import export
        export(axioma, args["output"])
        result = {"created": str(args["output"])}
    elif action == "types":
        result = {uid: {"name": t["name"], "example": t["example"]} for uid, t in axioma.decisions["routes"].items()}
    elif action == "review":
        if args["example"]:
            request = json.loads(axioma.files["examples/review.json"])
        elif args["input"] is not None:
            request = json.loads(args["input"].read_bytes())
        else:
            request = json.load(sys.stdin.buffer)
        if not isinstance(request, dict):
            raise ValueError("Expected a JSON object with route, observations and at")
        if args["at"] is not None:
            request["at"] = args["at"]
        result = axioma.review(**request)
    elif action == "verify":
        result = {"valid": axioma.verify(json.load(sys.stdin.buffer))}
    else:
        result = getattr(axioma, action)(**args)
    sys.stdout.buffer.write((json.dumps(result, ensure_ascii=False, indent=2) + "\n").encode())
    if action == "verify" and not result["valid"]:
        raise SystemExit(1)


if __name__ == "__main__":
    try:
        run()
    except (OSError, KeyError, ValueError, TypeError) as exc:
        sys.exit(f"axioma: {exc}")
