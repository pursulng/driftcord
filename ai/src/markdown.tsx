import type { ComponentChildren, VNode } from "preact";
import { useState } from "preact/hooks";

// A small Markdown renderer for AI replies. It builds elements, never HTML
// strings, so nothing in a reply can run as code. It copes with half-finished
// text while a reply streams in (an unclosed code block runs to the end).

const safeHref = (url: string) => /^(https?:|mailto:)/i.test(url) ? url : undefined;

// Inline: code, bold, strike, italic, links, bare URLs.
const INLINE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|\*\*(?=\S)([\s\S]*?\S)\*\*|__(?=\S)([\s\S]*?\S)__|~~(?=\S)([\s\S]*?\S)~~|\*(?=[^\s*])([^*\n]*?[^\s*])\*|(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)|\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*[^\s<>().,;:!?'"\]*_])/g;

export function inline(text: string, key = "i"): ComponentChildren[] {
    const out: ComponentChildren[] = [];
    let last = 0, n = 0;
    for (const m of text.matchAll(INLINE)) {
        let start = m.index!;
        if (m[7] !== undefined) {
            // Underscore italics: keep the character before the opening _.
            out.push(text.slice(last, start) + m[7]);
            start += m[7].length;
        } else out.push(text.slice(last, start));
        const k = `${key}-${n++}`;
        if (m[1]) out.push(<code key={k}>{m[2].replace(/^ (.*) $/, "$1")}</code>);
        else if (m[3] !== undefined) out.push(<strong key={k}>{inline(m[3], k)}</strong>);
        else if (m[4] !== undefined) out.push(<strong key={k}>{inline(m[4], k)}</strong>);
        else if (m[5] !== undefined) out.push(<s key={k}>{inline(m[5], k)}</s>);
        else if (m[6] !== undefined) out.push(<em key={k}>{inline(m[6], k)}</em>);
        else if (m[8] !== undefined) out.push(<em key={k}>{inline(m[8], k)}</em>);
        else if (m[9] !== undefined) {
            const href = safeHref(m[10]);
            out.push(href ? <a key={k} href={href} target="_blank" rel="noopener noreferrer">{inline(m[9], k)}</a> : m[9]);
        } else if (m[11]) out.push(<a key={k} href={m[11]} target="_blank" rel="noopener noreferrer">{m[11]}</a>);
        last = m.index! + m[0].length;
    }
    out.push(text.slice(last));
    return out.filter(x => x !== "");
}

function lines(text: string): ComponentChildren[] {
    const out: ComponentChildren[] = [];
    text.split("\n").forEach((l, i) => {
        if (i) out.push(<br key={`br${i}`} />);
        out.push(...inline(l, `l${i}`));
    });
    return out;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <div class="code">
            <div class="code-bar">
                <span>{lang || "code"}</span>
                <button onClick={() => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                    {copied ? "Copied" : "Copy"}
                </button>
            </div>
            <pre><code>{code}</code></pre>
        </div>
    );
}

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());

