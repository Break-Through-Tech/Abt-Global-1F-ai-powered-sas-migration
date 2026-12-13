import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useApi } from "../hooks";
import { useStatus } from "../App";
import { CodeView } from "../components/Code";
import { Markdown } from "../components/Markdown";
import { Empty, ErrorBox, Loading, PageHead, Segmented, StatusBadge, Tabs } from "../components/ui";
import { formatBytes, formatDate, programNumber } from "../format";

type Tab = "code" | "analysis" | "documentation" | "provenance" | "outputs";

export function ProgramPage() {
  const { programId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const program = useApi(() => api.program(programId), [programId]);
  const datasets = useApi(api.datasets);
  const status = useStatus();
  const navigate = useNavigate();
  const [layout, setLayout] = useState<"side" | "sas" | "python">("side");
  const [error, setError] = useState<string>();
  const tab = (params.get("tab") as Tab) ?? "code";

  if (program.error) return <ErrorBox error={program.error} />;
  if (!program.data) return <Loading />;
  const p = program.data;
  const m = p.migrated;

  async function writeDocs() {
    setError(undefined);
    try {
      const job = await api.startJob({ kind: "document", programs: [programId] });
      status.reload();
      navigate(`/jobs/${job.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const sas = <CodeView code={p.sas_code} language="sas" title={p.sas_file} />;
  const python = p.python_code
    ? <CodeView code={p.python_code} language="python" title={`migrated/${p.id}/${p.id}.py`} />
    : <div className="card"><Empty title="No migrated Python yet">Run the fix loop; a script that passes validation is promoted here.</Empty></div>;

  return (
    <div className="stack">
      <PageHead
        crumbs={<><Link to="/">Pipeline</Link> / Program {programNumber(p.id)}</>}
        title={<span className="row">{p.title} <StatusBadge status={m ? "MIGRATED" : "NOT_MIGRATED"} /></span>}
        sub={<span className="mono small">{p.sas_file}</span>}
        actions={<Link className="btn primary" to={`/new?programs=${p.id}`}>Translate</Link>}
      />
      {m && !m.hash_matches && (
        <div className="alert fail"><div>The migrated script no longer matches the hash in provenance.json: it was edited by hand. Later programs receive this file as context, so re-run the fix loop instead of editing it.</div></div>
      )}
      {error && <ErrorBox error={error} />}

      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams(t === "code" ? {} : { tab: t }, { replace: true })}
        tabs={[
          { id: "code", label: "SAS ↔ Python" },
          { id: "analysis", label: "Analysis" },
          { id: "documentation", label: "Documentation" },
          { id: "provenance", label: "Provenance", hidden: !m },
          { id: "outputs", label: "Outputs", count: p.outputs.length },
        ]}
      />

      {tab === "code" && (
        <div className="stack">
          <div className="row">
            <Segmented value={layout} onChange={setLayout}
              options={[{ id: "side", label: "Side by side" }, { id: "sas", label: "SAS" }, { id: "python", label: "Python" }]} />
            <span className="muted small">The SAS program also %INCLUDEs <Link to="/macros">Star_Macros.sas</Link>.</span>
          </div>
          {layout === "side" ? <div className="split">{sas}{python}</div> : layout === "sas" ? sas : python}
        </div>
      )}

      {tab === "analysis" && (p.analysis
        ? <div className="card card-pad"><Markdown text={p.analysis} /></div>
        : <div className="card"><Empty title="No promoted analysis">The analysis of each run is on its run page; the one that led to a passing script is kept here.</Empty></div>)}

      {tab === "documentation" && (
        p.documentation ? (
          <div className="stack">
            <div className="row">
              <span className="muted small">migrated/{p.id}/documentation.md, written by the documentation agent from the promoted script.</span>
              <span className="spacer" />
              <button className="btn sm" onClick={writeDocs} disabled={!!status.data?.active_job}>Rewrite</button>
            </div>
            <div className="card card-pad"><Markdown text={p.documentation} /></div>
          </div>
        ) : (
          <div className="card">
            <Empty title="No documentation yet">
              {m ? (
                <div style={{ marginTop: 12 }}>
                  <p>The documentation agent writes analyst documentation from the promoted script and its analysis.</p>
                  <button className="btn primary" onClick={writeDocs} disabled={!!status.data?.active_job}>Write documentation</button>
                </div>
              ) : <p>Documentation is written only for a translation that passed validation.</p>}
            </Empty>
          </div>
        )
      )}

      {tab === "provenance" && m && (
        <div className="card card-pad">
          <dl className="kv">
            <dt>Run</dt><dd>{m.provenance.run_id ? <Link className="mono" to={`/runs/${m.provenance.run_id}?program=${p.id}`}>{m.provenance.run_id}</Link> : "—"}</dd>
            <dt>Attempt</dt><dd>{m.provenance.attempt ?? "—"}</dd>
            <dt>Model</dt><dd className="mono">{m.provenance.model ?? "—"}</dd>
            <dt>Promoted</dt><dd>{formatDate(m.provenance.promoted_at)}</dd>
            <dt>Rank</dt><dd className="mono">{JSON.stringify(m.provenance.validation?.rank ?? null)}</dd>
            <dt>Script SHA-256</dt><dd className="mono small">{m.provenance.script_sha256 ?? "—"} {m.hash_matches ? <span className="badge pass">matches</span> : <span className="badge fail">changed</span>}</dd>
            <dt>Prompt files</dt>
            <dd>
              {Object.entries(m.provenance.prompt_files_sha256 ?? {}).map(([f, h]) => (
                <div key={f} className="small"><span className="mono">{f}</span> <span className="muted mono">{h.slice(0, 12)}</span></div>
              ))}
            </dd>
          </dl>
        </div>
      )}

      {tab === "outputs" && (
        <div className="card">
          <table className="tbl">
            <thead><tr><th>Dataset</th><th>Description</th><th className="num">SAS CSV</th></tr></thead>
            <tbody>
              {p.outputs.map((o) => (
                <tr key={o.name} className="click" onClick={() => navigate(`/datasets/${o.name}`)}>
                  <td className="mono">{o.name}</td>
                  <td>{o.description}</td>
                  <td className="num muted">{formatBytes(datasets.data?.find((d) => d.name === o.name)?.size_bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
