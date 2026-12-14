import type { Message } from "../api/types";
import { messages, setMessages } from "../state/store";
import { settings } from "./settings";
import type { Plugin } from "./types";

const store = (name: string) => settings.value.plugins[name] ?? {};

/* ------------------------------ ClearURLs ------------------------------ */

const TRACKING = [
    /^utm_\w+$/, /^fbclid$/, /^gclid$/, /^dclid$/, /^msclkid$/, /^mc_[ce]id$/, /^igshid$/, /^igsh$/, /^yclid$/,
    /^_hsenc$/, /^_hsmi$/, /^mkt_tok$/, /^ref_src$/, /^ref_url$/, /^si$/, /^feature$/, /^pp$/, /^spm$/,
    /^twclid$/, /^ttclid$/, /^s_cid$/, /^wickedid$/,
];
const ONLY_ON: Record<string, RegExp> = {
    si: /(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/i,
    feature: /(^|\.)(youtube\.com|youtu\.be)$/i,
    pp: /(^|\.)(youtube\.com|youtu\.be)$/i,
};

export function cleanUrl(raw: string) {
    let url: URL;
    try { url = new URL(raw); } catch { return raw; }
    let changed = false;
    for (const key of [...url.searchParams.keys()]) {
        if (!TRACKING.some(r => r.test(key))) continue;
        if (ONLY_ON[key] && !ONLY_ON[key].test(url.hostname)) continue;
        url.searchParams.delete(key);
        changed = true;
    }
    return changed ? url.toString() : raw;
}

export const cleanText = (t: string) => t.replace(/https?:\/\/[^\s<>]+[^\s<>.,:;"')\]!?]/g, cleanUrl);

const ClearURLs: Plugin = {
    name: "ClearURLs",
    description: "Removes tracking parameters (utm_, fbclid, si, …) from links you send.",
    enabledByDefault: true,
    beforeSend(msg) { msg.content = cleanText(msg.content); },
    beforeEdit(msg) { msg.content = cleanText(msg.content); },
};

/* ----------------------------- TextReplace ----------------------------- */

export function parseRules(text: string) {
    const rules: { find: string | RegExp; replace: string }[] = [];
    for (const line of text.split("\n")) {
        const i = line.indexOf("=>");
        if (i === -1 || line.trimStart().startsWith("#")) continue;
        const find = line.slice(0, i).trim(), replace = line.slice(i + 2).trim();
        if (!find) continue;
        const re = /^\/(.+)\/([gimsuy]*)$/.exec(find);
        if (!re) { rules.push({ find, replace }); continue; }
        try { rules.push({ find: new RegExp(re[1], re[2].includes("g") ? re[2] : re[2] + "g"), replace }); } catch { /* skip */ }
    }
    return rules;
}

const TextReplace: Plugin = {
    name: "TextReplace",
    description: "Find-and-replace rules for messages you send.",
    settings: {
        rules: { type: "string", multiline: true, label: "One rule per line: find => replace. Use /regex/flags for patterns.", placeholder: "teh => the\n/\\bu\\b/i => you", default: "" },
    },
    beforeSend(msg) {
        for (const r of parseRules(store("TextReplace").rules ?? ""))
            msg.content = typeof r.find === "string" ? msg.content.replaceAll(r.find, r.replace) : msg.content.replace(r.find, r.replace);
    },
};

/* ----------------------------- SilentTyping ---------------------------- */

const SilentTyping: Plugin = {
    name: "SilentTyping",
    description: "Others won't see \"… is typing\" while you type.",
    beforeTyping: () => false,
};

/* ---------------------------- NoReplyMention --------------------------- */

const NoReplyMention: Plugin = {
    name: "NoReplyMention",
    description: "Replies don't ping the person you reply to.",
    beforeSend(msg) {
        if (msg.message_reference) msg.allowed_mentions = { parse: ["users", "roles", "everyone"], replied_user: false };
    },
};

/* ---------------------------- MessageLogger ---------------------------- */

function findMessage(channelId: string, id: string): [Message[], number] {
    const list = messages.value[channelId] ?? [];
    return [list, list.findIndex(m => m.id === id)];
}

const MessageLogger: Plugin = {
    name: "MessageLogger",
    description: "Keeps deleted messages (shown in red) and the earlier text of edited messages while the app is open.",
    settings: {
        ignoreSelf: { type: "boolean", label: "Ignore my own messages", default: false },
    },
    onEvent(type, d) {
        const ignoreSelf = !!store("MessageLogger").ignoreSelf;
        if (type === "MESSAGE_DELETE") {
            const [list, i] = findMessage(d.channel_id, d.id);
            if (i === -1 || (ignoreSelf && list[i].author.id === localStorage.getItem("driftcord.me"))) return;
            const next = list.slice();
            next[i] = { ...list[i], deleted: true };
            setMessages(d.channel_id, next);
            return true;
        }
        if (type === "MESSAGE_UPDATE" && typeof d.content === "string") {
            const [list, i] = findMessage(d.channel_id, d.id);
            if (i === -1 || list[i].content === d.content) return;
            if (ignoreSelf && list[i].author.id === localStorage.getItem("driftcord.me")) return;
            const old = list[i];
            const next = list.slice();
            next[i] = { ...old, editHistory: [...(old.editHistory ?? []), { content: old.content, at: old.edited_timestamp ?? old.timestamp }] };
            setMessages(d.channel_id, next);
            // Default handling still applies the new content.
        }
    },
    messageClass: m => (m.deleted ? "msg-deleted" : undefined),
};

/* ----------------------------- HideBlocked ----------------------------- */

const HideMutedWords: Plugin = {
    name: "HideWords",
    description: "Collapses messages containing words you choose.",
    settings: {
        words: { type: "string", label: "Comma-separated words", default: "", placeholder: "spoiler, leak" },
    },
    messageClass(m) {
        const words = String(store("HideWords").words ?? "").split(",").map(w => w.trim().toLowerCase()).filter(Boolean);
        return words.some(w => m.content.toLowerCase().includes(w)) ? "msg-hidden-word" : undefined;
    },
};

export const builtinPlugins: Plugin[] = [ClearURLs, MessageLogger, NoReplyMention, SilentTyping, TextReplace, HideMutedWords];
