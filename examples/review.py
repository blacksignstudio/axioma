"""Replay the handover of a service step by step. Run with python examples/review.py."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from axioma import Axioma

axioma = Axioma()
request = json.loads((ROOT / "examples/review.json").read_bytes())
sys.stdout.reconfigure(encoding="utf-8")
for step in range(1, 6):
    report = axioma.review(**dict(request, at=step))
    print(step, report["status"], "|", report["question"] or report["advice"])
