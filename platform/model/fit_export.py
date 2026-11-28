"""Recover a missing fitted artifact with ONE final fit, e.g. in Kaggle.

Uses the trusted Notebook 16 source; reads train.csv and unlabeled test.csv only.
The already selected training cutoff is reused, not retuned.
"""
import argparse
import ast
from hashlib import sha256
import json
from pathlib import Path

from export_fitted import export_fitted


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--notebook", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists():
        parser.error("Destination already exists. Choose a new output file.")
    if not args.out.parent.is_dir() or not all((args.data / f).is_file() for f in ("train.csv", "test.csv")):
        parser.error("Check the data directory and the output parent directory.")
    cells = ["".join(c["source"]) for c in json.loads(args.notebook.read_text(encoding="utf-8"))["cells"]
             if c["cell_type"] == "code"]
    setup, final_fit = cells[0], cells[4]
    expected = ("790707c5ef734766bf2d63c740eecc3d29c70fc17f046f70e2e16e384e33908a",
                "8e58416d54cd957e6954f8f042e83a528030c44b42785a86509eb6166cb5b15d")
    if tuple(sha256(s.encode()).hexdigest() for s in (setup, final_fit)) != expected:
        parser.error("Notebook 16 recipe has changed; review before exporting.")
    state = {"__name__": "__main__", "data_path": str(args.data.resolve())}
    setup = setup.replace('DATA_DIR = "../data"', "DATA_DIR = data_path")
    exec(compile(setup, str(args.notebook), "exec"), state)
    # End immediately after final_model.fit(...); do not execute display/export cells.
    body = ast.parse(final_fit).body
    last = next(i for i, node in enumerate(body) if isinstance(node, ast.Expr)
                and ast.unparse(node.value).startswith("final_model.fit("))
    exec(compile(ast.Module(body=body[:last+1], type_ignores=[]), str(args.notebook), "exec"), state)
    export_fitted(state["final_model"], state["X_all"], state["X_test"], state["test"]["id"],
                  0.47000000000000003, args.out)


if __name__ == "__main__":
    main()
