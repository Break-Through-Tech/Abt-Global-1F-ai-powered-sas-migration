import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, AttemptSummary, RunProgram } from "../api";
import { useApi } from "../hooks";
import { CodeView, DiffView } from "../components/Code";
import { DataTable } from "../components/DataTable";
import { Markdown } from "../components/Markdown";
import { Validation } from "../components/Validation";
import { Empty, ErrorBox, Loading, PageHead, Segmented, StatusBadge, Tabs } from "../components/ui";
import { formatDate, formatError, programNumber, STAGE_LABEL } from "../format";

const ESCALATION_REASON: Record<string, string> = {
  LIMIT: "The fix loop reached its limit of corrections, or stopped improving.",
  TRANSLATION_FAILED: "The model's reply contained no Python code block.",
  CORRECTION_FAILED: "Every reply from the Correction agent was rejected.",
};

export function RunPage() {
  const { runId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const run = useApi(() => api.run(runId), [runId], 5000);

  if (run.error) return <ErrorBox error={run.error} />;
  if (!run.data) return <Loading />;
  const programs = run.data.programs;
  const programId = params.get("program") ?? programs[0]?.id;
  const program = programs.find((p) => p.id === programId);
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) v === null ? next.delete(k) : next.set(k, v);
    setParams(next, { replace: true });
  };

  return (
    <div className="stack">
      <PageHead
        crumbs={<><Link to="/runs">Runs</Link> / {runId}</>}
        title={<span className="mono" style={{ fontSize: 20 }}>{runId}</span>}
        sub={`Started ${formatDate(run.data.started_at)} · records in runs/${runId}/`}
      />
      {programs.length === 0 ? (
        <div className="card"><Empty title="No program records in this run">{run.data.has_specs ? "This run only holds Spec agent output (specs/)." : null}</Empty></div>
      ) : (
        <>
          <Tabs
            value={programId}
            onChange={(id) => set({ program: id, attempt: null, tab: null })}
            tabs={programs.map((p) => ({
              id: p.id,
              label: <><span>Program {programNumber(p.id)}</span><StatusBadge status={p.status} /></>,
            }))}
          />
          {program && <ProgramRun runId={runId} program={program} params={params} set={set} />}
        </>
      )}
    </div>
  );
}

function ProgramRun({ runId, program, params, set }: {
  runId: string;
  program: RunProgram;
  params: URLSearchParams;
  set: (c: Record<string, string | null>) => void;
}) {
  const view = (params.get("view") as "attempts" | "analysis") ?? "attempts";
  const attempts = program.attempts;
  const last = attempts[attempts.length - 1];
  const selected = Number(params.get("attempt") ?? last?.attempt ?? 0);
  const esc = program.escalation;
  const best = esc?.best_attempt;

  return (
    <div className="stack">
      {esc && (
        <div className="alert fail">
          <div>
            <strong>Escalated for human review.</strong> {ESCALATION_REASON[esc.reason] ?? esc.reason}{" "}
            {best ? <>The best attempt was <a href="#" onClick={(e) => { e.preventDefault(); set({ attempt: String(best), view: null }); }}>attempt {best}</a>.</> : "No attempt produced a script."}
            {" "}Corrections requested: {esc.corrections}.
          </div>
        </div>
      )}
      {program.status === "PASSED" && (
        <div className="alert info" style={{ background: "var(--pass-soft)", borderColor: "transparent" }}>
          <div>
            Attempt {last?.attempt} matched every SAS output and was promoted. <Link to={`/programs/${program.id}`}>See the migrated program</Link>
          </div>
        </div>
      )}

      <div className="row">
        <Segmented
          value={view}
          onChange={(v) => set({ view: v === "attempts" ? null : v })}
          options={[
            { id: "attempts", label: `Attempts (${attempts.length})` },
            { id: "analysis", label: "Analysis" },
          ]}
        />
      </div>

      {view === "analysis" ? (
        <AnalysisCard runId={runId} programId={program.id} exists={program.has_analysis} />
      ) : attempts.length === 0 ? (
        <div className="card"><Empty title="No attempts yet">The translate step hasn't written a script.</Empty></div>
      ) : (
        <>
          <AttemptStrip attempts={attempts} selected={selected} best={best ?? null} onSelect={(n) => set({ attempt: String(n), tab: null })} />
          <AttemptPanel key={`${program.id}-${selected}`} runId={runId} programId={program.id} attempt={selected} params={params} set={set} />
        </>
      )}
    </div>
  );
}

