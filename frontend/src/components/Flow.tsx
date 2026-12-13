import { Fragment } from "react";
import { JobProgress } from "../api";

const NODE_LABEL: Record<string, string> = {
  analyze: "Analyze",
  translate: "Translate",
  save: "Save",
  validate: "Validate",
  correct: "Correct",
  repair: "Repair",
  promote: "Promote",
  escalate: "Escalate",
};

/** What runs after a node, so the UI can show the step in progress. */
function nextNode(nodes: string[], fixLoop: boolean): string | null {
  const last = nodes[nodes.length - 1];
  if (!last) return "analyze";
  switch (last) {
    case "analyze": return "translate";
    case "translate": return fixLoop ? "validate" : "save";
    case "repair": return "validate";
    case "correct": return "repair";
    case "validate": return null; // promote or correct: unknown until it happens
    default: return null;
  }
}

/** The path one program has taken through the LangGraph workflow, node by node. */
export function Flow({ progress, fixLoop }: { progress: JobProgress; fixLoop: boolean }) {
  const { nodes, status } = progress;
  const running = status === "running";
  const upcoming = running ? nextNode(nodes, fixLoop) : null;
  let attempt = 0;
  const items = nodes.map((node, i) => {
    const startsAttempt = node === "translate" || node === "repair";
    if (startsAttempt) attempt++;
    const cls = node === "promote" ? "good" : node === "escalate" ? "bad" : "done";
    return (
      <Fragment key={i}>
        {i > 0 && <span className="sep">→</span>}
        {startsAttempt && fixLoop && <span className="attempt-mark">attempt {attempt}</span>}
        <span className={`node ${cls}`}>{NODE_LABEL[node] ?? node}</span>
      </Fragment>
    );
  });
  return (
    <div className="flow">
      {items}
      {running && (
        <>
          {nodes.length > 0 && <span className="sep">→</span>}
          <span className="node now"><span className="dot running" />{upcoming ? NODE_LABEL[upcoming] : "Working"}</span>
        </>
      )}
      {!running && nodes.length === 0 && <span className="muted small">Not started</span>}
    </div>
  );
}
