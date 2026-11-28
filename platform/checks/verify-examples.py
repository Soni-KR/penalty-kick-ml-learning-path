"""Check replay data against two local, *unlabeled* prediction exports; no ML packages."""

import argparse
import csv
import hashlib
import json
from math import isclose
from pathlib import Path
from statistics import median

PLATFORM = Path(__file__).resolve().parents[1]
EXPECTED_NAME = "learning_pipeline_expected50_experiment.csv"
EXPECTED_SHA = "8d255dfc0b57b763ca5a9170e7a6bfa61c5ea5c70b3a7ec0ce1473a546865e76"
PROBABILITY_NAME = "learning_pipeline_probabilities.csv"


def keyed_csv(path):
    indexed = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            key = int(row["id"])
            if key in indexed:
                raise ValueError(f"Duplicate id {key} in {path.name}")
            indexed[key] = row
    return indexed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("test_csv", type=Path, help="Competition test.csv (no labels)")
    parser.add_argument("original_export", type=Path, help="Folder containing the scored submission")
    parser.add_argument("rerun_export", type=Path, help="Folder from the independently executed Kaggle notebook")
    args = parser.parse_args()
    presets = json.loads((PLATFORM / "src" / "examples.json").read_text(encoding="utf-8"))
    test = keyed_csv(args.test_csv)
    original = keyed_csv(args.original_export / PROBABILITY_NAME)
    rerun = keyed_csv(args.rerun_export / PROBABILITY_NAME)
    batch = keyed_csv(args.original_export / EXPECTED_NAME)
    assert len(test) == 6000 and test.keys() == original.keys() == rerun.keys() == batch.keys()
    assert "is_scored" not in next(iter(test.values())), "Expected unlabeled inputs"
    for folder in [args.original_export, args.rerun_export]:
        assert hashlib.sha256((folder / EXPECTED_NAME).read_bytes()).hexdigest() == EXPECTED_SHA

    probabilities = [float(r["goal_probability"]) for r in original.values()]
    assert isclose(median(probabilities), presets["archiveCutoff"], abs_tol=1e-15, rel_tol=0)
    for key, row in original.items():
        p = float(row["goal_probability"])
        assert isclose(p, float(rerun[key]["goal_probability"]), abs_tol=1e-15, rel_tol=0)
        assert int(batch[key]["is_scored"]) == int(row["experiment_prediction"]) == (p >= presets["archiveCutoff"])
        assert int(rerun[key]["normal_prediction"]) == int(row["normal_prediction"]) == (p >= presets["trainingCutoff"])
    assert sum(int(r["is_scored"]) for r in batch.values()) == 3000

    for preset in presets["examples"]:
        key = preset["id"]
        source = test[key]
        assert preset["probability"] == float(original[key]["goal_probability"])
        facts = {item["label"]: item["value"] for item in preset["facts"]}
        assert facts == {
            "Match": source["match_type"],
            "Minute": source["minute_taken"] + "′",
            "Kicker · last 5 scored": source["player_last5_scored_percent"] + "%",
            "Keeper · last 5 saved": source["goalkeeper_last5_saved_percent"] + "%",
        }
    print(f"Verified {len(presets['examples'])} replays by id and {len(batch)} archived batch predictions.")


if __name__ == "__main__":
    main()
