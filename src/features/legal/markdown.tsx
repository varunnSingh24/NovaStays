import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The small Markdown subset legal pages are written in, rendered to React
 * elements (never raw HTML, so pasted text can't inject markup or scripts):
 *
 *   ## Heading   ### Subheading   - bullet   1. numbered   **bold**   [text](link)
 *
 * Links may only go to this site (/…), https://, mailto: or tel:. A line that
 * is just a {{block}} token is replaced by the matching element in `blocks`.
 */
export type Blocks = Record<string, ReactNode>;

const SAFE_LINK = /^(\/(?!\/)|https:\/\/|mailto:|tel:)/;

export function inline(text: string, key = ""): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] != null) out.push(<strong key={`${key}b${i++}`} className="font-medium text-text">{m[1]}</strong>);
    else {
      const [label, href] = [m[2], m[3]];
      if (!SAFE_LINK.test(href)) out.push(label);
      else if (href.startsWith("/"))
        out.push(
          <Link key={`${key}l${i++}`} href={href} className="text-text underline decoration-accent underline-offset-4 hover:text-accent">
            {label}
          </Link>,
        );
      else
        out.push(
          <a key={`${key}a${i++}`} href={href} className="text-text underline decoration-accent underline-offset-4 hover:text-accent" {...(href.startsWith("https://") ? { rel: "noreferrer", target: "_blank" } : {})}>
            {label}
          </a>,
        );
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source, blocks = {} }: { source: string; blocks?: Blocks }) {
  const nodes: ReactNode[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushPara = () => {
    if (para.length) nodes.push(<p key={`p${nodes.length}`} className="text-muted">{inline(para.join(" "), `p${nodes.length}`)}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const k = `l${nodes.length}`;
    const items = list.items.map((t, i) => <li key={i}>{inline(t, `${k}-${i}`)}</li>);
    nodes.push(list.ordered ? <ol key={k} className="flex list-decimal flex-col gap-2 pl-5 text-muted marker:text-muted">{items}</ol> : <ul key={k} className="flex list-disc flex-col gap-2 pl-5 text-muted marker:text-accent">{items}</ul>);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const block = /^\{\{(\w+)\}\}$/.exec(line);
    const h = /^(#{2,3})\s+(.+)$/.exec(line);
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (!line) {
      flushPara();
      flushList();
    } else if (block && block[1] in blocks) {
      flushPara();
      flushList();
      nodes.push(<div key={`k${nodes.length}`}>{blocks[block[1]]}</div>);
    } else if (h) {
      flushPara();
      flushList();
      const k = `h${nodes.length}`;
      nodes.push(h[1] === "##" ? <h2 key={k} className="display mt-6 text-3xl">{inline(h[2], k)}</h2> : <h3 key={k} className="label mt-4 text-text">{inline(h[2], k)}</h3>);
    } else if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return <div className="flex flex-col gap-5 leading-relaxed">{nodes}</div>;
}

/** Fill {{tokens}}. Unknown or not-yet-known facts read "(to be confirmed)", never a placeholder value. */
export function fillTokens(source: string, facts: Record<string, string | null | undefined>, keepBlocks: string[] = []) {
  return source.replace(/\{\{(\w+)\}\}/g, (all, name: string) => (keepBlocks.includes(name) ? all : (facts[name] ?? "(to be confirmed)")));
}
