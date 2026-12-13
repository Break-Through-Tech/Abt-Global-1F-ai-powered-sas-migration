# SAS Migration Studio: the web interface

A browser front end for the migration agents. It does what the command line does, and shows the results
in one place:

| Page | What it shows |
|---|---|
| **Overview** | The three programs as a pipeline: which ones are migrated, when, at which attempt; recent runs |
| **New run** | Choose programs and mode (fix loop or baseline) and start the agents |
| **Job** | Live progress: each program's path through the graph (analyze → translate → validate → correct → repair → promote / escalate) and the CLI's output |
| **Run history / Run** | Every run under `runs/`: each attempt's verdict, failing checks, code review findings, the script, a diff against the attempt it repaired, the repair prompt, stderr, and the CSVs it wrote next to the SAS result |
| **Program** | SAS and migrated Python side by side, the analysis, the analyst documentation (with a button to write it), and `provenance.json` |
| **SAS outputs** | The SAS result datasets, page by page |

```
frontend/   React + TypeScript (Vite): the pages
webapp/     FastAPI: reads runs/ and migrated/, and starts the agents' CLI as a background job
```

The server never calls a model itself. **New run** starts exactly the documented command
(`python -m sas_agent [--fix-loop] program0 …`), and **Write documentation** starts
`python -m sas_agent.document programN`, so the web interface and the CLI always behave the same way.
Only one job runs at a time.

## Setup

You need the agents' setup from [sas_agent/README.md](../sas_agent/README.md#4-setup) (`uv sync` and a
`.env` with `GOOGLE_API_KEY`), plus [Node.js](https://nodejs.org/) 20 or newer to build the pages.

```bash
cd frontend
npm install
npm run build        # writes frontend/dist/
cd ..
uv run python -m webapp
```

Open <http://127.0.0.1:8000>. The API is documented at <http://127.0.0.1:8000/api/docs>.

## Developing the pages

Run the API and the Vite dev server side by side; Vite reloads the page on every save and forwards
`/api` to the API:

```bash
uv run python -m webapp --reload     # terminal 1: http://127.0.0.1:8000
cd frontend && npm run dev           # terminal 2: open http://localhost:5173
```

| I want to… | Edit |
|---|---|
| Change a page | `frontend/src/pages/*.tsx` |
| Change colors, spacing, fonts | `frontend/src/styles.css` (light and dark themes are the variables at the top) |
| Show another field from the run records | `webapp/store.py` (reads the files), then `frontend/src/api.ts` (its type) |
| Add an endpoint | `webapp/app.py` |
| Change how a job's progress is read from the CLI output | `webapp/jobs.py` (`Job.observe`) |

Tests: `uv run pytest tests/test_webapp.py`. They use a small fake `runs/` tree
(`tests/webapp_fixtures.py`) and a fake CLI, so they call no model.

## Safety

- The server listens on `127.0.0.1` only. It can start runs that use your API key, so don't expose it
  with `--host 0.0.0.0` on a shared network.
- `/api/status` reports only *whether* a key is set, never the key.
- Every file path is built from a checked run id, program id and attempt number, so a request can't read
  files outside `runs/`, `migrated/` and the SAS data.
- The **Execution** tab shows `stderr.txt` from an attempt's `data/` folder. That folder can hold data
  values, which is why the agents never send it to a model; it is shown here only to you.
- `migrated/` holds model-written code. The Program page warns when a script no longer matches the hash
  in its `provenance.json` (an edit by hand).
