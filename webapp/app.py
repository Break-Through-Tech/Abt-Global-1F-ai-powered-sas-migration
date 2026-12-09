"""FastAPI server for the web interface.

    python -m webapp                 # http://127.0.0.1:8000 (serves frontend/dist if it was built)
    cd frontend && npm run dev       # http://localhost:5173, with /api proxied to the server above

Endpoints are read-only except /api/jobs, which starts the agents' own CLI commands (see jobs.py).
"""

import importlib.util
import os
import sys
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from sas_agent import config

from . import store
from .jobs import Busy, JobManager

FRONTEND_DIST = config.REPO_ROOT / "frontend" / "dist"


class JobRequest(BaseModel):
    kind: str = "translate"        # "translate" or "document"
    programs: list[str]
    fix_loop: bool = True


def create_app(runs_dir: Path | None = None, migrated_dir: Path | None = None,
               jobs: JobManager | None = None, frontend: Path | None = FRONTEND_DIST) -> FastAPI:
    folders = store.Folders(runs=runs_dir or config.RUNS_DIR, migrated=migrated_dir or config.MIGRATED_DIR)
    jobs = jobs or JobManager()
    app = FastAPI(title="SAS Migration Studio", docs_url="/api/docs", openapi_url="/api/openapi.json")

    def found(fn, *args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except store.NotFound as e:
            raise HTTPException(404, str(e)) from None

    # --- environment ---------------------------------------------------------------------------
    @app.get("/api/status")
    def status():
        python = sys.version_info
        active = jobs.active()
        key = os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")
        return {
            "model": config.MODEL,
            # Only whether a key is set, never the key itself.
            "api_key_configured": bool(key) and key != "your-key-here",
            "python": f"{python.major}.{python.minor}.{python.micro}",
            "python_ok": python >= (3, 12),
            "agents": {name: importlib.util.find_spec(name) is not None
                       for name in ("validation_agent", "correction_agent")},
            "tracing_enabled": any(os.getenv(v) for v in ("LANGSMITH_TRACING", "LANGCHAIN_TRACING_V2")),
            "limits": {"max_corrections": config.MAX_CORRECTIONS, "max_no_improvement": config.MAX_NO_IMPROVEMENT},
            "active_job": active.id if active else None,
        }

    # --- programs and promoted translations -----------------------------------------------------
    @app.get("/api/programs")
    def programs():
        return store.programs(folders)

    @app.get("/api/programs/{program_id}")
    def program(program_id: str):
        return found(store.program_detail, folders, program_id)

    @app.get("/api/macros")
    def macros():
        return {"file": config.MACROS_FILE.name, "code": store.macros()}

    # --- runs -----------------------------------------------------------------------------------
    @app.get("/api/runs")
    def runs():
        return store.runs(folders)

    @app.get("/api/runs/{run_id}")
    def run(run_id: str):
        return found(store.run_detail, folders, run_id)

    @app.get("/api/runs/{run_id}/{program_id}/analysis")
    def analysis(run_id: str, program_id: str):
        return {"analysis": found(store.analysis, folders, run_id, program_id)}

    @app.get("/api/runs/{run_id}/{program_id}/attempts/{attempt}")
    def attempt(run_id: str, program_id: str, attempt: int):
        return found(store.attempt_detail, folders, run_id, program_id, attempt)

    # --- datasets -------------------------------------------------------------------------------
    @app.get("/api/datasets")
    def datasets():
        return store.datasets()

    @app.get("/api/datasets/{name}")
    def dataset(name: str, offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=500),
                run: str | None = None, program: str | None = None, attempt: int | None = None):
        return found(store.dataset_preview, folders, name, offset=offset, limit=limit,
                     run_id=run, program_id=program, attempt=attempt)

    # --- jobs -----------------------------------------------------------------------------------
    @app.get("/api/jobs")
    def list_jobs():
        return [j.summary() for j in jobs.all()]

    @app.post("/api/jobs", status_code=201)
    def start_job(request: JobRequest):
        try:
            job = jobs.start(request.kind, request.programs, request.fix_loop)
        except Busy as e:
            raise HTTPException(409, str(e)) from None
        except ValueError as e:
            raise HTTPException(400, str(e)) from None
        return job.summary()

    @app.get("/api/jobs/{job_id}")
    def get_job(job_id: str, since: int = Query(0, ge=0)):
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(404, "No such job")
        total, lines = job.log_since(since)
        return {**job.summary(), "log": {"since": since, "next": total, "lines": lines}}

    @app.post("/api/jobs/{job_id}/cancel")
    def cancel_job(job_id: str):
        job = jobs.cancel(job_id)
        if not job:
            raise HTTPException(404, "No such job")
        return job.summary()

    @app.get("/api/{path:path}", include_in_schema=False)
    def unknown_api(path: str):
        raise HTTPException(404, f"No endpoint /api/{path}")

    # --- the built React app --------------------------------------------------------------------
    if frontend and (frontend / "index.html").is_file():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="assets")
        index = frontend / "index.html"

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            file = (frontend / path).resolve()
            if path and file.is_file() and file.is_relative_to(frontend.resolve()):
                return FileResponse(file)
            return FileResponse(index)  # client-side routes

    return app


app = create_app()
