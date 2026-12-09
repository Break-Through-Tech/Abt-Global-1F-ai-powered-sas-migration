"""Read-only views of what the agents wrote to disk: runs/, migrated/, the SAS programs and datasets.

Nothing here calls a model or runs code. Every path is built from validated identifiers, never from raw
request text, so a request cannot read outside these folders.
"""

import csv
import hashlib
import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from sas_agent import config

RUN_ID = re.compile(r"^\d{8}-\d{6}-[0-9a-f]{4}$")   # sas_agent.runs.new_run_id()
ATTEMPT = re.compile(r"^attempt-(\d+)$")
MAPPING_FILE = config.REPO_ROOT / "SAS_CSV_Mapping.txt"
SAS_CSV_DIR = config.REPO_ROOT / "data" / "Project_1" / "SAS Output CSV"


class NotFound(LookupError):
    """The requested run, program, attempt or file does not exist."""


@dataclass(frozen=True)
class Folders:
    runs: Path
    migrated: Path


def _read(path: Path) -> str | None:
    return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else None


def _json(path: Path):
    text = _read(path)
    if text is None:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return None


def program_ids() -> list[str]:
    return [p.id for p in config.PROGRAMS]


def check_program(program_id: str) -> config.SasProgram:
    try:
        return config.get_program(program_id)
    except KeyError:
        raise NotFound(f"Unknown program {program_id!r}") from None


# --- SAS_CSV_Mapping.txt ------------------------------------------------------------------------------
def mapping() -> dict:
    """{"titles": {program_id: title}, "datasets": {NAME: description}} from SAS_CSV_Mapping.txt."""
    titles, datasets = {}, {}
    for line in (_read(MAPPING_FILE) or "").splitlines():
        heading = re.match(r"^Program (\d+):\s*(.+)$", line)
        if heading:
            titles[f"program{heading.group(1)}"] = heading.group(2).strip()
        item = re.match(r"^-\s*([A-Z0-9_]+)\.csv:\s*(.+)$", line.strip())
        if item:
            datasets[item.group(1)] = item.group(2).strip()
    return {"titles": titles, "datasets": datasets}


# --- programs and migrated/ ---------------------------------------------------------------------------
def migrated_summary(folders: Folders, program_id: str) -> dict | None:
    folder = folders.migrated / program_id
    script = folder / f"{program_id}.py"
    if not script.is_file():
        return None
    provenance = _json(folder / "provenance.json") or {}
    expected = provenance.get("script_sha256")
    raw = script.read_bytes()
    # promote() hashes the code string, but write_text() turns \n into \r\n on Windows.
    actual = {hashlib.sha256(raw).hexdigest(), hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()}
    return {
        "provenance": provenance,
        "has_documentation": (folder / "documentation.md").is_file(),
        # A hand edit changes the hash; later programs receive this file as context (README 8.3).
        "hash_matches": expected is None or expected in actual,
    }


def programs(folders: Folders) -> list[dict]:
    meta = mapping()
    return [{
        "id": p.id,
        "title": meta["titles"].get(p.id, p.sas_file),
        "sas_file": p.sas_file,
        "outputs": [{"name": n, "description": meta["datasets"].get(n, "")} for n in p.outputs],
        "migrated": migrated_summary(folders, p.id),
    } for p in config.PROGRAMS]


def program_detail(folders: Folders, program_id: str) -> dict:
    program = check_program(program_id)
    folder = folders.migrated / program_id
    detail = next(p for p in programs(folders) if p["id"] == program_id)
    return {
        **detail,
        "sas_code": _read(program.path) or "",
        "python_code": _read(folder / f"{program_id}.py"),
        "analysis": _read(folder / "analysis.md"),
        "documentation": _read(folder / "documentation.md"),
    }


def macros() -> str:
    return _read(config.MACROS_FILE) or ""


# --- runs/ --------------------------------------------------------------------------------------------
def _run_dir(folders: Folders, run_id: str) -> Path:
    if not RUN_ID.match(run_id):
        raise NotFound(f"Not a run id: {run_id!r}")
    path = folders.runs / run_id
    if not path.is_dir():
        raise NotFound(f"No run {run_id}")
    return path


