"""The web interface's API (webapp/): reads the run records, and starts the agents' CLI as a job."""

import sys
import time

import pytest
from fastapi.testclient import TestClient

from tests.webapp_fixtures import RUN_BASE, RUN_FIX, build
from webapp.app import create_app
from webapp.jobs import Job, JobManager


@pytest.fixture
def client(tmp_path):
    runs, migrated = build(tmp_path)
    return TestClient(create_app(runs_dir=runs, migrated_dir=migrated, frontend=None))


def test_status_never_returns_the_key(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "secret-value")
    body = client.get("/api/status").json()
    assert body["api_key_configured"] is True
    assert "secret-value" not in str(body)


def test_status_treats_the_template_placeholder_as_no_key(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "your-key-here")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert client.get("/api/status").json()["api_key_configured"] is False


def test_programs_show_migration_state(client):
    programs = {p["id"]: p for p in client.get("/api/programs").json()}
    assert list(programs) == ["program0", "program1", "program2"]
    assert programs["program0"]["migrated"]["provenance"]["attempt"] == 2
    assert programs["program0"]["migrated"]["hash_matches"] is True
    assert programs["program1"]["migrated"] is None
    assert programs["program0"]["title"] == "Data and Measure Standardization"
    assert programs["program2"]["outputs"][0]["name"] == "STAR_2025JUL"
    assert programs["program2"]["outputs"][0]["description"]


def test_program_detail_has_sas_and_python(client):
    body = client.get("/api/programs/program0").json()
    assert "%include" in body["sas_code"].lower() or "data " in body["sas_code"].lower()
    assert "def main" in body["python_code"]
    assert client.get("/api/programs/program9").status_code == 404


def test_hand_edit_is_detected(client, tmp_path):
    script = tmp_path / "migrated" / "program0" / "program0.py"
    script.write_text(script.read_text() + "# edited\n")
    assert client.get("/api/programs/program0").json()["migrated"]["hash_matches"] is False


def test_runs_newest_first_with_statuses(client):
    runs = client.get("/api/runs").json()
    assert [r["id"] for r in runs] == [RUN_FIX, RUN_BASE]
    fix = {p["id"]: p for p in runs[0]["programs"]}
    assert fix["program0"] == {"id": "program0", "status": "PASSED", "attempts": 2}
    assert fix["program1"]["status"] == "ESCALATED"
    assert runs[1]["programs"][0]["status"] == "BASELINE"


def test_run_detail_and_attempts(client):
    run = client.get(f"/api/runs/{RUN_FIX}").json()
    p1 = next(p for p in run["programs"] if p["id"] == "program1")
    assert p1["escalation"]["best_attempt"] == 1
    assert [a["validation"]["stage_reached"] for a in p1["attempts"]] == ["compare", "execute", "compare"]
    assert p1["attempts"][0]["validation"]["major_findings"] == 1

    attempt = client.get(f"/api/runs/{RUN_FIX}/program0/attempts/2").json()
    assert attempt["based_on"]["attempt"] == 1
    assert ".CSV" in attempt["base_script"] and ".csv" in attempt["script"]
    assert attempt["validation_full"]["next_state"] == "PASSED"
    assert attempt["outputs"] == ["STD_DATA_2025JUL_ANALYSIS"]

    crashed = client.get(f"/api/runs/{RUN_FIX}/program1/attempts/2").json()
    assert crashed["execution"]["exception"]["type"] == "KeyError"


def test_analysis(client):
    assert "Z-score" in client.get(f"/api/runs/{RUN_FIX}/program0/analysis").json()["analysis"]
    assert client.get(f"/api/runs/{RUN_FIX}/program2/analysis").status_code == 404


@pytest.mark.parametrize("path", [
    "/api/runs/..%2F..%2Fetc",
    "/api/runs/not-a-run",
    f"/api/runs/{RUN_FIX}/program0/attempts/9",
    f"/api/runs/{RUN_FIX}/..%2Fprogram0/analysis",
    "/api/datasets/..%2F..%2FREADME",
    "/api/nope",
])
def test_bad_paths_are_404(client, path):
    assert client.get(path).status_code == 404


