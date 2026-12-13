import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, Job } from "../api";
import { useStatus } from "../App";
import { Flow } from "../components/Flow";
import { ErrorBox, Loading, PageHead, StatusBadge } from "../components/ui";
import { formatDuration, programNumber } from "../format";

/** Live view of one job: progress through the graph per program, and the CLI's own output. */
export function JobPage() {
  const { jobId = "" } = useParams();
  const [job, setJob] = useState<Job>();
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now() / 1000);
  const next = useRef(0);
  const consoleRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const status = useStatus();

  useEffect(() => {
    next.current = 0;
    setLines([]);
    let stop = false;
    let timer: number;
    const poll = async () => {
      try {
        const data = await api.job(jobId, next.current);
        if (stop) return;
        next.current = data.log.next;
        if (data.log.lines.length) setLines((l) => [...l, ...data.log.lines].slice(-5000));
        setJob(data);
        setError(undefined);
        if (data.state === "running") timer = window.setTimeout(poll, 1000);
        else status.reload();
      } catch (e) {
        if (!stop) {
          setError((e as Error).message);
          timer = window.setTimeout(poll, 3000);
        }
      }
    };
    poll();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = consoleRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  if (error && !job) return <ErrorBox error={error} />;
  if (!job) return <Loading />;

  const elapsed = (job.finished_at ?? now) - job.started_at;
  const title = job.kind === "document" ? "Documentation" : job.fix_loop ? "Fix-loop run" : "Baseline run";

  return (
    <div className="stack">
      <PageHead
        crumbs={<><Link to="/runs">Runs</Link> / job {job.id}</>}
        title={<span className="row">{title} <StatusBadge status={job.state} /></span>}
        sub={<span className="mono small">{job.command}</span>}
        actions={<>
          {job.run_id && <Link className="btn" to={`/runs/${job.run_id}`}>Open run records</Link>}
          {job.state === "running" && (
            <button className="btn danger" onClick={async () => setJob(await api.cancelJob(job.id))}>Cancel</button>
          )}
        </>}
      />

      <div className="card card-pad stats">
        <div className="stat"><b>{formatDuration(elapsed)}</b><span>elapsed</span></div>
        <div className="stat"><b className="mono" style={{ fontSize: 14 }}>{job.model?.replace("google_genai:", "") ?? status.data?.model.replace("google_genai:", "") ?? "—"}</b><span>model</span></div>
        <div className="stat"><b className="mono" style={{ fontSize: 14 }}>{job.run_id ?? "—"}</b><span>run id</span></div>
        {job.returncode !== null && <div className="stat"><b>{job.returncode}</b><span>exit code</span></div>}
      </div>

      {job.state === "failed" && (
        <div className="alert fail">
          <div>
            The command exited with an error. The last lines of the output below usually say why; the README's
            troubleshooting table lists the common causes.
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-head"><h2>Progress</h2>
          {job.state === "running" && <span className="muted small">Each model step can take a few minutes.</span>}
        </div>
        <table className="tbl">
          <tbody>
            {job.programs.map((p) => {
              const progress = job.progress[p];
              return (
                <tr key={p}>
                  <td style={{ width: 170 }}>
                    <Link to={`/programs/${p}`}><strong>Program {programNumber(p)}</strong></Link>
                    <div style={{ marginTop: 4 }}><StatusBadge status={progress.status} /></div>
                  </td>
                  <td>
                    {job.kind === "document"
                      ? <span className="muted small">{progress.status === "DOCUMENTED" ? <>Wrote <Link to={`/programs/${p}?tab=documentation`}>documentation.md</Link></> : "Writing analyst documentation from the promoted script"}</span>
                      : <Flow progress={progress} fixLoop={job.fix_loop} />}
                    {progress.status === "ESCALATED" && job.run_id && (
                      <div className="small" style={{ marginTop: 6 }}>
                        Limits reached. <Link to={`/runs/${job.run_id}?program=${p}`}>Review the attempts</Link>; later programs were not run.
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="card-head"><h2>Output</h2><span className="muted small">{job.line_count} lines</span></div>
        <div className="card-body">
          <div className="console" ref={consoleRef} onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}>
            {lines.length === 0 ? <span style={{ opacity: 0.6 }}>Waiting for output…</span> : lines.map((l, i) => (
              <div key={i} className={lineClass(l)}>{l || " "}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function lineClass(line: string) {
  if (line.startsWith("===")) return "ln-head";
  if (/finished node/.test(line)) return "ln-node";
  if (/\] (PASSED|BASELINE)|\] wrote /.test(line)) return "ln-pass";
  if (/Error|Traceback|ESCALATED|stopping/.test(line)) return "ln-err";
  return undefined;
}
