"""Background jobs: the agents' command-line tools run as child processes, one job at a time.

The web server never imports the agents or calls a model itself. It starts the same commands the README
documents (python -m sas_agent ..., python -m sas_agent.document ...) and reads their output line by line,
so the web interface and the CLI always behave the same way.
"""

import os
import re
import signal
import subprocess
import sys
import threading
import time
import uuid
from dataclasses import dataclass, field

from sas_agent import config

PYTHON = os.getenv("SAS_WEB_PYTHON", sys.executable)  # the interpreter that has the agents' packages
MAX_LINES = 5000

_TRANSLATING = re.compile(r"^=== Translating (\w+) with (\S+) \(run ([\w-]+)\) ===$")
_NODE = re.compile(r"^\[(\w+)\] finished node: (.+)$")
_RESULT = re.compile(r"^\[(\w+)\] (PASSED|ESCALATED|BASELINE) at attempt (\d+) -> (.+)$")
_WROTE = re.compile(r"^\[(\w+)\] wrote (.+)$")


class Busy(RuntimeError):
    """Another job is still running."""


@dataclass
class Job:
    id: str
    kind: str                      # "translate" or "document"
    programs: list[str]
    fix_loop: bool
    command: list[str]
    started_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    state: str = "running"         # running, succeeded, failed, cancelled
    returncode: int | None = None
    run_id: str | None = None
    model: str | None = None
    lines: list[str] = field(default_factory=list)
    dropped: int = 0               # lines dropped from the front when the log exceeded MAX_LINES
    # program_id -> {"status": pending|running|PASSED|ESCALATED|BASELINE|DOCUMENTED|stopped|skipped, "nodes", "attempt"}
    progress: dict[str, dict] = field(default_factory=dict)
    process: subprocess.Popen | None = field(default=None, repr=False)

    def summary(self) -> dict:
        return {
            "id": self.id, "kind": self.kind, "programs": self.programs, "fix_loop": self.fix_loop,
            "command": " ".join(["python", *self.command[1:]]), "started_at": self.started_at,
            "finished_at": self.finished_at, "state": self.state, "returncode": self.returncode,
            "run_id": self.run_id, "model": self.model, "progress": self.progress,
            "line_count": self.dropped + len(self.lines),
        }

    def log_since(self, since: int) -> tuple[int, list[str]]:
        """Lines after absolute line number `since`, and the new total."""
        start = max(0, since - self.dropped)
        return self.dropped + len(self.lines), self.lines[start:]

    def observe(self, line: str) -> None:
        """Update the progress view from one line of the CLI's output."""
        if m := _TRANSLATING.match(line):
            program, self.model, self.run_id = m.groups()
            if program in self.progress:
                self.progress[program]["status"] = "running"
        elif m := _NODE.match(line):
            program, nodes = m.groups()
            if program in self.progress:
                entry = self.progress[program]
                for node in (n.strip() for n in nodes.split(",")):
                    entry["nodes"].append(node)
                    if node in ("translate", "repair"):
                        entry["attempt"] = entry.get("attempt", 0) + 1
        elif m := _RESULT.match(line):
            program, status, attempt, _ = m.groups()
            if program in self.progress:
                self.progress[program].update(status=status, attempt=int(attempt))
        elif m := _WROTE.match(line):
            if m.group(1) in self.progress:
                self.progress[m.group(1)]["status"] = "DOCUMENTED"
                self._next_document()

    def _next_document(self) -> None:
        """The documentation CLI handles programs in order and prints a line only when one is done."""
        waiting = [p for p in self.programs if self.progress[p]["status"] == "pending"]
        if waiting:
            self.progress[waiting[0]]["status"] = "running"


class JobManager:
    def __init__(self, python: str = PYTHON, cwd=config.REPO_ROOT):
        self.python, self.cwd = python, cwd
        self.jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    def active(self) -> Job | None:
        return next((j for j in self.jobs.values() if j.state == "running"), None)

    def get(self, job_id: str) -> Job | None:
        return self.jobs.get(job_id)

    def all(self) -> list[Job]:
        return sorted(self.jobs.values(), key=lambda j: j.started_at, reverse=True)

    def start(self, kind: str, programs: list[str], fix_loop: bool = False) -> Job:
        known = [p.id for p in config.PROGRAMS]
        if kind not in ("translate", "document"):
            raise ValueError(f"Unknown job kind {kind!r}")
        if not programs:
            raise ValueError("Choose at least one program")
        unknown = [p for p in programs if p not in known]
        if unknown:
            raise ValueError(f"Unknown programs: {unknown}")
        # The pipeline order matters: program 1 uses program 0's translation as context.
        programs = sorted(set(programs), key=known.index)
        module = "sas_agent" if kind == "translate" else "sas_agent.document"
        command = [self.python, "-m", module, *(["--fix-loop"] if kind == "translate" and fix_loop else []), *programs]

        with self._lock:
            if self.active():
                raise Busy("Another job is still running. Wait for it to finish or cancel it.")
            job = Job(id=uuid.uuid4().hex[:8], kind=kind, programs=programs,
                      fix_loop=fix_loop and kind == "translate", command=command)
            job.progress = {p: {"status": "pending", "nodes": []} for p in programs}
            env = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONIOENCODING": "utf-8"}
            options = {}
            if os.name == "nt":
                options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
            else:
                options["start_new_session"] = True  # so cancel stops the scripts the validator starts
            job.process = subprocess.Popen(
                command, cwd=self.cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding="utf-8", errors="replace", bufsize=1, **options,
            )
            self.jobs[job.id] = job
        if kind == "document":
            job._next_document()
        threading.Thread(target=self._pump, args=(job,), daemon=True).start()
        return job

    def _pump(self, job: Job) -> None:
        assert job.process and job.process.stdout
        for raw in job.process.stdout:
            line = raw.rstrip("\n")
            job.lines.append(line)
            if len(job.lines) > MAX_LINES:
                drop = len(job.lines) - MAX_LINES
                del job.lines[:drop]
                job.dropped += drop
            job.observe(line)
        job.returncode = job.process.wait()
        job.finished_at = time.time()
        if job.state != "cancelled":
            job.state = "succeeded" if job.returncode == 0 else "failed"
        for entry in job.progress.values():
            if entry["status"] == "running":
                entry["status"] = "stopped"
            elif entry["status"] == "pending":
                entry["status"] = "skipped"  # e.g. after an earlier program escalated

    def cancel(self, job_id: str) -> Job | None:
        job = self.jobs.get(job_id)
        if not job or job.state != "running" or not job.process:
            return job
        job.state = "cancelled"
        if os.name == "nt":
            # /T also stops the generated script the validator may be running.
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(job.process.pid)], capture_output=True)
        else:
            try:
                os.killpg(job.process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        return job