function AnalysisCard({ runId, programId, exists }: { runId: string; programId: string; exists: boolean }) {
  const analysis = useApi(() => exists ? api.analysis(runId, programId) : Promise.resolve(null), [runId, programId, exists]);
  if (!exists) return <div className="card"><Empty title="No analysis.md">The analyze step didn't finish in this run.</Empty></div>;
  if (analysis.error) return <ErrorBox error={analysis.error} />;
  if (!analysis.data) return <Loading />;
  return <div className="card card-pad"><Markdown text={analysis.data.analysis} /></div>;
}

function AttemptStrip({ attempts, selected, best, onSelect }: {
  attempts: AttemptSummary[]; selected: number; best: number | null; onSelect: (n: number) => void;
}) {
  const maxMismatch = Math.max(1, ...attempts.map((a) => a.validation?.total_mismatches ?? 0));
  return (
    <div className="attempts">
      {attempts.map((a) => {
        const v = a.validation;
        const state = !v ? (a.has_script ? "BASELINE" : "INCOMPLETE") : v.next_state;
        return (
          <button key={a.attempt} className={`attempt ${a.attempt === selected ? "selected" : ""}`} onClick={() => onSelect(a.attempt)}>
            <div className="t">
              <span>Attempt {a.attempt}</span>
              <StatusBadge status={state} label={state === "TRIAGED" ? "Failed" : undefined} />
            </div>
            {v ? (
              <>
                <div className="m">
                  Reached {STAGE_LABEL[v.stage_reached] ?? v.stage_reached}
                  {v.exception_type && <> · <span className="mono">{v.exception_type}</span></>}
                  {v.violations > 0 && <> · {v.violations} rule{v.violations === 1 ? "" : "s"} broken</>}
                </div>
                {v.stage_reached === "compare" && (
                  <>
                    <div className="m">{v.failing_checks ?? 0} failing check{v.failing_checks === 1 ? "" : "s"} · {(v.total_mismatches ?? 0).toLocaleString()} mismatches</div>
                    <div className="bar"><span style={{ width: `${Math.min(100, ((v.total_mismatches ?? 0) / maxMismatch) * 100)}%`, background: v.next_state === "PASSED" ? "var(--pass)" : "var(--warn)" }} /></div>
                    <div className="m">max error {formatError(v.max_error)}</div>
                  </>
                )}
                {v.review_findings > 0 && <div className="m">{v.review_findings} review finding{v.review_findings === 1 ? "" : "s"}{v.major_findings ? ` (${v.major_findings} major)` : ""}</div>}
              </>
            ) : <div className="m">{a.has_script ? "Not validated" : "No script"}</div>}
            <div className="m muted">
              {a.based_on ? `repaired from attempt ${a.based_on.attempt}` : a.attempt === 1 ? "first translation" : ""}
              {best === a.attempt && " · best"}
            </div>
          </button>
        );
      })}
    </div>
  );
}

type AttemptTab = "validation" | "script" | "changes" | "repair" | "execution" | "outputs";

