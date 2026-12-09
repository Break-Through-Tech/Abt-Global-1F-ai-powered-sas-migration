import { useMemo } from "react";
import hljs from "highlight.js/lib/core";
import python from "highlight.js/lib/languages/python";
import sas from "highlight.js/lib/languages/sas";
import json from "highlight.js/lib/languages/json";
import { diffLines } from "diff";

hljs.registerLanguage("python", python);
hljs.registerLanguage("sas", sas);
hljs.registerLanguage("json", json);

export type Language = "python" | "sas" | "json" | "text";

/** Highlight a whole file, then split it into lines without breaking the <span>s that cross lines. */
function highlightLines(code: string, language: Language): string[] {
  const html = language === "text" || !hljs.getLanguage(language)
    ? escape(code)
    : hljs.highlight(code, { language, ignoreIllegals: true }).value;
  const lines: string[] = [];
  let open: string[] = [];
  for (const raw of html.split("\n")) {
    const line = open.join("") + raw;
    // Track span nesting so each line can be closed and the next re-opened.
    for (const m of raw.matchAll(/<span[^>]*>|<\/span>/g)) {
      if (m[0] === "</span>") open.pop();
      else open.push(m[0]);
    }
    lines.push(line + "</span>".repeat(open.length));
  }
  return lines;
}

function escape(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function CodeView({ code, language, title, highlight, maxHeight, actions }: {
  code: string;
  language: Language;
  title?: string;
  highlight?: number[];
  maxHeight?: string;
  actions?: React.ReactNode;
}) {
  const lines = useMemo(() => highlightLines(code.replace(/\n$/, ""), language), [code, language]);
  const marked = new Set(highlight ?? []);
  return (
    <div className="code" style={maxHeight ? { maxHeight } : undefined}>
      {(title || actions) && (
        <div className="code-head">
          {title && <span className="mono">{title}</span>}
          <span className="muted">{lines.length} lines</span>
          <span className="spacer" />
          {actions}
          <CopyButton text={code} />
        </div>
      )}
      <table>
        <tbody>
          {lines.map((html, i) => (
            <tr key={i} className={marked.has(i + 1) ? "hl" : undefined} id={`L${i + 1}`}>
              <td className="ln">{i + 1}</td>
              <td dangerouslySetInnerHTML={{ __html: html || " " }} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  return (
    <button className="btn sm" onClick={(e) => {
      const button = e.currentTarget;
      navigator.clipboard?.writeText(text).then(() => {
        button.textContent = "Copied";
        setTimeout(() => (button.textContent = "Copy"), 1200);
      });
    }}>Copy</button>
  );
}

type Row = { kind: "add" | "del" | "same" | "gap"; text: string; a?: number; b?: number };

/** Unified line diff between two scripts, with unchanged stretches folded. */
export function DiffView({ before, after, beforeLabel, afterLabel }: {
  before: string; after: string; beforeLabel: string; afterLabel: string;
}) {
  const { rows, added, removed } = useMemo(() => {
    const parts = diffLines(before, after);
    const all: Row[] = [];
    let a = 1, b = 1, added = 0, removed = 0;
    for (const part of parts) {
      const lines = part.value.replace(/\n$/, "").split("\n");
      for (const text of lines) {
        if (part.added) { all.push({ kind: "add", text, b: b++ }); added++; }
        else if (part.removed) { all.push({ kind: "del", text, a: a++ }); removed++; }
        else all.push({ kind: "same", text, a: a++, b: b++ });
      }
    }
    // Keep 3 lines of context around changes.
    const keep = new Set<number>();
    all.forEach((r, i) => {
      if (r.kind !== "same") for (let j = i - 3; j <= i + 3; j++) keep.add(j);
    });
    const rows: Row[] = [];
    let skipped = 0;
    all.forEach((r, i) => {
      if (keep.has(i)) {
        if (skipped) rows.push({ kind: "gap", text: `… ${skipped} unchanged lines` });
        skipped = 0;
        rows.push(r);
      } else skipped++;
    });
    if (skipped) rows.push({ kind: "gap", text: `… ${skipped} unchanged lines` });
    return { rows, added, removed };
  }, [before, after]);

  if (added === 0 && removed === 0) {
    return <div className="alert info">The two scripts are identical.</div>;
  }
  return (
    <div className="code diff">
      <div className="code-head">
        <span className="mono">{beforeLabel}</span> → <span className="mono">{afterLabel}</span>
        <span className="spacer" />
        <span style={{ color: "var(--pass)" }}>+{added}</span>
        <span style={{ color: "var(--fail)" }}>−{removed}</span>
      </div>
      <table>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.kind}>
              <td className="ln">{r.a ?? ""}</td>
              <td className="ln">{r.b ?? ""}</td>
              <td className="sign">{r.kind === "add" ? "+" : r.kind === "del" ? "−" : ""}</td>
              <td>{r.text || " "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