function blocks(src: string, key: string): VNode[] {
    const ls = src.replace(/\r\n?/g, "\n").split("\n");
    const out: VNode[] = [];
    let i = 0, n = 0;
    const k = () => `${key}.${n++}`;

    while (i < ls.length) {
        const line = ls[i];
        if (!line.trim()) { i++; continue; }

        const fence = FENCE.exec(line);
        if (fence) {
            const close = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`);
            const body: string[] = [];
            i++;
            while (i < ls.length && !close.test(ls[i])) body.push(ls[i++]);
            i++;
            out.push(<CodeBlock key={k()} lang={fence[2]} code={body.join("\n")} />);
            continue;
        }

        if (line.trim() === "$$") {
            const body: string[] = [];
            i++;
            while (i < ls.length && ls[i].trim() !== "$$") body.push(ls[i++]);
            i++;
            out.push(<pre key={k()} class="math">{body.join("\n")}</pre>);
            continue;
        }

        const h = HEADING.exec(line);
        if (h) {
            const level = Math.min(h[1].length + 2, 6); // h1 renders as h3: replies are not pages
            const Tag = `h${level}` as "h3";
            out.push(<Tag key={k()}>{inline(h[2], k())}</Tag>);
            i++;
            continue;
        }

        if (HR.test(line)) { out.push(<hr key={k()} />); i++; continue; }

        if (/^\s*>/.test(line)) {
            const body: string[] = [];
            while (i < ls.length && /^\s*>/.test(ls[i])) body.push(ls[i++].replace(/^\s*> ?/, ""));
            const kk = k();
            out.push(<blockquote key={kk}>{blocks(body.join("\n"), kk)}</blockquote>);
            continue;
        }

        if (line.includes("|") && i + 1 < ls.length && TABLE_SEP.test(ls[i + 1])) {
            const head = cells(line);
            const align = cells(ls[i + 1]).map(c => c.endsWith(":") ? (c.startsWith(":") ? "center" : "right") : "left");
            i += 2;
            const rows: string[][] = [];
            while (i < ls.length && ls[i].includes("|") && ls[i].trim()) rows.push(cells(ls[i++]));
            const kk = k();
            out.push(
                <div key={kk} class="table-wrap"><table>
                    <thead><tr>{head.map((c, j) => <th key={j} style={{ textAlign: align[j] }}>{inline(c, `${kk}h${j}`)}</th>)}</tr></thead>
                    <tbody>{rows.map((r, ri) => <tr key={ri}>{head.map((_, j) => <td key={j} style={{ textAlign: align[j] }}>{inline(r[j] ?? "", `${kk}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
                </table></div>,
            );
            continue;
        }

        const item = ITEM.exec(line);
        if (item) {
            const indent = item[1].length;
            const ordered = /\d/.test(item[2]);
            const items: { text: string[]; start?: number }[] = [];
            const indentOf = (s: string) => s.length - s.trimStart().length;
            const sameList = (s: string) => {
                const m = ITEM.exec(s);
                return m && m[1].length <= indent + 1 && /\d/.test(m[2]) === ordered ? m : null;
            };
            while (i < ls.length) {
                const cur = ls[i];
                const m = sameList(cur);
                if (m) {
                    items.push({ text: [m[3]], start: ordered ? parseInt(m[2], 10) : undefined });
                    i++;
                } else if (cur.trim() && indentOf(cur) > indent) {
                    // Continuation or nested list: belongs to the last item.
                    items[items.length - 1].text.push(cur.slice(Math.min(indent + 2, indentOf(cur))));
                    i++;
                } else if (!cur.trim()) {
                    // A blank line ends the list unless the list carries on after it.
                    let j = i;
                    while (j < ls.length && !ls[j].trim()) j++;
                    if (j < ls.length && sameList(ls[j])) i = j;
                    else if (j < ls.length && indentOf(ls[j]) > indent) { items[items.length - 1].text.push(""); i = j; }
                    else break;
                } else break;
            }
            const kk = k();
            const children = items.map((it, j) => {
                const [first, ...rest] = it.text;
                const nested = rest.join("\n");
                return <li key={j}>{inline(first, `${kk}-${j}`)}{nested.trim() ? blocks(nested, `${kk}-${j}`) : null}</li>;
            });
            out.push(ordered
                ? <ol key={kk} start={items[0].start !== 1 ? items[0].start : undefined}>{children}</ol>
                : <ul key={kk}>{children}</ul>);
            continue;
        }

        // Paragraph: runs until a blank line or the start of another block.
        const para: string[] = [];
        while (i < ls.length && ls[i].trim() && !(para.length && (FENCE.test(ls[i]) || HEADING.test(ls[i]) || ITEM.test(ls[i]) || /^\s*>/.test(ls[i]) || HR.test(ls[i])))) {
            para.push(ls[i++]);
        }
        out.push(<p key={k()}>{lines(para.join("\n"))}</p>);
    }
    return out;
}

export function Markdown({ text }: { text: string }) {
    return <div class="md">{blocks(text, "b")}</div>;
}

/** Plain text for reading aloud: no Markdown symbols, no code. */
export function plain(text: string): string {
    return text
        .replace(/```[\s\S]*?(```|$)/g, " (code block) ")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/^\s{0,3}#{1,6}\s+/gm, "")
        .replace(/^\s*[-*+]\s+/gm, "")
        .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, "$1")
        .replace(/\|/g, " ")
        .replace(/\s+\n/g, "\n");
}
