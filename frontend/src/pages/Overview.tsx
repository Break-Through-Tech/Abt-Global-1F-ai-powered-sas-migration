import { Fragment } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, Program } from "../api";
import { useApi } from "../hooks";
import { useStatus } from "../App";
import { EnvAlerts } from "../components/EnvAlerts";
import { Arrow, Empty, ErrorBox, Loading, PageHead, StatusBadge } from "../components/ui";
import { formatDate, programNumber } from "../format";
import { RunsTable } from "./Runs";

export function Overview() {
  const programs = useApi(api.programs);
  const runs = useApi(api.runs);
  const status = useStatus();
  const navigate = useNavigate();
  const migrated = programs.data?.filter((p) => p.migrated).length ?? 0;

  return (
    <div className="stack">
      <PageHead
        title="SAS → Python migration"
        sub="CMS Overall Hospital Quality Star Rating: three dependent SAS programs plus Star_Macros.sas, translated, validated against the SAS outputs, and documented by the agents."
        actions={<Link className="btn primary" to="/new">New run</Link>}
      />
      {status.data && <EnvAlerts status={status.data} />}
      {status.data?.active_job && (
        <div className="alert info">
          <span className="dot running" style={{ marginTop: 6 }} />
          <div>A job is running. <Link to={`/jobs/${status.data.active_job}`}>Watch its progress</Link></div>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h2>Pipeline</h2>
          <span className="muted small">{migrated} of {programs.data?.length ?? 3} programs migrated</span>
        </div>
        <div className="card-body">
          {programs.error ? <ErrorBox error={programs.error} /> : !programs.data ? <Loading /> : (
            <div className="chain">
              {programs.data.map((p, i) => (
                <Fragment key={p.id}>
                  {i > 0 && <div className="arrow"><Arrow /></div>}
                  <ProgramCard program={p} onOpen={() => navigate(`/programs/${p.id}`)} />
                </Fragment>
              ))}
            </div>
          )}
          <p className="muted small" style={{ margin: "14px 0 0" }}>
            Each program reads the outputs of the one before it. A migrated program has a Python script in
            <code> migrated/</code> that passed every comparison with the SAS results.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Recent runs</h2>
          <Link to="/runs" className="small">All runs</Link>
        </div>
        {runs.error ? <div className="card-body"><ErrorBox error={runs.error} /></div>
          : !runs.data ? <div className="card-body"><Loading /></div>
          : runs.data.length === 0 ? (
            <Empty title="No runs yet">Start one from <Link to="/new">New run</Link>. Each run is kept under <code>runs/</code>.</Empty>
          ) : <RunsTable runs={runs.data.slice(0, 5)} />}
      </div>
    </div>
  );
}

function ProgramCard({ program, onOpen }: { program: Program; onOpen: () => void }) {
  const m = program.migrated;
  return (
    <div className="card prog-card">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div className="num">Program {programNumber(program.id)}</div>
          <h3>{program.title}</h3>
        </div>
        <StatusBadge status={m ? "MIGRATED" : "NOT_MIGRATED"} />
      </div>
      <div className="file">{program.sas_file}</div>
      <div>
        <div className="muted small" style={{ marginBottom: 5 }}>Writes</div>
        <div className="chips">
          {program.outputs.map((o) => (
            <Link key={o.name} className="chip" to={`/datasets/${o.name}`} title={o.description}>{o.name}</Link>
          ))}
        </div>
      </div>
      {m ? (
        <dl className="kv">
          <dt>Passed at</dt><dd>attempt {m.provenance.attempt ?? "?"}</dd>
          <dt>Promoted</dt><dd>{formatDate(m.provenance.promoted_at)}</dd>
          <dt>Docs</dt><dd>{m.has_documentation ? "documentation.md" : <span className="muted">not written yet</span>}</dd>
          {!m.hash_matches && <><dt>Warning</dt><dd style={{ color: "var(--fail)" }}>edited by hand</dd></>}
        </dl>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>No translation has passed validation yet.</p>
      )}
      <div className="row" style={{ marginTop: "auto" }}>
        <button className="btn sm" onClick={onOpen}>Open</button>
        <Link className="btn sm" to={`/new?programs=${program.id}`}>Translate</Link>
      </div>
    </div>
  );
}
