import { computed, signal } from "@preact/signals";

import * as db from "./db";
import { runClaude } from "./engines/claude";
import { runOpenAI } from "./engines/openai";
import { preset } from "./engines/presets";
import { styleChange, systemPrompt } from "./personas";
import { EngineError, type AssistantMsg, type Chat, type Draft, type EngineRequest, type Msg, type Settings, type UserMsg } from "./types";

const SETTINGS_KEY = "drift-ai.settings";
const DEFAULTS: Settings = {
    engine: "free", keys: {}, models: {}, customUrl: "", persona: "default", aboutMe: "", think: false, web: true,
};

function loadSettings(): Settings {
    try {
        return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") };
    } catch {
        return { ...DEFAULTS };
    }
}

export const settings = signal<Settings>(loadSettings());
export function setSettings(patch: Partial<Settings>) {
    settings.value = { ...settings.value, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value));
}

/** The model the current engine will use. */
export const modelFor = (s: Settings, engine = s.engine) => s.models[engine] || preset(engine).defaultModel;

export const chats = signal<Chat[]>([]);
export const currentId = signal<string | null>(null);
export const current = computed(() => chats.value.find(c => c.id === currentId.value) ?? null);
export const loaded = signal(false);

/** The reply being written right now, if any. */
export const busy = signal<{ chatId: string; msgId: string } | null>(null);
export const draft = signal<Draft | null>(null);
let controller: AbortController | undefined;

export const screen = signal<"chat" | "settings">("chat");
export const drawerOpen = signal(false);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export async function loadChats() {
    try {
        const all = await db.allChats();
        chats.value = all.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
        // Private browsing or storage turned off: chats just won't be kept.
    }
    loaded.value = true;
}

const find = (id: string) => chats.value.find(c => c.id === id);

function update(id: string, fn: (c: Chat) => Chat, save = true) {
    let next: Chat | undefined;
    chats.value = chats.value.map(c => c.id === id ? (next = fn(c)) : c);
    if (save && next) db.saveChat(next).catch(() => { });
}

export function newChat() {
    stop();
    currentId.value = null;
    drawerOpen.value = false;
    screen.value = "chat";
}

export function openChat(id: string) {
    currentId.value = id;
    drawerOpen.value = false;
    screen.value = "chat";
}

export function removeChat(id: string) {
    if (busy.value?.chatId === id) stop();
    chats.value = chats.value.filter(c => c.id !== id);
    if (currentId.value === id) currentId.value = null;
    db.deleteChat(id).catch(() => { });
}

export function removeAllChats() {
    stop();
    chats.value = [];
    currentId.value = null;
    db.deleteAllChats().catch(() => { });
}

const titleFrom = (text: string, images: string[]) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t) return images.length > 1 ? "Images" : "Image";
    return t.length > 48 ? `${t.slice(0, 46).trimEnd()}…` : t;
};

/** Messages to add for a new user turn, with a style change if the person switched styles. */
function userTurn(chat: Chat, text: string, images: string[]): Msg[] {
    const now = Date.now();
    const s = settings.value;
    const out: Msg[] = [{ id: uid(), role: "user", text, images: images.length ? images : undefined, at: now }];
    if (chat.persona !== s.persona) out.push({ id: uid(), role: "system", text: styleChange(s.persona), at: now });
    return out;
}

export async function send(text: string, images: string[] = []) {
    if (busy.value || (!text.trim() && !images.length)) return;
    const s = settings.value;
    let chat = current.value;
    if (!chat) {
        const now = Date.now();
        chat = {
            id: uid(), title: titleFrom(text, images), createdAt: now, updatedAt: now,
            system: systemPrompt(s.persona, s.aboutMe), persona: s.persona, messages: [],
        };
        chats.value = [chat, ...chats.value];
        currentId.value = chat.id;
    }
    const added = userTurn(chat, text, images);
    update(chat.id, c => ({ ...c, persona: s.persona, messages: [...c.messages, ...added], updatedAt: Date.now() }));
    // Newest chat first in the list.
    chats.value = [find(chat.id)!, ...chats.value.filter(c => c.id !== chat!.id)];
    await reply(chat.id);
}

