"""A small, fake runs/ and migrated/ tree in the layout the agents write, for the web interface's tests.

    python -c "from tests.webapp_fixtures import build; build('demo')"   # to look at the UI without a model

Run 1 is a fix loop: program0 passes at attempt 2; program1 escalates after three attempts.
Run 2 is a baseline run of program0. No real data values are used.
"""

import hashlib
import json
from pathlib import Path

RUN_FIX = "20261120-101500-a1b2"
RUN_BASE = "20261118-090000-c3d4"

SCRIPT_1 = '''import os
import pandas as pd

INPUT = os.environ["SAS_INPUT_DIR"]
OUTPUT = os.environ["SAS_OUTPUT_DIR"]


def load_all_data():
    return pd.read_csv(os.path.join(INPUT, "alldata_2025jul.csv"), dtype={"PROVIDER_ID": str})


def main():
    df = load_all_data()
    df.to_csv(os.path.join(OUTPUT, "STD_DATA_2025JUL_ANALYSIS.CSV"), index=False)


if __name__ == "__main__":
    main()
'''
SCRIPT_2 = SCRIPT_1.replace("ANALYSIS.CSV", "ANALYSIS.csv").replace(
    "def main():", "def standardize(df):\n    return df\n\n\ndef main():").replace(
    "    df = load_all_data()\n", "    df = standardize(load_all_data())\n")


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _validation(program_id: str, passed: bool, *, stage="compare", checks=(), exception=None, review=()):
    mismatches = sum(c["mismatch_count"] for c in checks)
    max_error = max((c["max_error"] or 0 for c in checks), default=0.0)
    comparison = None if stage != "compare" else {
        "program_id": program_id, "passed": passed, "failing_checks": len(checks),
        "total_mismatches": mismatches, "max_error": max_error if checks else None, "checks": list(checks)}
    stages = ["static_check", "execute", "compare"]
    return {
        "program_id": program_id,
        "next_state": "PASSED" if passed else "TRIAGED",
        "events": ["STATIC_PASS", "EXEC_OK" if not exception else "EXEC_ERROR", "COMPARED_DONE", "REVIEW_DONE",
                   "ALL_PASS" if passed else "FAIL"],
        "stage_reached": stage,
        "rank": [-stages.index(stage), len(checks) if stage == "compare" else 1, mismatches, max_error],
        "violations": [],
        "exception": exception,
        "comparison": comparison,
        "review": list(review),
        "fix_request": None if passed else "The script ran, but these checks against the SAS outputs failed.",
    }


