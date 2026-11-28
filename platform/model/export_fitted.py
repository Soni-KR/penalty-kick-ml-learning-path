"""Run with %run -i export_fitted.py AFTER Notebook 16 on Kaggle or Colab.

Reads the notebook's fitted final_model, X_all, X_test, test, TRAINING_CUTOFF.
Does not train, read test answers, or package competition rows.
"""
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd


REFERENCE = {
    "probabilities": "9a82f0dbd7f8fa7314aa81fae384020d64506fb0ce21f4bff6edfbfa5205b545",
    "normal": "4e2bb224249d3bd20fae2e5ff26121678f8d8b45257221ff8885289d5b672cfe",
    "expected50": "d1781e0bd65af74cbba416e7765e650f6c91509910776df133427d71ce9e05e5",
}


def export_fitted(model, train_features, test_features, ids, cutoff, destination):
    # Refuse a different fit or different row alignment, even if its score is close.
    probability = model.predict_proba(test_features)[:, 1]
    batch_cutoff = float(np.quantile(probability, 0.50))
    ordered = sorted(zip(map(int, ids), probability))
    if len(ordered) != 6000 or len(set(ids)) != len(ordered):
        raise ValueError("Expected the original 6,000 uniquely identified test kicks.")
    def signature(render):
        return sha256("\n".join(f"{i}:{render(p)}" for i, p in ordered).encode("ascii")).hexdigest()
    fingerprints = {
        "probabilities": signature(lambda p: f"{p:.8f}"),
        "normal": signature(lambda p: int(p >= cutoff)),
        "expected50": signature(lambda p: int(p >= batch_cutoff)),
    }
    if fingerprints != REFERENCE:
        raise ValueError("Fitted predictions differ from the archived run; no model was exported.")

    prep = model.named_steps["prepare"]
    num = prep.named_transformers_["numbers"]
    cat = prep.named_transformers_["categories"]
    num_names = list(prep.transformers_[0][2])
    cat_names = list(prep.transformers_[1][2])
    if (list(prep.transformers_[i][0] for i in (0, 1)) != ["numbers", "categories"]
            or not num_names or not cat_names or cat["encode"].drop is not None):
        raise ValueError("Unexpected preprocessing recipe.")
    fitted = model.named_steps["model"]
    if list(fitted.classes_) != [0, 1]:
        raise ValueError("Expected binary goal probabilities for classes [0, 1].")
    with TemporaryDirectory() as directory:
        path = Path(directory) / "trees.json"
        fitted.save_model(str(path), format="json")
        cb = json.loads(path.read_text(encoding="utf-8"))
    floats = {f["feature_index"]: f["flat_feature_index"] for f in cb["features_info"]["float_features"]}
    trees = []
    for tree in cb["oblivious_trees"]:
        splits = tree["splits"] or []
        if any(s["split_type"] != "FloatFeature" for s in splits):
            raise ValueError("This reader supports only numeric CatBoost tree splits.")
        if len(tree["leaf_values"]) != 2 ** len(splits):
            raise ValueError("Unexpected CatBoost tree layout.")
        trees.append({
            "splits": [[floats[s["float_feature_index"]], s["border"]] for s in splits],
            "leaves": tree["leaf_values"],
        })
    scale, (bias,) = cb["scale_and_bias"]
    use = model.named_steps["selection"].get_support(indices=True).tolist()
    raw_names = [key for key in train_features if key not in {"jersey_color", "referee_strictness"}]
    category_names = set(cat_names)
    # Synthetic checks, never copied from a real kick. IDs/decoys are not inputs.
    defaults = {key: (str(train_features[key].mode().iloc[0]) if key in category_names
                      else float(train_features[key].median())) for key in raw_names}
    probes = [
        defaults, dict.fromkeys(raw_names), {**defaults, "match_type": "Unseen category"},
        {**defaults, "minute_taken": 90, "match_type": "Final", "current_score_diff": -1,
         "pitch_condition": "Poor", "home_or_away": None, "crowd_behind_goal": None},
        {**defaults, "temperature": -1, "minute_taken": 121, "stadium_capacity": 125_000,
         "player_last5_scored_percent": 40, "strong_foot_usage": None},
    ]
    frame = pd.DataFrame(probes, columns=raw_names)
    for key in train_features:
        if key not in frame:
            frame[key] = np.nan
        elif key in category_names:
            frame[key] = frame[key].astype(object).where(frame[key].notna(), np.nan)
    checks = model.predict_proba(frame[train_features.columns])[:, 1]
    bundle = {
        "format": "penalty-kick-catboost-v1", "cutoff": float(cutoff),
        "historicalBatchCutoff": batch_cutoff,
        "versions": {k: version(k) for k in ("catboost", "scikit-learn", "numpy", "pandas")},
        "fingerprints": fingerprints, "defaults": defaults,
        "numbers": [{"name": k, "fill": float(v), "center": float(c), "scale": float(s)}
                    for k,v,c,s in zip(num_names, num["fill"].statistics_, num["scale"].center_,
                                       num["scale"].scale_, strict=True)],
        "categories": [{"name": k, "fill": str(f), "levels": list(map(str, lv))}
                       for k,f,lv in zip(cat_names, cat["fill"].statistics_,
                                          cat["encode"].categories_, strict=True)],
        "selected": use, "scale": scale, "bias": bias, "trees": trees,
        "checks": [{"row": row, "probability": float(p)} for row,p in zip(probes, checks)],
    }
    destination = Path(destination)
    payload = json.dumps(bundle, allow_nan=False, separators=(",", ":")).encode("utf-8")
    destination.write_bytes(payload)
    print(f"Saved {destination} ({len(payload):,} bytes); matched both archived submission "
          "decisions and all 6,000 probabilities (8 decimal places).")
    return destination


if __name__ == "__main__":
    needed = ("final_model", "X_all", "X_test", "test", "TRAINING_CUTOFF")
    if not all(name in globals() for name in needed):
        raise SystemExit("Run Notebook 16 top to bottom on Kaggle/Colab, then %run -i export_fitted.py")
    export_fitted(final_model, X_all, X_test, test["id"], TRAINING_CUTOFF, "penalty-model.json")
