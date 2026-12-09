import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import hljs from "highlight.js/lib/core";
import "./Code"; // registers the python / sas / json grammars

/** Markdown from the agents (analysis.md, documentation.md, repair prompts), with highlighted code blocks. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children }) {
            const language = /language-(\w+)/.exec(className ?? "")?.[1];
            const source = String(children);
            if (language && hljs.getLanguage(language)) {
              const html = hljs.highlight(source.replace(/\n$/, ""), { language, ignoreIllegals: true }).value;
              return <code className={className} dangerouslySetInnerHTML={{ __html: html }} />;
            }
            return <code className={className}>{children}</code>;
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
