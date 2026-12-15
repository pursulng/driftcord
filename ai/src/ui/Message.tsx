import { useEffect, useRef, useState } from "preact/hooks";

import { modelLabel } from "../engines/presets";
import { Markdown, plain } from "../markdown";
import * as S from "../state";
import type { AssistantMsg, Draft, UserMsg } from "../types";
import { Icon, Lantern } from "./icons";

const seconds = (ms?: number) => {
    const s = Math.max(1, Math.round((ms ?? 0) / 1000));
    return s === 1 ? "1 second" : `${s} seconds`;
};

export function UserBubble({ msg }: { msg: UserMsg }) {
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(msg.text);
    const busy = !!S.busy.value;
    const ref = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        const el = ref.current;
        if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }
    }, [editing, text]);

    if (editing) {
        return (
            <div class="turn user">
                <div class="edit-box">
                    <textarea ref={ref} value={text} onInput={e => setText((e.target as HTMLTextAreaElement).value)} />
                    <div class="edit-actions">
                        <button class="btn ghost" onClick={() => { setEditing(false); setText(msg.text); }}>Cancel</button>
                        <button class="btn" disabled={busy || (!text.trim() && !msg.images?.length)}
                            onClick={() => { setEditing(false); S.editAndResend(msg.id, text); }}>Send</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div class="turn user">
            {msg.images?.length ? (
                <div class="thumbs">{msg.images.map((src, i) => <img key={i} src={src} alt="Attached image" />)}</div>
            ) : null}
            {msg.text && <button class="bubble" onClick={() => setOpen(!open)}>{msg.text}</button>}
            {open && (
                <div class="actions right">
                    <button onClick={() => { navigator.clipboard?.writeText(msg.text); setOpen(false); }}><Icon name="copy" size={18} /> Copy</button>
                    <button disabled={busy} onClick={() => { setEditing(true); setOpen(false); }}><Icon name="edit" size={18} /> Edit</button>
                </div>
            )}
        </div>
    );
}

function Thinking({ text, ms, live }: { text?: string; ms?: number; live: boolean }) {
    const [open, setOpen] = useState(false);
    if (!text && !live) return null;
    return (
        <div class={`thinking${open ? " open" : ""}`}>
            <button class="thinking-head" onClick={() => setOpen(!open)} aria-expanded={open}>
                <span>{live && !ms ? "Thinking" : `Thought for ${seconds(ms)}`}</span>
                <Icon name={open ? "down" : "chevron"} size={16} />
            </button>
            {open && text && <div class="thinking-body">{text}</div>}
        </div>
    );
}

function Sources({ list }: { list: { url: string; title: string }[] }) {
    return (
        <div class="sources">
            {list.slice(0, 8).map(s => {
                let host = s.url;
                try { host = new URL(s.url).hostname.replace(/^www\./, ""); } catch { /* keep url */ }
                return (
                    <a key={s.url} class="source" href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>
                        <span class="source-host">{host}</span>
                        <span class="source-title">{s.title}</span>
                    </a>
                );
            })}
        </div>
    );
}

let speaking: string | null = null;

export function AssistantTurn({ msg, draft }: { msg: AssistantMsg; draft?: Draft | null }) {
    const live = !!draft;
    const d: Draft = draft ?? msg;
    const [, rerender] = useState(0);
    const [copied, setCopied] = useState(false);

    function speak() {
        const synth = window.speechSynthesis;
        if (!synth) return;
        if (speaking === msg.id) { synth.cancel(); speaking = null; rerender(n => n + 1); return; }
        synth.cancel();
        const u = new SpeechSynthesisUtterance(plain(msg.text));
        u.onend = u.onerror = () => { if (speaking === msg.id) { speaking = null; rerender(n => n + 1); } };
        speaking = msg.id;
        synth.speak(u);
        rerender(n => n + 1);
    }

    const settingsHint = msg.error && /Settings/.test(msg.error);

    return (
        <div class="turn assistant">
            <Thinking text={d.thinking} ms={d.thinkingMs} live={live && !d.text} />
            {live && d.status && <div class="status"><Lantern size={18} lit /> <span>{d.status}</span></div>}
            {live && !d.text && !d.status && !d.thinking && <div class="status"><Lantern size={18} lit /></div>}
            {d.text && <Markdown text={d.text} />}
            {!live && msg.partial && !msg.error && <p class="note">This reply was cut short.</p>}
            {msg.error && (
                <div class="error-box" role="alert">
                    <p>{msg.error}</p>
                    <div class="error-actions">
                        <button class="btn" onClick={() => S.regenerate(msg.id)}>Retry</button>
                        {settingsHint && <button class="btn ghost" onClick={() => { S.screen.value = "settings"; }}>Open settings</button>}
                    </div>
                </div>
            )}
            {d.sources?.length ? <Sources list={d.sources} /> : null}
            {!live && msg.text && (
                <div class="actions">
                    <button aria-label="Copy" onClick={() => navigator.clipboard?.writeText(msg.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                        <Icon name="copy" size={18} />{copied && <span>Copied</span>}
                    </button>
                    <button aria-label="Write a new reply" disabled={!!S.busy.value} onClick={() => S.regenerate(msg.id)}><Icon name="retry" size={18} /></button>
                    {"speechSynthesis" in window && (
                        <button aria-label={speaking === msg.id ? "Stop reading" : "Read aloud"} class={speaking === msg.id ? "on" : ""} onClick={speak}>
                            <Icon name="speak" size={18} />
                        </button>
                    )}
                    {"share" in navigator && (
                        <button aria-label="Share" onClick={() => navigator.share({ text: msg.text }).catch(() => { })}><Icon name="share" size={18} /></button>
                    )}
                    <span class="model">{modelLabel(msg.engine, msg.model)}</span>
                </div>
            )}
        </div>
    );
}
