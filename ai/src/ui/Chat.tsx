import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";

import { preset } from "../engines/presets";
import { PERSONAS } from "../personas";
import * as S from "../state";
import { AssistantTurn, UserBubble } from "./Message";
import { Lantern } from "./icons";

const IDEAS = [
    "Explain black holes like I'm 12",
    "Plan 3 days in Tokyo on a budget",
    "Roast my excuse: “my cat sat on my keys”",
    "Write a polite email asking for an extension",
    "Quiz me on world capitals",
    "Virus or bacteria: what's the difference?",
    "A 20-minute workout with no equipment",
    "A short story about a lighthouse keeper and a robot",
    "Is a hot dog a sandwich? Argue both sides",
    "Teach me a useful Spanish phrase",
];
const WEB_IDEAS = ["What's in the news today?", "What's the weather in Tokyo this week?"];

function greeting(d = new Date()) {
    const h = d.getHours();
    if (h < 5) return "Up late. What's on your mind?";
    if (h < 12) return "Good morning. What's on your mind?";
    if (h < 18) return "Good afternoon. What's on your mind?";
    return "Good evening. What's on your mind?";
}

function Empty() {
    const s = S.settings.value;
    const web = preset(s.engine).kind === "claude" && s.web;
    const ideas = useMemo(() => {
        const pool = [...IDEAS].sort(() => Math.random() - 0.5);
        return web ? [WEB_IDEAS[Math.floor(Math.random() * WEB_IDEAS.length)], ...pool.slice(0, 3)] : pool.slice(0, 4);
    }, [web]);

    return (
        <div class="empty">
            <Lantern size={64} />
            <h1 class="greet">{greeting()}</h1>
            <div class="styles" role="radiogroup" aria-label="Reply style">
                {PERSONAS.map(p => (
                    <button key={p.id} role="radio" aria-checked={s.persona === p.id} class={`style${s.persona === p.id ? " on" : ""}`}
                        onClick={() => S.setSettings({ persona: p.id })}>{p.name}</button>
                ))}
            </div>
            <div class="ideas">
                {ideas.map(t => <button key={t} class="idea" onClick={() => S.send(t)}>{t}</button>)}
            </div>
            {s.engine === "free" && (
                <p class="free-note">
                    Free engine: no key, one reply every 45 seconds.{" "}
                    <button class="link" onClick={() => { S.screen.value = "settings"; }}>Choose a smarter engine</button>
                </p>
            )}
        </div>
    );
}

export function Chat() {
    const chat = S.current.value;
    const busy = S.busy.value;
    const draft = S.draft.value;
    const scroller = useRef<HTMLDivElement>(null);
    const stick = useRef(true);

    const visible = chat?.messages.filter(m => m.role !== "system") ?? [];
    const empty = !visible.length;

    // Follow the reply as it streams in, unless the person scrolled up to read.
    useLayoutEffect(() => {
        const el = scroller.current;
        if (el && stick.current && !empty) el.scrollTop = el.scrollHeight;
    }, [draft, chat?.messages.length]);

    // Jump to the end when a chat opens or a new message is sent; a new chat starts at the top.
    useEffect(() => {
        stick.current = true;
        const el = scroller.current;
        if (el) el.scrollTop = empty ? 0 : el.scrollHeight;
    }, [chat?.id, chat?.messages.filter(m => m.role === "user").length]);

    return (
        <main class="chat" ref={scroller} onScroll={e => {
            const el = e.currentTarget as HTMLDivElement;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}>
            {empty ? <Empty /> : (
                <div class="thread">
                    {visible.map(m => m.role === "user"
                        ? <UserBubble key={m.id} msg={m} />
                        : m.role === "assistant"
                            ? <AssistantTurn key={m.id} msg={m} draft={busy?.msgId === m.id ? draft : null} />
                            : null)}
                </div>
            )}
        </main>
    );
}
