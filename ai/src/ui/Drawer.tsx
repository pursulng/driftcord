import { modelLabel, preset } from "../engines/presets";
import * as S from "../state";
import type { Chat, Settings } from "../types";
import { Icon } from "./icons";

/** "Free engine", "Claude Opus 5.5", "Gemini: gemini-flash-latest". */
export function engineLabel(s: Settings) {
    if (s.engine === "free") return "Free engine";
    const model = modelLabel(s.engine, S.modelFor(s));
    const name = preset(s.engine).name;
    return model.toLowerCase().includes(name.split(" ")[0].toLowerCase()) ? model : `${name}: ${model}`;
}

function group(chats: Chat[]) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const today = start.getTime(), yesterday = today - 864e5, week = today - 6 * 864e5;
    const groups: [string, Chat[]][] = [["Today", []], ["Yesterday", []], ["This week", []], ["Earlier", []]];
    for (const c of chats) {
        const i = c.updatedAt >= today ? 0 : c.updatedAt >= yesterday ? 1 : c.updatedAt >= week ? 2 : 3;
        groups[i][1].push(c);
    }
    return groups.filter(([, list]) => list.length);
}

export function Drawer() {
    const open = S.drawerOpen.value;
    const s = S.settings.value;
    return (
        <div class={`drawer-layer${open ? " open" : ""}`} aria-hidden={!open}>
            <div class="scrim" onClick={() => { S.drawerOpen.value = false; }} />
            <nav class="drawer" aria-label="Chats">
                <div class="drawer-head">
                    <span class="wordmark">Drift</span>
                    <button class="btn small" onClick={S.newChat}><Icon name="compose" size={18} /> New chat</button>
                </div>
                <div class="drawer-list">
                    {!S.chats.value.length && <p class="drawer-empty">Your chats will show up here. They're saved on this phone only.</p>}
                    {group(S.chats.value).map(([label, list]) => (
                        <section key={label}>
                            <h2>{label}</h2>
                            {list.map(c => (
                                <div key={c.id} class={`chat-row${c.id === S.currentId.value ? " on" : ""}`}>
                                    <button class="chat-open" onClick={() => S.openChat(c.id)}>{c.title}</button>
                                    <button class="chat-del" aria-label={`Delete “${c.title}”`}
                                        onClick={() => { if (confirm(`Delete “${c.title}”?`)) S.removeChat(c.id); }}>
                                        <Icon name="trash" size={18} />
                                    </button>
                                </div>
                            ))}
                        </section>
                    ))}
                </div>
                <button class="drawer-foot" onClick={() => { S.screen.value = "settings"; S.drawerOpen.value = false; }}>
                    <Icon name="gear" size={20} />
                    <span>Settings</span>
                    <span class="muted">{engineLabel(s)}</span>
                </button>
            </nav>
        </div>
    );
}
