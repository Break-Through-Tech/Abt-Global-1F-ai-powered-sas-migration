import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useApi } from "../hooks";
import { DataTable } from "../components/DataTable";
import { ErrorBox, Loading, PageHead } from "../components/ui";
import { formatBytes, programNumber } from "../format";

/** The SAS results the translations are compared with (data/Project_1/SAS Output CSV). */
export function Datasets() {
  const { name } = useParams();
  const datasets = useApi(api.datasets);
  if (datasets.error) return <ErrorBox error={datasets.error} />;
  if (!datasets.data) return <Loading />;
  const current = datasets.data.find((d) => d.name === name);

  if (name && current) {
    return (
      <div className="stack">
        <PageHead
          crumbs={<><Link to="/datasets">SAS outputs</Link> / {name}</>}
          title={<span className="mono" style={{ fontSize: 20 }}>{name}</span>}
          sub={<>{current.description} Written by <Link to={`/programs/${current.program}`}>program {programNumber(current.program)}</Link>.</>}
        />
        <DataTable name={name} />
        <p className="muted small" style={{ margin: 0 }}>
          The CSV export of the SAS result. Some columns are rounded here; the Validation agent compares with the full-precision .sas7bdat files.
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <PageHead title="SAS outputs" sub="The datasets the SAS pipeline wrote. Each translated script must reproduce them." />
      <div className="card">
        <table className="tbl">
          <thead><tr><th>Dataset</th><th>Program</th><th>Description</th><th className="num">Size</th></tr></thead>
          <tbody>
            {datasets.data.map((d) => (
              <tr key={d.name}>
                <td><Link className="mono" to={`/datasets/${d.name}`}>{d.name}</Link></td>
                <td><Link to={`/programs/${d.program}`}>Program {programNumber(d.program)}</Link></td>
                <td>{d.description}</td>
                <td className="num muted">{formatBytes(d.size_bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
