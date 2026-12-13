import { Fragment } from "react";
import { ValidationResult } from "../api";
import { CHECK_LABEL, FINDING_LABEL, formatError, STAGE_LABEL } from "../format";
import { Markdown } from "./Markdown";
import { StatusBadge } from "./ui";

const STAGES = ["static_check", "execute", "compare"];

/** The Validation agent's verdict for one attempt (ai/validation.json). */
export function Validation({ result }: { result: ValidationResult }) {
  const { comparison: c, review } = result;
  const reached = STAGES.indexOf(result.stage_reached);
  const passed = result.next_state === "PASSED";
  return (
    <div className="stack">
      <div className="row">
        <StatusBadge status={passed ? "PASSED" : "TRIAGED"} label={passed ? "Matches SAS" : "Does not match SAS yet"} />
        <div className="flow" style={{ marginLeft: 8 }}>
          {STAGES.map((s, i) => {
            const failedHere = !passed && i === reached;
            const cls = i < reached || (i === reached && passed) ? "good" : failedHere ? "bad" : "";
            return (
              <Fragment key={s}>
                {i > 0 && <span className="sep">→</span>}
                <span className={`node ${cls}`}>{STAGE_LABEL[s]}</span>
              </Fragment>
            );
          })}
        </div>
        <span className="spacer" />
        <span className="muted small mono" title="Lower is better: stage, failing checks, mismatches, largest error">rank [{result.rank.map((r) => formatError(r)).join(", ")}]</span>
      </div>

      {result.violations.length > 0 && (
        <div className="alert fail">
          <div>
            <strong>Static check failed; the script was not run.</strong>
            <ul>{result.violations.map((v) => <li key={v}>{v}</li>)}</ul>
          </div>
        </div>
      )}

      {result.exception && (
        <div className="alert fail">
          <div>
            <strong>The script failed when it ran: <span className="mono">{result.exception.type}</span></strong>
            {result.exception.line && (
              <div className="small">line {result.exception.line}: <code>{result.exception.source}</code></div>
            )}
          </div>
        </div>
      )}

      {c && (
        <div className="card">
          <div className="card-head">
            <h2>Comparison with SAS outputs</h2>
            <div className="row small muted">
              <span>{c.failing_checks} failing checks</span>·<span>{c.total_mismatches.toLocaleString()} mismatched values</span>·<span>max error {formatError(c.max_error)}</span>
            </div>
          </div>
          {c.checks.length === 0 ? (
            <div className="card-body" style={{ color: "var(--pass)" }}>Every output matches SAS within tolerance (rtol 1e-6, atol 1e-8).</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>Dataset</th><th>Column</th><th>Check</th><th className="num">Mismatches</th><th className="num">Max error</th><th>Detail</th></tr>
                </thead>
                <tbody>
                  {c.checks.map((k, i) => (
                    <tr key={i}>
                      <td className="mono small">{k.dataset}</td>
                      <td className="mono small">{k.column || "—"}</td>
                      <td>{CHECK_LABEL[k.check] ?? k.check}</td>
                      <td className="num">{k.mismatch_count.toLocaleString()}</td>
                      <td className="num mono small">{formatError(k.max_error)}</td>
                      <td className="small muted">{k.detail || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {review.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>Code review</h2><span className="muted small">the model read the Python against the SAS</span></div>
          <table className="tbl">
            <tbody>
              {review.map((f, i) => (
                <tr key={i}>
                  <td style={{ width: 140 }}>
                    <StatusBadge status={f.severity === "major" ? "ESCALATED" : "TRIAGED"} label={f.severity} />
                    <div className="small muted" style={{ marginTop: 4 }}>{FINDING_LABEL[f.kind] ?? f.kind}</div>
                  </td>
                  <td>
                    <div>{f.problem}</div>
                    {f.what_to_check && <div className="small muted" style={{ marginTop: 4 }}>Check: {f.what_to_check}</div>}
                  </td>
                  <td className="mono small" style={{ whiteSpace: "nowrap" }}>
                    <div>py {f.python_lines || "—"}</div>
                    <div className="muted">sas {f.sas_lines || "—"}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.fix_request && (
        <details className="fold">
          <summary>Fix request sent to the Correction agent</summary>
          <div className="card card-pad"><Markdown text={result.fix_request} /></div>
        </details>
      )}

      <div className="small muted">Events: <span className="mono">{result.events.join(" → ")}</span></div>
    </div>
  );
}