def test_dataset_preview_pages(client):
    page = client.get("/api/datasets/STAR_2025JUL", params={"limit": 5, "offset": 10}).json()
    assert page["columns"][0] == "PROVIDER_ID"
    assert len(page["rows"]) == 5 and page["offset"] == 10
    assert page["total"] > 1000
    assert page["rows"][0][0].isdigit() and len(page["rows"][0][0]) == 6  # PROVIDER_ID kept as text


def test_dataset_from_an_attempt(client):
    params = {"run": RUN_FIX, "program": "program0", "attempt": 2}
    page = client.get("/api/datasets/STD_DATA_2025JUL_ANALYSIS", params=params).json()
    assert page["source"] == "attempt" and page["total"] == 2
    assert client.get("/api/datasets/STAR_2025JUL", params=params).status_code == 404


# --- jobs ---------------------------------------------------------------------------------------------
FAKE_CLI = '''import sys, time
programs = [a for a in sys.argv[1:] if not a.startswith("--")]
for p in programs:
    print(f"=== Translating {p} with fake:model (run 20261201-120000-beef) ===")
    for node in ("analyze", "translate", "validate", "correct", "repair", "validate", "promote"):
        print(f"[{p}] finished node: {node}")
    print(f"[{p}] PASSED at attempt 2 -> migrated/{p}")
    time.sleep(%s)
print("Run records: runs/20261201-120000-beef")
'''


def _fake_agents(tmp_path, delay=0.0):
    """A stand-in `python -m sas_agent` in the job's working directory, so no model is called."""
    package = tmp_path / "fakecli" / "sas_agent"
    package.mkdir(parents=True)
    (package / "__init__.py").write_text("")
    (package / "__main__.py").write_text(FAKE_CLI % delay)
    return JobManager(python=sys.executable, cwd=tmp_path / "fakecli")


def _wait(job: Job, timeout=20):
    deadline = time.time() + timeout
    while job.state == "running" and time.time() < deadline:
        time.sleep(0.05)
    return job


def test_job_runs_cli_and_tracks_progress(tmp_path):
    runs, migrated = build(tmp_path)
    jobs = _fake_agents(tmp_path)
    client = TestClient(create_app(runs_dir=runs, migrated_dir=migrated, jobs=jobs, frontend=None))

    created = client.post("/api/jobs", json={"programs": ["program1", "program0"], "fix_loop": True})
    assert created.status_code == 201
    job = _wait(jobs.get(created.json()["id"]))
    assert job.state == "succeeded"
    assert job.command[-3:] == ["--fix-loop", "program0", "program1"]  # pipeline order

    body = client.get(f"/api/jobs/{job.id}").json()
    assert body["run_id"] == "20261201-120000-beef" and body["model"] == "fake:model"
    assert body["progress"]["program0"]["status"] == "PASSED"
    assert body["progress"]["program0"]["attempt"] == 2
    assert body["progress"]["program1"]["nodes"][-1] == "promote"
    assert body["log"]["lines"][-1].startswith("Run records")

    later = client.get(f"/api/jobs/{job.id}", params={"since": body["log"]["next"] - 1}).json()
    assert later["log"]["lines"] == [body["log"]["lines"][-1]]


def test_one_job_at_a_time_and_cancel(tmp_path):
    runs, migrated = build(tmp_path)
    jobs = _fake_agents(tmp_path, delay=30)
    client = TestClient(create_app(runs_dir=runs, migrated_dir=migrated, jobs=jobs, frontend=None))

    first = client.post("/api/jobs", json={"programs": ["program0"]}).json()
    assert client.post("/api/jobs", json={"programs": ["program1"]}).status_code == 409
    client.post(f"/api/jobs/{first['id']}/cancel")
    job = _wait(jobs.get(first["id"]))
    assert job.state == "cancelled"
    assert job.progress["program0"]["status"] in ("PASSED", "stopped")


@pytest.mark.parametrize("body", [
    {"programs": []},
    {"programs": ["program7"]},
    {"programs": ["program0"], "kind": "deploy"},
])
def test_bad_job_requests(client, body):
    assert client.post("/api/jobs", json=body).status_code == 400


def test_document_job_command(tmp_path):
    jobs = _fake_agents(tmp_path)
    job = jobs.start("document", ["program2", "program0"], fix_loop=True)
    _wait(job)
    assert job.command[1:] == ["-m", "sas_agent.document", "program0", "program2"]
    assert job.fix_loop is False