/** Write a new reply in place of an earlier one. */
export async function regenerate(msgId: string) {
    const chat = current.value;
    if (busy.value || !chat) return;
    const i = chat.messages.findIndex(m => m.id === msgId);
    if (i < 0) return;
    update(chat.id, c => ({ ...c, messages: c.messages.slice(0, i) }));
    await reply(chat.id);
}

/** Change an earlier message and continue the chat from there. */
export async function editAndResend(msgId: string, text: string) {
    const chat = current.value;
    if (busy.value || !chat) return;
    const i = chat.messages.findIndex(m => m.id === msgId);
    const old = chat.messages[i] as UserMsg | undefined;
    if (!old || old.role !== "user") return;
    const kept = chat.messages.slice(0, i);
    const added = userTurn({ ...chat, messages: kept }, text, old.images ?? []);
    update(chat.id, c => ({ ...c, persona: settings.value.persona, messages: [...kept, ...added], updatedAt: Date.now() }));
    await reply(chat.id);
}

export function stop() {
    controller?.abort();
}

async function reply(chatId: string) {
    const s = settings.value;
    const engine = s.engine;
    const p = preset(engine);
    const model = modelFor(s);
    const chat = find(chatId)!;
    const history = chat.messages;
    const msg: AssistantMsg = { id: uid(), role: "assistant", text: "", engine, model, at: Date.now() };
    update(chatId, c => ({ ...c, messages: [...c.messages, msg] }), false);

    const ctrl = new AbortController();
    controller = ctrl;
    busy.value = { chatId, msgId: msg.id };
    draft.value = { text: "" };
    let last: Draft = { text: "" };
    const req: EngineRequest = {
        chat, history, model,
        key: (s.keys[engine] ?? "").trim(),
        think: s.think,
        web: s.web,
        signal: ctrl.signal,
        onDraft: d => { last = d; if (!ctrl.signal.aborted) draft.value = d; },
    };

    let done: AssistantMsg;
    let container: Chat["container"];
    try {
        const out = p.kind === "claude" ? await runClaude(req) : await runOpenAI(req, engine, s.customUrl);
        container = "container" in out ? (out as { container?: Chat["container"] }).container : undefined;
        done = { ...msg, text: out.text, thinking: out.thinking, thinkingMs: out.thinkingMs, sources: out.sources, raw: out.raw, partial: out.partial };
    } catch (e) {
        const stopped = ctrl.signal.aborted;
        done = {
            ...msg, text: last.text, thinking: last.thinking, thinkingMs: last.thinkingMs, sources: last.sources,
            partial: !!last.text,
            error: stopped
                ? (last.text ? undefined : "You stopped this reply.")
                : e instanceof EngineError ? e.message : `Something went wrong: ${(e as Error).message}`,
        };
    }
    if (controller === ctrl) controller = undefined;
    busy.value = null;
    draft.value = null;
    if (!find(chatId)) return; // deleted while it was writing
    update(chatId, c => ({
        ...c,
        container: container ?? c.container,
        messages: c.messages.map(m => m.id === msg.id ? done : m),
        updatedAt: Date.now(),
    }));
}

// Keep what was written so far if the app is closed mid-reply.
document.addEventListener("visibilitychange", () => {
    const b = busy.value;
    if (document.visibilityState !== "hidden" || !b || !draft.value?.text) return;
    const c = find(b.chatId);
    if (!c) return;
    const d = draft.value;
    db.saveChat({
        ...c,
        messages: c.messages.map(m => m.id === b.msgId && m.role === "assistant"
            ? { ...m, text: d.text, thinking: d.thinking, sources: d.sources, partial: true, error: "This reply was cut off when the app closed." }
            : m),
    }).catch(() => { });
});