def _attempt_numbers(program_dir: Path) -> list[int]:
    if not program_dir.is_dir():
        return []
    found = (ATTEMPT.match(p.name) for p in program_dir.iterdir() if p.is_dir())
    return sorted(int(m.group(1)) for m in found if m)


def _validation_summary(validation: dict | None) -> dict | None:
    if not validation:
        return None
    comparison = validation.get("comparison") or {}
    exception = validation.get("exception") or None
    return {
        "next_state": validation.get("next_state"),
        "stage_reached": validation.get("stage_reached"),
        "rank": validation.get("rank"),
        "failing_checks": comparison.get("failing_checks"),
        "total_mismatches": comparison.get("total_mismatches"),
        "max_error": comparison.get("max_error"),
        "violations": len(validation.get("violations") or []),
        "exception_type": exception.get("type") if exception else None,
        "review_findings": len(validation.get("review") or []),
        "major_findings": sum(1 for f in validation.get("review") or [] if f.get("severity") == "major"),
    }


def _attempt_summary(attempt_dir: Path, number: int) -> dict:
    ai = attempt_dir / "ai"
    return {
        "attempt": number,
        "has_script": (ai / "script.py").is_file(),
        "has_repair_prompt": (ai / "repair_prompt.md").is_file(),
        "rejected_corrections": len(list(ai.glob("rejected_correction-*.md"))) if ai.is_dir() else 0,
        "based_on": _json(ai / "based_on.json"),
        "validation": _validation_summary(_json(ai / "validation.json")),
    }


def _program_status(program_dir: Path, attempts: list[dict], escalation: dict | None) -> str:
    """PASSED, ESCALATED, TRIAGED (fix loop still going or stopped early), BASELINE, or INCOMPLETE."""
    if escalation is not None:
        return "ESCALATED"
    validated = [a for a in attempts if a["validation"]]
    if validated:
        return "PASSED" if validated[-1]["validation"]["next_state"] == "PASSED" else "TRIAGED"
    if any(a["has_script"] for a in attempts):
        return "BASELINE"
    return "INCOMPLETE"


def _run_program(run_dir: Path, program_id: str) -> dict | None:
    program_dir = run_dir / program_id
    if not program_dir.is_dir():
        return None
    attempts = [_attempt_summary(program_dir / f"attempt-{n}", n) for n in _attempt_numbers(program_dir)]
    escalation = _json(program_dir / "escalation.json")
    return {
        "id": program_id,
        "status": _program_status(program_dir, attempts, escalation),
        "has_analysis": (program_dir / "analysis.md").is_file(),
        "attempts": attempts,
        "escalation": escalation,
    }


def _started_at(run_id: str) -> str | None:
    try:
        return datetime.strptime(run_id[:15], "%Y%m%d-%H%M%S").isoformat()
    except ValueError:
        return None


def runs(folders: Folders) -> list[dict]:
    if not folders.runs.is_dir():
        return []
    found = []
    for path in sorted(folders.runs.iterdir(), key=lambda p: p.name, reverse=True):
        if not (path.is_dir() and RUN_ID.match(path.name)):
            continue
        progs = [p for p in (_run_program(path, pid) for pid in program_ids()) if p]
        found.append({
            "id": path.name,
            "started_at": _started_at(path.name),
            "programs": [{"id": p["id"], "status": p["status"], "attempts": len(p["attempts"])} for p in progs],
            "has_specs": (path / "specs").is_dir(),
        })
    return found


def run_detail(folders: Folders, run_id: str) -> dict:
    run_dir = _run_dir(folders, run_id)
    return {
        "id": run_id,
        "started_at": _started_at(run_id),
        "programs": [p for p in (_run_program(run_dir, pid) for pid in program_ids()) if p],
        "has_specs": (run_dir / "specs").is_dir(),
    }


def analysis(folders: Folders, run_id: str, program_id: str) -> str:
    check_program(program_id)
    text = _read(_run_dir(folders, run_id) / program_id / "analysis.md")
    if text is None:
        raise NotFound("No analysis.md for this program in this run")
    return text


