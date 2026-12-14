import { memo } from "preact/compat";

import { CDN } from "../api/config";
import type { Attachment, Embed, Message } from "../api/types";
import { messageClasses } from "../plugins";
import { settings } from "../plugins/settings";
import { toggleReaction } from "../state/session";
import { displayName } from "../state/store";
import { isJumboEmoji, Markdown } from "./markdown";
import { avatarUrl, formatTime, shortTime } from "./util";

/** Message text without Markdown symbols, for one-line previews. */
function plainText(s: string) {
    return s.replace(/<a?:(\w+):\d+>/g, ":$1:").replace(/```[\s\S]*?```/g, "[code]").replace(/(\*\*|__|~~|\|\||[*_`])/g, "").replace(/\s+/g, " ").trim();
}

const SYSTEM_TYPES: Record<number, string> = {
    1: "added someone to the group.", 2: "removed someone from the group.", 4: "changed the channel name.",
    6: "pinned a message.", 7: "joined the server. Say hi!", 8: "boosted the server!",
};

function AttachmentView({ a }: { a: Attachment }) {
    const type = a.content_type ?? "";
    if (type.startsWith("image/")) {
        const ratio = a.width && a.height ? `${a.width} / ${a.height}` : undefined;
        return (
            <a href={a.url} target="_blank" rel="noopener noreferrer" class="attach-img" style={{ aspectRatio: ratio }}>
                <img src={`${a.proxy_url}${a.proxy_url.includes("?") ? "&" : "?"}width=${Math.min(a.width ?? 400, 640)}`} alt={a.filename} loading="lazy" />
            </a>
        );
    }
    if (type.startsWith("video/")) return <video class="attach-video" src={a.proxy_url} controls playsInline preload="metadata" />;
    const kb = a.size / 1024;
    return (
        <a class="attach-file" href={a.url} target="_blank" rel="noopener noreferrer">
            <span>📄</span><span class="attach-name">{a.filename}</span><span class="muted">{kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(0)} KB`}</span>
        </a>
    );
}

function EmbedView({ e, msg }: { e: Embed; msg: Message }) {
    if (e.type === "image" && e.thumbnail) return <img class="embed-media" src={e.thumbnail.proxy_url ?? e.thumbnail.url} alt="" loading="lazy" />;
    if (e.type === "gifv" || e.type === "video") {
        const t = e.thumbnail;
        return t ? <img class="embed-media" src={t.proxy_url ?? t.url} alt="" loading="lazy" /> : null;
    }
    const color = e.color != null ? `#${e.color.toString(16).padStart(6, "0")}` : "var(--border)";
    return (
        <div class="embed" style={{ borderLeftColor: color }}>
            {e.author && <div class="embed-author">{e.author.name}</div>}
            {e.title && (e.url ? <a class="embed-title" href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a> : <div class="embed-title">{e.title}</div>)}
            {e.description && <Markdown text={e.description} msg={msg} />}
            {e.fields?.map((f, i) => <div key={i} class="embed-field"><b>{f.name}</b><Markdown text={f.value} msg={msg} /></div>)}
            {e.image && <img class="embed-media" src={e.image.proxy_url ?? e.image.url} alt="" loading="lazy" />}
            {!e.image && e.thumbnail && <img class="embed-thumb" src={e.thumbnail.proxy_url ?? e.thumbnail.url} alt="" loading="lazy" />}
            {e.footer && <div class="embed-footer">{e.footer.text}</div>}
        </div>
    );
}

interface Props {
    msg: Message;
    grouped: boolean;
    guildId?: string;
    onPress: (m: Message) => void;
    onChannel: (id: string) => void;
}

export const MessageItem = memo(function MessageItem({ msg, grouped, guildId, onPress, onChannel }: Props) {
    const name = msg.member?.nick || displayName(msg.author);
    const extra = messageClasses(msg);
    const compact = settings.value.compact;
    const system = SYSTEM_TYPES[msg.type];

    if (system) {
        return <div class="msg system"><span class="muted">→</span> <b>{name}</b> {system} <span class="stamp">{shortTime(msg.timestamp)}</span></div>;
    }

    const ref = msg.referenced_message;
    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    const start = () => { pressTimer = setTimeout(() => onPress(msg), 420); };
    const cancel = () => clearTimeout(pressTimer);

    return (
        <div class={`msg ${grouped && !ref ? "grouped" : ""} ${compact ? "compact" : ""} ${msg.pending ?? ""} ${extra}`}
            onTouchStart={start} onTouchEnd={cancel} onTouchMove={cancel} onContextMenu={e => { e.preventDefault(); onPress(msg); }}>
            {ref && (
                <div class="reply-preview">
                    <img src={avatarUrl(ref.author, 32)} alt="" />
                    <b>{displayName(ref.author)}</b>
                    <span class="reply-text">{plainText(ref.content) || "Attachment"}</span>
                </div>
            )}
            {(!grouped || ref) && !compact && <img class="avatar" src={avatarUrl(msg.author)} alt="" loading="lazy" />}
            <div class="msg-body">
                {(!grouped || ref || compact) && (
                    <div class="msg-head">
                        {compact && <span class="stamp">{shortTime(msg.timestamp)}</span>}
                        <span class="author">{name}</span>
                        {msg.author.bot && <span class="tag">APP</span>}
                        {!compact && <span class="stamp">{formatTime(msg.timestamp)}</span>}
                    </div>
                )}
                {msg.editHistory?.map((h, i) => <div key={i} class="msg-old"><Markdown text={h.content} msg={msg} guildId={guildId} /></div>)}
                {msg.content && (
                    <div class={isJumboEmoji(msg.content) ? "jumbo" : ""}>
                        <Markdown text={msg.content} msg={msg} guildId={guildId} onChannel={onChannel} />
                        {msg.edited_timestamp && <span class="edited">(edited)</span>}
                    </div>
                )}
                {msg.attachments.map(a => <AttachmentView key={a.id} a={a} />)}
                {msg.embeds.map((e, i) => <EmbedView key={i} e={e} msg={msg} />)}
                {!!msg.reactions?.length && (
                    <div class="reactions">
                        {msg.reactions.map(r => (
                            <button key={r.emoji.id ?? r.emoji.name} class={`reaction ${r.me ? "me" : ""}`}
                                onClick={() => toggleReaction(msg, r.emoji, r.me).catch(() => { })}>
                                {r.emoji.id
                                    ? <img src={`${CDN}/emojis/${r.emoji.id}.${r.emoji.animated ? "gif" : "webp"}?size=32`} alt={r.emoji.name} />
                                    : <span>{r.emoji.name}</span>}
                                <span>{r.count}</span>
                            </button>
                        ))}
                    </div>
                )}
                {msg.deleted && <div class="deleted-note">Deleted message</div>}
                {msg.pending === "failed" && <div class="error">Failed to send.</div>}
            </div>
        </div>
    );
});
