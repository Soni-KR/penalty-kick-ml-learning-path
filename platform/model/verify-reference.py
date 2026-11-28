"""Verify the actual browser reader on every archived probability, without fitting."""
import argparse
import csv
import json
from pathlib import Path
import subprocess


def indexed(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != 6000 or len({r["id"] for r in rows}) != 6000:
        raise ValueError(f"{path}: expected 6,000 unique IDs")
    return {r["id"]: r for r in rows}


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("model", type=Path)
parser.add_argument("test_csv", type=Path)
parser.add_argument("probabilities_csv", type=Path)
args = parser.parse_args()
test, reference = indexed(args.test_csv), indexed(args.probabilities_csv)
if set(test) != set(reference):
    raise ValueError("Reference IDs do not match test.csv.")
if any("is_scored" in r for r in test.values()):
    raise ValueError("Supply the UNLABELED test file, not an answers file.")
payload = [{"row": {k: v if v != "" else None for k, v in r.items()},
            "probability": float(reference[i]["goal_probability"]),
            "normal": int(reference[i]["normal_prediction"]),
            "expected50": int(reference[i]["experiment_prediction"])} for i, r in test.items()]
runner = Path(__file__).with_name("verify-browser.mjs")
subprocess.run(["node", str(runner), str(args.model.resolve())], check=True,
               input=json.dumps(payload), text=True)
