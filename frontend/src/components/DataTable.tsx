import { useState } from "react";
import { api } from "../api";
import { useApi } from "../hooks";
import { ErrorBox, Loading } from "./ui";

const PAGE = 50;

/** A paged preview of one CSV: a SAS reference output, or what one attempt's script wrote. */
export function DataTable({ name, source }: {
  name: string;
  source?: { run: string; program: string; attempt: number };
}) {
  const [offset, setOffset] = useState(0);
  const page = useApi(() => api.dataset(name, { offset, limit: PAGE, ...source }),
    [name, offset, source?.run, source?.program, source?.attempt]);

  if (page.error) return <ErrorBox error={page.error} />;
  if (!page.data) return <Loading />;
  const { columns, rows, total } = page.data;
  return (
    <div className="card">
      <div className="table-wrap" style={{ maxHeight: "60vh" }}>
        <table className="tbl data">
          <thead>
            <tr>
              <th className="num">#</th>
              {columns.map((c) => <th key={c}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={offset + i}>
                <td className="idx">{offset + i + 1}</td>
                {r.map((v, j) => <td key={j}>{v === "" ? <span className="muted">·</span> : v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <span>{columns.length} columns · {total.toLocaleString()} rows</span>
        <span className="spacer" />
        <span>{total ? `${offset + 1}–${Math.min(offset + PAGE, total)}` : "0"}</span>
        <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
        <button className="btn sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button>
      </div>
    </div>
  );
}