def build(root: str | Path) -> tuple[Path, Path]:
    """Write the fake tree under root; return (runs_dir, migrated_dir)."""
    root = Path(root)
    runs, migrated = root / "runs", root / "migrated"

    # --- run 1: fix loop ---------------------------------------------------------------------------
    p0 = runs / RUN_FIX / "program0"
    _write(runs / RUN_FIX / "inputs" / "alldata_2025jul.csv", "PROVIDER_ID,MORT_30_AMI\n000001,0.1\n")
    _write(p0 / "analysis.md", "## 1. Purpose\nStandardizes each measure to a Z-score.\n\n## 5. Translation risks\n- `PROC STANDARD` uses the sample standard deviation.\n")
    _write(p0 / "attempt-1/ai/script.py", SCRIPT_1)
    _write(p0 / "attempt-1/ai/validation.json", json.dumps(_validation("program0", False, checks=[
        {"dataset": "STD_DATA_2025JUL_ANALYSIS", "column": "", "check": "file_missing", "mismatch_count": 0,
         "max_error": None, "detail": "found STD_DATA_2025JUL_ANALYSIS.CSV"}])))
    _write(p0 / "attempt-2/ai/script.py", SCRIPT_2)
    _write(p0 / "attempt-2/ai/repair_prompt.md", "## What to change\nWrite the output file with a lowercase `.csv` extension.\n")
    _write(p0 / "attempt-2/ai/based_on.json", json.dumps({"attempt": 1, "rank": [-2, 1, 0, 0.0]}))
    _write(p0 / "attempt-2/ai/validation.json", json.dumps(_validation("program0", True)))
    _write(p0 / "attempt-2/data/outputs/STD_DATA_2025JUL_ANALYSIS.csv", "PROVIDER_ID,std_MORT_30_AMI\n000001,0.5\n000002,-0.5\n")
    _write(p0 / "attempt-2/data/stdout.txt", "")

    p1 = runs / RUN_FIX / "program1"
    _write(p1 / "analysis.md", "## 1. Purpose\nAverages measures into five group scores.\n")
    for n in (1, 2, 3):
        _write(p1 / f"attempt-{n}/ai/script.py", f"# attempt {n}\nprint('group scores')\n")
        if n > 1:
            _write(p1 / f"attempt-{n}/ai/repair_prompt.md", "Use the SAS weighting when averaging.")
            _write(p1 / f"attempt-{n}/ai/based_on.json", json.dumps({"attempt": 1, "rank": [0, 2, 40, 0.3]}))
    _write(p1 / "attempt-1/ai/validation.json", json.dumps(_validation("program1", False, checks=[
        {"dataset": "OUTCOME_MORTALITY", "column": "grp_score", "check": "values", "mismatch_count": 40,
         "max_error": 0.3, "detail": ""},
        {"dataset": "PTEXP", "column": "", "check": "row_count", "mismatch_count": 0, "max_error": None,
         "detail": "4566 rows, SAS has 4570"}],
        review=[{"kind": "cause", "severity": "major", "python_lines": "L12-14", "sas_lines": "macros L120",
                 "problem": "Averages over all measures instead of the reported ones.",
                 "what_to_check": "How %grp_score counts measures."}])))
    _write(p1 / "attempt-2/ai/validation.json", json.dumps(_validation(
        "program1", False, stage="execute", exception={"type": "KeyError", "line": 2, "source": "print('group scores')"})))
    _write(p1 / "attempt-2/data/stderr.txt", "Traceback (most recent call last):\nKeyError: 'grp'\n")
    _write(p1 / "attempt-2/data/exception.json", json.dumps({"type": "KeyError", "line": 2, "message": "KeyError: 'grp'"}))
    _write(p1 / "attempt-3/ai/validation.json", json.dumps(_validation("program1", False, checks=[
        {"dataset": "OUTCOME_MORTALITY", "column": "grp_score", "check": "values", "mismatch_count": 40,
         "max_error": 0.3, "detail": ""}])))
    _write(p1 / "escalation.json", json.dumps({"reason": "LIMIT", "best_attempt": 1, "corrections": 2, "attempts": [
        {"attempt": 1, "rank": [0, 2, 40, 0.3], "improved": True},
        {"attempt": 2, "rank": [-1, 1, 0, 0.0], "improved": False},
        {"attempt": 3, "rank": [0, 1, 40, 0.3], "improved": False}]}))

    # --- run 2: baseline ---------------------------------------------------------------------------
    b0 = runs / RUN_BASE / "program0"
    _write(b0 / "analysis.md", "## 1. Purpose\nBaseline analysis.\n")
    _write(b0 / "attempt-1/ai/script.py", SCRIPT_1)

    # --- migrated/program0 -------------------------------------------------------------------------
    m0 = migrated / "program0"
    _write(m0 / "program0.py", SCRIPT_2)
    _write(m0 / "analysis.md", "## 1. Purpose\nStandardizes each measure to a Z-score.\n")
    _write(m0 / "provenance.json", json.dumps({
        "run_id": RUN_FIX, "program_id": "program0", "attempt": 2, "model": "google_genai:gemini-3.8-flash",
        "promoted_at": "2026-11-20T10:31:02+00:00",
        "prompt_files_sha256": {"system.md": "0" * 64},
        "validation": {"next_state": "PASSED", "rank": [-2, 0, 0, 0.0]},
        "script_sha256": hashlib.sha256(SCRIPT_2.encode()).hexdigest(),
    }, indent=2))
    return runs, migrated


if __name__ == "__main__":
    import sys
    print(build(sys.argv[1] if len(sys.argv) > 1 else "demo"))
