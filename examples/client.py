"""A minimal MCP client. It starts the local server and reviews the handover of a service.

Run with python -B examples/client.py from the unpacked directory.
"""
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def expect(ok, message):
    if not ok:
        raise ValueError(message)


def run(child):
    counter = 0

    def request(method, params, notify=False):
        nonlocal counter
        message = dict(jsonrpc="2.0", method=method, params=params)
        if not notify:
            counter += 1
            message["id"] = counter
        child.stdin.write((json.dumps(message) + "\n").encode())
        child.stdin.flush()
        if notify:
            return None
        response = json.loads(child.stdout.readline())
        expect(response.get("id") == counter and "result" in response, "Unexpected response")
        return response["result"]

    def tool(name, **arguments):
        reply = request("tools/call", dict(name=name, arguments=arguments))
        expect(not reply.get("isError"), f"Tool failed: {name}")
        return reply["structuredContent"]

    protocol = "2025-11-25"
    hello = request("initialize", dict(protocolVersion=protocol, capabilities={},
                                      clientInfo=dict(name="example-client", version="1")))
    expect(hello["protocolVersion"] == protocol, "Protocol mismatch")
    request("notifications/initialized", {}, notify=True)
    names = {t["name"] for t in request("tools/list", {})["tools"]}
    expect({"context", "review", "verify"} <= names, "Missing tools")

    found = tool("context", query="The service has a new owner. Can they release it without my approval?")
    expect(found["status"] == "match", "No single decision type")
    route = found["options"][0]["route"]
    print(found["options"][0]["name"], "|", route)

    case = json.loads((ROOT / "examples/review.json").read_bytes())
    expect(route == case["route"], "The record belongs to another decision type")
    for at, expected in enumerate(["ask", "supported", "conflict", "reconsider", "ask"], 1):
        # The client keeps the record and sends only what is known at this step.
        known = [o for o in case["observations"] if o["at"] <= at]
        report = tool("review", route=route, observations=known, at=at)
        expect(report["status"] == expected and not report["authorized"], "Review mismatch")
        print(at, report["status"], "|", report["question"] or report["advice"])
        if report["status"] != "conflict":
            continue
        expect(tool("verify", receipt=report["caution"])["result"], "The quotation does not match its source")
        for answer in ("yes", "no"):
            # Try both answers without adding them to the record.
            trial = dict(id="trial", subject=known[0]["subject"], route=route, check=report["pending"],
                         at=4, source="Trial answer", value=answer == "yes", replaces=["B", "C"])
            outcome = tool("review", route=route, observations=known + [trial], at=4)
            expect(outcome["status"] == report["branches"][answer]["status"], "Branch mismatch")
            print("  if", answer, "->", outcome["status"])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    with subprocess.Popen([sys.executable, "-B", str(ROOT / "agent_stdio.py")], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, cwd=ROOT) as server:
        try:
            run(server)
        finally:
            server.stdin.close()
            server.wait(timeout=10)
        expect(server.returncode == 0, "The server stopped with an error")