def _attempt_dir(folders: Folders, run_id: str, program_id: str, attempt: int) -> Path:
    check_program(program_id)
    path = _run_dir(folders, run_id) / program_id / f"attempt-{int(attempt)}"
    if not path.is_dir():
        raise NotFound(f"No attempt {attempt} of {program_id} in run {run_id}")
    return path


def attempt_detail(folders: Folders, run_id: str, program_id: str, attempt: int) -> dict:
    path = _attempt_dir(folders, run_id, program_id, attempt)
    ai, data = path / "ai", path / "data"
    outputs = data / "outputs"
    rejected = sorted(ai.glob("rejected_correction-*.md")) if ai.is_dir() else []
    previous = path.parent / f"attempt-{int(attempt) - 1}" / "ai" / "script.py"
    based_on = _json(ai / "based_on.json")
    base_script = None
    if based_on and isinstance(based_on.get("attempt"), int):
        base_script = _read(path.parent / f"attempt-{based_on['attempt']}" / "ai" / "script.py")
    return {
        **_attempt_summary(path, int(attempt)),
        "script": _read(ai / "script.py"),
        # The script this attempt repaired (or the previous one), for a diff in the UI.
        "base_script": base_script if base_script is not None else _read(previous),
        "validation_full": _json(ai / "validation.json"),
        "repair_prompt": _read(ai / "repair_prompt.md"),
        "rejected": [_read(p) for p in rejected],
        # Data zone (never sent to a model). Shown here to the person running the pipeline.
        "execution": {
            "stdout": _tail(_read(data / "stdout.txt")),
            "stderr": _tail(_read(data / "stderr.txt")),
            "exception": _json(data / "exception.json"),
        },
        "outputs": sorted(p.stem for p in outputs.glob("*.csv")) if outputs.is_dir() else [],
    }


def _tail(text: str | None, limit: int = 20000) -> str | None:
    if text is None or len(text) <= limit:
        return text
    return "…(truncated)…\n" + text[-limit:]


# --- datasets -----------------------------------------------------------------------------------------
def dataset_names() -> list[str]:
    return [name for p in config.PROGRAMS for name in p.outputs]


def _dataset_path(folders: Folders, name: str, run_id: str | None, program_id: str | None,
                  attempt: int | None) -> Path:
    if name not in dataset_names():
        raise NotFound(f"Unknown dataset {name!r}")
    if run_id is None:
        path = SAS_CSV_DIR / f"{name}.csv"
    else:
        if program_id is None or attempt is None:
            raise NotFound("A run's dataset needs program and attempt")
        path = _attempt_dir(folders, run_id, program_id, attempt) / "data" / "outputs" / f"{name}.csv"
    if not path.is_file():
        raise NotFound(f"No {name}.csv there")
    return path


def datasets() -> list[dict]:
    meta = mapping()
    out = []
    for p in config.PROGRAMS:
        for name in p.outputs:
            path = SAS_CSV_DIR / f"{name}.csv"
            out.append({"name": name, "program": p.id, "description": meta["datasets"].get(name, ""),
                        "size_bytes": path.stat().st_size if path.is_file() else None})
    return out


def dataset_preview(folders: Folders, name: str, *, offset: int = 0, limit: int = 100,
                    run_id: str | None = None, program_id: str | None = None, attempt: int | None = None) -> dict:
    """A page of rows of a CSV, as text, plus the total row count. Values are not converted."""
    path = _dataset_path(folders, name, run_id, program_id, attempt)
    offset, limit = max(0, offset), max(1, min(limit, 500))
    rows, total = [], 0
    with path.open(newline="", encoding="utf-8", errors="replace") as f:
        reader = csv.reader(f)
        columns = next(reader, [])
        for i, row in enumerate(reader):
            total += 1
            if offset <= i < offset + limit:
                rows.append(row)
    return {"name": name, "columns": columns, "rows": rows, "offset": offset, "total": total,
            "source": "sas" if run_id is None else "attempt"}
