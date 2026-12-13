import { Link, useNavigate } from "react-router-dom";
import { api, RunSummary } from "../api";
import { useApi } from "../hooks";
import { Empty, ErrorBox, Loading, PageHead, StatusBadge } from "../components/ui";
import { formatDate, programNumber } from "../format";

export function Runs() {
  const runs = useApi(api.runs, [], 5000);
  const jobs = useApi(api.jobs, [], 5000);
  const recentJobs = jobs.data?.slice(0, 5) ?? [];
  return (
    <div className="stack">
      <PageHead title="Run history" sub="Every run of the agents, newest first, from the runs/ folder." actions={<Link className="btn primary" to="/new">New run</Link>} />
      {recentJobs.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>Jobs started from this server</h2></div>
          <table className="tbl">
            <tbody>
              {recentJobs.map((j) => (
                <tr key={j.id}>
                  <td style={{ width: 120 }}><Link to={`/jobs/${j.id}`} className="mono">{j.id}</Link></td>
                  <td><StatusBadge status={j.state} /></td>
                  <td className="mono small">{j.command}</td>
                  <td className="muted small">{formatDate(new Date(j.started_at * 1000).toISOString())}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="card">
        {runs.error ? <div className="card-body"><ErrorBox error={runs.error} /></div>
          : !runs.data ? <div className="card-body"><Loading /></div>
          : runs.data.length === 0 ? <Empty title="No runs yet">Runs appear here once the agents write to <code>runs/</code>.</Empty>
          : <RunsTable runs={runs.data} />}
      </div>
    </div>
  );
}

export function RunsTable({ runs }: { runs: RunSummary[] }) {
  const navigate = useNavigate();
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Run</th>
            <th>Started</th>
            <th>Program 0</th>
            <th>Program 1</th>
            <th>Program 2</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="click" onClick={() => navigate(`/runs/${r.id}`)}>
              <td className="mono">{r.id}{r.has_specs && <span className="badge plain" style={{ marginLeft: 8 }}>specs</span>}</td>
              <td className="muted">{formatDate(r.started_at)}</td>
              {["program0", "program1", "program2"].map((pid) => {
                const p = r.programs.find((x) => x.id === pid);
                return (
                  <td key={pid}>
                    {p ? (
                      <span className="row" style={{ gap: 6 }}>
                        <StatusBadge status={p.status} />
                        {p.attempts > 0 && <span className="muted small">{p.attempts} attempt{p.attempts === 1 ? "" : "s"}</span>}
                      </span>
                    ) : <span className="muted" title={`program ${programNumber(pid)} not in this run`}>—</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
