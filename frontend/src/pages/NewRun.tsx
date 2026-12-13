import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useApi } from "../hooks";
import { useStatus } from "../App";
import { envProblems, EnvAlerts } from "../components/EnvAlerts";
import { ErrorBox, Loading, PageHead } from "../components/ui";
import { programNumber } from "../format";

export function NewRun() {
  const [params] = useSearchParams();
  const programs = useApi(api.programs);
  const status = useStatus();
  const navigate = useNavigate();
  const initial = params.get("programs")?.split(",") ?? ["program0", "program1", "program2"];
  const [selected, setSelected] = useState<string[]>(initial);
  const [fixLoop, setFixLoop] = useState(true);
  const [error, setError] = useState<string>();
  const [starting, setStarting] = useState(false);

  const active = status.data?.active_job;
  const blocked = status.data ? envProblems(status.data, fixLoop).length > 0 : false;
  const limits = status.data?.limits;

  // Earlier programs give later ones context; warn when a later one runs without its predecessor.
  const ids = programs.data?.map((p) => p.id) ?? [];
  const gaps = selected.filter((id) => {
    const i = ids.indexOf(id);
    return i > 0 && !selected.includes(ids[i - 1]) && !programs.data?.[i - 1].migrated;
  });

  async function start() {
    setStarting(true);
    setError(undefined);
    try {
      const job = await api.startJob({ kind: "translate", programs: selected, fix_loop: fixLoop });
      status.reload();
      navigate(`/jobs/${job.id}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <PageHead title="New run" sub="Translate SAS programs to Python with the agents. Every run gets its own folder under runs/, so nothing is overwritten." />
      {status.data && <EnvAlerts status={status.data} fixLoop={fixLoop} />}
      {active && (
        <div className="alert info">
          <div>Another job is running. <Link to={`/jobs/${active}`}>Open it</Link> — a new run can start when it finishes.</div>
        </div>
      )}

      <div className="card">
        <div className="card-head"><h2>1. Programs</h2><span className="muted small">run in pipeline order</span></div>
        <div className="card-body stack" style={{ gap: 8 }}>
          {programs.error ? <ErrorBox error={programs.error} /> : !programs.data ? <Loading /> : programs.data.map((p) => {
            const on = selected.includes(p.id);
            return (
              <label key={p.id} className={`option ${on ? "on" : ""}`}>
                <input type="checkbox" checked={on} onChange={() =>
                  setSelected(on ? selected.filter((s) => s !== p.id) : [...selected, p.id])} />
                <div style={{ flex: 1 }}>
                  <strong>Program {programNumber(p.id)} · {p.title}</strong>
                  <span className="mono">{p.sas_file}</span>
                </div>
                {p.migrated && <span className="badge pass">Migrated</span>}
              </label>
            );
          })}
          {gaps.length > 0 && (
            <p className="small" style={{ color: "var(--warn)", margin: "4px 0 0" }}>
              The program before {gaps.map((g) => `program ${programNumber(g)}`).join(", ")} has no migrated translation,
              so the model won't see its Python as context.
            </p>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>2. Mode</h2></div>
        <div className="card-body stack" style={{ gap: 8 }}>
          <label className={`option ${fixLoop ? "on" : ""}`}>
            <input type="radio" name="mode" checked={fixLoop} onChange={() => setFixLoop(true)} />
            <div>
              <strong>Fix loop (recommended)</strong>
              <span>
                Analyze → translate → validate against the SAS outputs. On failure the Correction agent writes repair
                instructions and the model writes a new script{limits ? `, up to ${limits.max_corrections} times` : ""}.
                A passing script is promoted to <code>migrated/</code>.
              </span>
            </div>
          </label>
          <label className={`option ${!fixLoop ? "on" : ""}`}>
            <input type="radio" name="mode" checked={!fixLoop} onChange={() => setFixLoop(false)} />
            <div>
              <strong>Baseline (single pass)</strong>
              <span>Analyze → translate, then stop. Nothing is run or promoted; kept to measure what the fix loop adds.</span>
            </div>
          </label>
        </div>
      </div>

      {error && <ErrorBox error={error} />}
      <div className="row">
        <button className="btn primary" disabled={!selected.length || !!active || starting} onClick={start}>
          {starting ? "Starting…" : `Start ${fixLoop ? "fix loop" : "baseline"} on ${selected.length} program${selected.length === 1 ? "" : "s"}`}
        </button>
        {blocked && <span className="muted small">The run will likely fail; see the warning above.</span>}
        <span className="spacer" />
        <span className="muted small mono">
          python -m sas_agent{fixLoop ? " --fix-loop" : ""} {ids.filter((id) => selected.includes(id)).join(" ")}
        </span>
      </div>
    </div>
  );
}