function AttemptPanel({ runId, programId, attempt, params, set }: {
  runId: string; programId: string; attempt: number;
  params: URLSearchParams; set: (c: Record<string, string | null>) => void;
}) {
  const detail = useApi(() => api.attempt(runId, programId, attempt), [runId, programId, attempt]);
  const [output, setOutput] = useState<string>();
  const [source, setSource] = useState<"attempt" | "sas">("attempt");

  if (detail.error) return <ErrorBox error={detail.error} />;
  if (!detail.data) return <Loading />;
  const d = detail.data;
  const defaultTab: AttemptTab = d.validation_full ? "validation" : "script";
  const tab = (params.get("tab") as AttemptTab) ?? defaultTab;
  const baseAttempt = d.based_on?.attempt ?? attempt - 1;
  const selectedOutput = output ?? d.outputs[0];
  const exec = d.execution;

  return (
    <div className="card">
      <div className="card-body">
        <Tabs<AttemptTab>
          value={tab}
          onChange={(t) => set({ tab: t })}
          tabs={[
            { id: "validation", label: "Validation", hidden: !d.validation_full },
            { id: "script", label: "Script" },
            { id: "changes", label: `Changes vs attempt ${baseAttempt}`, hidden: !d.base_script || !d.script },
            { id: "repair", label: "Repair prompt", hidden: !d.repair_prompt && !d.rejected.length },
            { id: "execution", label: "Execution", hidden: !exec.stdout && !exec.stderr && !exec.exception },
            { id: "outputs", label: "Outputs", count: d.outputs.length, hidden: !d.outputs.length },
          ]}
        />

        {tab === "validation" && d.validation_full && <Validation result={d.validation_full} />}

        {tab === "script" && (d.script
          ? <CodeView code={d.script} language="python" title={`attempt-${attempt}/ai/script.py`}
              highlight={d.validation_full?.exception?.line ? [d.validation_full.exception.line] : undefined} />
          : <Empty title="No script for this attempt" />)}

        {tab === "changes" && d.base_script && d.script && (
          <DiffView before={d.base_script} after={d.script} beforeLabel={`attempt-${baseAttempt}`} afterLabel={`attempt-${attempt}`} />
        )}

        {tab === "repair" && (
          <div className="stack">
            {d.repair_prompt && (
              <>
                <p className="muted small" style={{ margin: 0 }}>
                  The Correction agent's instructions{d.based_on ? ` for repairing attempt ${d.based_on.attempt}` : ""}. The translator's model wrote this attempt's script from them.
                </p>
                <div className="card card-pad"><Markdown text={d.repair_prompt} /></div>
              </>
            )}
            {d.rejected.map((r, i) => (
              <details key={i} className="fold">
                <summary>Rejected correction {i + 1}</summary>
                <div className="card card-pad"><Markdown text={r ?? ""} /></div>
              </details>
            ))}
          </div>
        )}

        {tab === "execution" && (
          <div className="stack">
            <p className="muted small" style={{ margin: 0 }}>From the attempt's <code>data/</code> folder. This is never sent to a model.</p>
            {exec.exception && (
              <div className="alert fail"><div><strong className="mono">{String(exec.exception.type)}</strong>{exec.exception.message && <div className="mono small">{exec.exception.message}</div>}</div></div>
            )}
            {exec.stderr && <CodeView code={exec.stderr} language="text" title="stderr.txt" maxHeight="40vh" />}
            {exec.stdout && <CodeView code={exec.stdout} language="text" title="stdout.txt" maxHeight="40vh" />}
          </div>
        )}

        {tab === "outputs" && selectedOutput && (
          <div className="stack">
            <div className="row">
              <select value={selectedOutput} onChange={(e) => setOutput(e.target.value)} className="btn">
                {d.outputs.map((o) => <option key={o}>{o}</option>)}
              </select>
              <Segmented value={source} onChange={setSource}
                options={[{ id: "attempt", label: "This attempt" }, { id: "sas", label: "SAS result" }]} />
            </div>
            <DataTable key={`${selectedOutput}-${source}`} name={selectedOutput}
              source={source === "attempt" ? { run: runId, program: programId, attempt } : undefined} />
          </div>
        )}
      </div>
    </div>
  );
}
