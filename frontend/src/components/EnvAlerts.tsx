import { Status } from "../api";

/** Problems that would stop a run before it starts, in the words of the README's troubleshooting table. */
export function envProblems(s: Status, fixLoop = true): string[] {
  const problems: string[] = [];
  if (!s.api_key_configured)
    problems.push("No Gemini API key. Copy .env_template to .env in the repository root and set GOOGLE_API_KEY, then restart the server.");
  if (!s.python_ok)
    problems.push(`The server runs on Python ${s.python}; the agents need Python 3.12 or newer (uv sync creates it).`);
  if (s.tracing_enabled)
    problems.push("LANGSMITH_TRACING or LANGCHAIN_TRACING_V2 is set. The agents refuse to run with tracing on; unset it.");
  if (fixLoop) {
    const missing = Object.entries(s.agents).filter(([, ok]) => !ok).map(([name]) => name);
    if (missing.length) problems.push(`The fix loop needs ${missing.join(" and ")}, which ${missing.length > 1 ? "are" : "is"} not on this branch.`);
  }
  return problems;
}

export function EnvAlerts({ status, fixLoop }: { status: Status; fixLoop?: boolean }) {
  const problems = envProblems(status, fixLoop);
  if (!problems.length) return null;
  return (
    <div className="alert warn">
      <div>
        <strong>Runs will fail until this is fixed</strong>
        <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      </div>
    </div>
  );
}
