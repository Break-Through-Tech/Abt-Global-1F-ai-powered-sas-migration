import { api } from "../api";
import { useApi } from "../hooks";
import { CodeView } from "../components/Code";
import { ErrorBox, Loading, PageHead } from "../components/ui";

export function MacrosPage() {
  const macros = useApi(api.macros);
  return (
    <div className="stack">
      <PageHead title="Star_Macros.sas" sub="Reusable macros that every SAS program %INCLUDEs. The agents send this file with every prompt." />
      {macros.error ? <ErrorBox error={macros.error} /> : !macros.data ? <Loading /> : (
        <CodeView code={macros.data.code} language="sas" title={macros.data.file} maxHeight="78vh" />
      )}
    </div>
  );
}
