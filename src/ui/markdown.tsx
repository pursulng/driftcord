import type { ComponentChildren, VNode } from "preact";

import { CDN } from "../api/config";
import type { Message } from "../api/types";
import { channelById, displayName, guildById, users } from "../state/store";

interface Ctx { msg?: Message; guildId?: string; onChannel?: (id: string) => void }

type Rule = {
    re: RegExp;
    render: (m: RegExpExecArray, ctx: Ctx, key: number) => ComponentChildren;
};

const safeHref = (url: string) => /^https?:\/\//i.test(url) ? url : undefined;

function emojiUrl(id: string, animated: boolean) {
    return `${CDN}/emojis/${id}.${animated ? "gif" : "webp"}?size=48&quality=lossless`;
}

function mentionName(id: string, ctx: Ctx) {
    const u = ctx.msg?.mentions.find(x => x.id === id) ?? users.get(id);
    return u ? displayName(u) : "unknown-user";
}

// Order matters: earlier rules win when two start at the same position.
const inlineRules: Rule[] = [
    { re: /`([^`]+)`/, render: (m, _, k) => <code key={k} class="md-code">{m[1]}</code> },
    { re: /\|\|([\s\S]+?)\|\|/, render: (m, c, k) => <Spoiler key={k}>{inline(m[1], c)}</Spoiler> },
    { re: /\*\*\*([\s\S]+?)\*\*\*/, render: (m, c, k) => <strong key={k}><em>{inline(m[1], c)}</em></strong> },
    { re: /\*\*([\s\S]+?)\*\*/, render: (m, c, k) => <strong key={k}>{inline(m[1], c)}</strong> },
    { re: /__([\s\S]+?)__/, render: (m, c, k) => <u key={k}>{inline(m[1], c)}</u> },
    { re: /\*([^\s*](?:[\s\S]*?[^\s*])?)\*/, render: (m, c, k) => <em key={k}>{inline(m[1], c)}</em> },
    { re: /\b_([^_]+)_\b/, render: (m, c, k) => <em key={k}>{inline(m[1], c)}</em> },
    { re: /~~([\s\S]+?)~~/, render: (m, c, k) => <s key={k}>{inline(m[1], c)}</s> },
    { re: /<(a)?:(\w{2,32}):(\d{17,20})>/, render: (m, _, k) => <img key={k} class="md-emoji" alt={`:${m[2]}:`} title={`:${m[2]}:`} src={emojiUrl(m[3], !!m[1])} /> },
    { re: /<@!?(\d{17,20})>/, render: (m, c, k) => <span key={k} class="md-mention">@{mentionName(m[1], c)}</span> },
    {
        re: /<@&(\d{17,20})>/, render: (m, c, k) => {
            const role = c.guildId ? guildById.value.get(c.guildId)?.roles.find(r => r.id === m[1]) : undefined;
            const color = role?.color ? `#${role.color.toString(16).padStart(6, "0")}` : undefined;
            return <span key={k} class="md-mention" style={color ? { color, background: `${color}22` } : undefined}>@{role?.name ?? "role"}</span>;
        },
    },
    {
        re: /<#(\d{17,20})>/, render: (m, c, k) => {
            const ch = channelById.value.get(m[1]);
            return <span key={k} class="md-mention md-channel" onClick={() => ch && c.onChannel?.(ch.id)}>#{ch?.name ?? "unknown"}</span>;
        },
    },
    { re: /<t:(-?\d{1,13})(?::([tTdDfFR]))?>/, render: (m, _, k) => <span key={k} class="md-time">{formatStamp(Number(m[1]), m[2])}</span> },
    { re: /@(everyone|here)\b/, render: (m, _, k) => <span key={k} class="md-mention">@{m[1]}</span> },
    { re: /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/, render: (m, c, k) => <a key={k} href={safeHref(m[2])} target="_blank" rel="noopener noreferrer">{inline(m[1], c)}</a> },
    { re: /<?(https?:\/\/[^\s<>]+[^\s<>.,:;"')\]!?])>?/, render: (m, _, k) => <a key={k} href={safeHref(m[1])} target="_blank" rel="noopener noreferrer">{m[1]}</a> },
    { re: /\\([*_~`|\\<>#])/, render: m => m[1] },
];

function formatStamp(sec: number, style = "f") {
    const d = new Date(sec * 1000);
    if (isNaN(d.getTime())) return "Invalid date";
    switch (style) {
        case "t": return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        case "T": return d.toLocaleTimeString();
        case "d": return d.toLocaleDateString();
        case "D": return d.toLocaleDateString([], { dateStyle: "long" });
        case "F": return d.toLocaleString([], { dateStyle: "full", timeStyle: "short" });
        case "R": {
            const diff = (d.getTime() - Date.now()) / 1000;
            const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
            const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
            const [unit, s] = units.find(([, s]) => Math.abs(diff) >= s) ?? ["second", 1];
            return rtf.format(Math.round(diff / s), unit);
        }
        default: return d.toLocaleString([], { dateStyle: "long", timeStyle: "short" });
    }
}

function Spoiler({ children }: { children: ComponentChildren }) {
    return <span class="md-spoiler" onClick={e => (e.currentTarget as HTMLElement).classList.add("revealed")}>{children}</span>;
}

function inline(text: string, ctx: Ctx, depth = 0): ComponentChildren[] {
    if (depth > 12) return [text];
    const out: ComponentChildren[] = [];
    let rest = text;
    let key = 0;
    while (rest) {
        let best: { m: RegExpExecArray; rule: Rule } | undefined;
        for (const rule of inlineRules) {
            const m = rule.re.exec(rest);
            if (m && (!best || m.index < best.m.index)) best = { m, rule };
        }
        if (!best) { out.push(rest); break; }
        if (best.m.index) out.push(rest.slice(0, best.m.index));
        out.push(best.rule.render(best.m, ctx, key++));
        rest = rest.slice(best.m.index + best.m[0].length);
    }
    return out;
}

/** Renders Discord-flavoured Markdown to Preact elements. */
export function Markdown({ text, msg, guildId, onChannel }: { text: string } & Ctx): VNode {
    const ctx: Ctx = { msg, guildId, onChannel };
    const blocks: ComponentChildren[] = [];
    const parts = text.split(/(```[\s\S]*?```)/g);
    let key = 0;

    for (const part of parts) {
        if (!part) continue;
        const code = /^```(?:([\w+-]{1,20})\n)?([\s\S]*?)```$/.exec(part);
        if (code) {
            blocks.push(<pre key={key++} class="md-codeblock"><code>{code[2].replace(/^\n|\n$/g, "")}</code></pre>);
            continue;
        }
        // Group lines into quotes, headings and plain text.
        const lines = part.split("\n");
        let quote: string[] = [];
        let plain: string[] = [];
        const flushPlain = () => {
            if (plain.length) blocks.push(<span key={key++}>{plain.flatMap((l, i) => (i ? [<br key={`b${i}`} />, ...inline(l, ctx)] : inline(l, ctx)))}</span>);
            plain = [];
        };
        const flushQuote = () => {
            if (quote.length) blocks.push(<blockquote key={key++} class="md-quote">{quote.flatMap((l, i) => (i ? [<br key={`b${i}`} />, ...inline(l, ctx)] : inline(l, ctx)))}</blockquote>);
            quote = [];
        };
        for (const line of lines) {
            const q = /^> ?(.*)$/.exec(line);
            const h = /^(#{1,3}) (.+)$/.exec(line);
            const sub = /^-# (.+)$/.exec(line);
            if (q) { flushPlain(); quote.push(q[1]); continue; }
            flushQuote();
            if (h) {
                flushPlain();
                const level = h[1].length;
                blocks.push(<div key={key++} class={`md-h md-h${level}`}>{inline(h[2], ctx)}</div>);
            } else if (sub) {
                flushPlain();
                blocks.push(<div key={key++} class="md-subtext">{inline(sub[1], ctx)}</div>);
            } else {
                plain.push(line);
            }
        }
        flushQuote();
        flushPlain();
    }
    return <div class="md">{blocks}</div>;
}

/** True if the message is only 1–27 emoji, which Discord shows large. */
export function isJumboEmoji(text: string) {
    const stripped = text.replace(/<a?:\w+:\d+>/g, "E").replace(/\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*/gu, "E").replace(/\s/g, "");
    return stripped.length > 0 && stripped.length <= 27 && /^E+$/.test(stripped);
}
