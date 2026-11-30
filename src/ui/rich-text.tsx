import type { ReactNode } from "react";

/**
 * Renders the story editor's JSON (TipTap) as plain semantic HTML. Only the
 * node and mark types the editor allows are rendered. Anything else is dropped,
 * so stored content can never inject markup.
 */
type Node = { type: string; text?: string; content?: Node[]; marks?: { type: string }[]; attrs?: Record<string, unknown> };

function marks(text: string, m: Node["marks"] = []): ReactNode {
  return m.reduce<ReactNode>((acc, mark) => (mark.type === "bold" ? <strong>{acc}</strong> : mark.type === "italic" ? <em>{acc}</em> : acc), text);
}

function render(nodes: Node[] = []): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case "paragraph":
        return <p key={i}>{render(n.content)}</p>;
      case "heading":
        return (
          <h3 key={i} className="display text-display-md">
            {render(n.content)}
          </h3>
        );
      case "bulletList":
        return <ul key={i}>{render(n.content)}</ul>;
      case "orderedList":
        return <ol key={i}>{render(n.content)}</ol>;
      case "listItem":
        return <li key={i}>{render(n.content)}</li>;
      case "hardBreak":
        return <br key={i} />;
      case "text":
        return <span key={i}>{marks(n.text ?? "", n.marks)}</span>;
      default:
        return null;
    }
  });
}

export function RichText({ doc, className }: { doc: unknown; className?: string }) {
  const d = doc as Node | null;
  if (!d || d.type !== "doc") return null;
  return <div className={className}>{render(d.content)}</div>;
}
