import { batch } from "@preact/signals";

import { clearToken, getToken } from "../api/config";
import { Gateway } from "../api/gateway";
import { api } from "../api/rest";
import type { Channel, Guild, Message, User } from "../api/types";
import { allowTyping, runBeforeEdit, runBeforeSend, runOnEvent } from "../plugins";
import type { OutgoingMessage } from "../plugins/types";
import * as S from "./store";

let gateway: Gateway | undefined;
export const loggedOut = { handler: () => { } };

/** Normalizes guilds from either READY format (plain or with `properties`). */
function normalizeGuild(g: any): Guild {
    const props = g.properties ?? g;
    return {
        id: g.id,
        name: props.name,
        icon: props.icon ?? null,
        owner_id: props.owner_id,
        roles: g.roles ?? [],
        channels: (g.channels ?? []).map((c: Channel) => ({ ...c, guild_id: g.id })),
    };
}

function onReady(d: any) {
    const self: User = d.user;
    localStorage.setItem("driftcord.me", self.id);
    for (const u of d.users ?? []) S.users.set(u.id, u);

    const roles: Record<string, string[] | undefined> = {};
    (d.guilds ?? []).forEach((g: any, i: number) => {
        const merged = d.merged_members?.[i]?.find((m: any) => m.user_id === self.id) ?? d.merged_members?.[i]?.[0];
        const listed = g.members?.find((m: any) => (m.user?.id ?? m.user_id) === self.id);
        roles[g.id] = (merged ?? listed)?.roles;
    });

    const dmList: Channel[] = (d.private_channels ?? []).slice()
        .sort((a: Channel, b: Channel) => (BigInt(b.last_message_id ?? 0) > BigInt(a.last_message_id ?? 0) ? 1 : -1));

    batch(() => {
        S.me.value = self;
        S.guilds.value = (d.guilds ?? []).filter((g: any) => !g.unavailable).map(normalizeGuild);
        S.memberRoles.value = roles;
        S.dms.value = dmList;
    });
}

function touchDm(channelId: string, messageId: string) {
    const i = S.dms.value.findIndex(c => c.id === channelId);
    if (i === -1) return;
    const c = { ...S.dms.value[i], last_message_id: messageId };
    S.dms.value = [c, ...S.dms.value.filter((_, j) => j !== i)];
}

function handleEvent(type: string, d: any) {
    if (runOnEvent(type, d)) return;

    switch (type) {
        case "READY": onReady(d); break;
        case "GUILD_CREATE":
            if (!d.unavailable) S.guilds.value = [...S.guilds.value.filter(g => g.id !== d.id), normalizeGuild(d)];
            break;
        case "GUILD_DELETE":
            if (!d.unavailable) S.guilds.value = S.guilds.value.filter(g => g.id !== d.id);
            break;
        case "CHANNEL_CREATE":
        case "CHANNEL_UPDATE":
        case "CHANNEL_DELETE": {
            if (!d.guild_id) {
                const rest = S.dms.value.filter(c => c.id !== d.id);
                S.dms.value = type === "CHANNEL_DELETE" ? rest : [d, ...rest];
                break;
            }
            S.guilds.value = S.guilds.value.map(g => {
                if (g.id !== d.guild_id) return g;
                const channels = g.channels.filter(c => c.id !== d.id);
                return { ...g, channels: type === "CHANNEL_DELETE" ? channels : [...channels, d] };
            });
            break;
        }
        case "MESSAGE_CREATE": {
            const msg = d as Message;
            S.upsertMessage(msg);
            S.setTyping(msg.channel_id, msg.author.id, null);
            touchDm(msg.channel_id, msg.id);
            if (msg.channel_id !== S.selectedChannel.value && msg.author.id !== S.me.value?.id) S.markUnread(msg.channel_id);
            break;
        }
        case "MESSAGE_UPDATE":
            S.upsertMessage(d, "replace");
            break;
        case "MESSAGE_DELETE":
            S.removeMessage(d.channel_id, d.id);
            break;
        case "MESSAGE_DELETE_BULK":
            for (const id of d.ids) S.removeMessage(d.channel_id, id);
            break;
        case "TYPING_START":
            if (d.user_id !== S.me.value?.id) {
                if (d.member?.user) S.users.set(d.user_id, d.member.user);
                S.setTyping(d.channel_id, d.user_id, Date.now() + 10_000);
            }
            break;
        case "MESSAGE_REACTION_ADD":
        case "MESSAGE_REACTION_REMOVE": {
            const list = S.messages.value[d.channel_id];
            const msg = list?.find(m => m.id === d.message_id);
            if (!msg) break;
            const add = type === "MESSAGE_REACTION_ADD" ? 1 : -1;
            const mine = d.user_id === S.me.value?.id;
            const key = d.emoji.id ?? d.emoji.name;
            const reactions = (msg.reactions ?? []).map(r => ({ ...r }));
            let r = reactions.find(x => (x.emoji.id ?? x.emoji.name) === key);
            if (!r && add > 0) reactions.push((r = { count: 0, me: false, emoji: d.emoji }));
            if (r) {
                r.count += add;
                if (mine) r.me = add > 0;
            }
            S.upsertMessage({ ...msg, reactions: reactions.filter(x => x.count > 0) }, "replace");
            break;
        }
    }
}

export function startSession() {
    const token = getToken();
    if (!token) return;
    gateway = new Gateway(token, handleEvent);
    gateway.onStatus = s => { S.connection.value = s; };
    gateway.onFatal = () => logout();
    gateway.connect();
}

export function logout() {
    gateway?.close();
    gateway = undefined;
    clearToken();
    localStorage.removeItem("driftcord.me");
    S.resetState();
    loggedOut.handler();
}

/* ------------------------------ actions ------------------------------ */

export async function openChannel(channelId: string) {
    S.selectedChannel.value = channelId;
    S.markRead(channelId);
    const channel = S.channelById.value.get(channelId);
    if (channel?.guild_id) gateway?.subscribeGuild(channel.guild_id);
    if (S.messages.value[channelId]) return;

    const list = await api<Message[]>(`/channels/${channelId}/messages?limit=50`);
    S.setMessages(channelId, list.reverse());
    if (list.length < 50) S.reachedStart.value = { ...S.reachedStart.value, [channelId]: true };
}

export async function loadOlder(channelId: string) {
    const list = S.messages.value[channelId];
    if (!list?.length || S.reachedStart.value[channelId]) return;
    const older = await api<Message[]>(`/channels/${channelId}/messages?limit=50&before=${list[0].id}`);
    S.setMessages(channelId, [...older.reverse(), ...(S.messages.value[channelId] ?? [])]);
    if (older.length < 50) S.reachedStart.value = { ...S.reachedStart.value, [channelId]: true };
}

export async function sendMessage(channelId: string, content: string, replyTo?: Message | null) {
    const msg: OutgoingMessage = { content };
    if (replyTo) msg.message_reference = { message_id: replyTo.id };
    if (!runBeforeSend(msg, channelId) || !msg.content.trim()) return;

    const nonce = String(BigInt(Date.now() - 1420070400000) << 22n);
    const author = S.me.value!;
    S.upsertMessage({
        id: nonce, nonce, channel_id: channelId, author, content: msg.content, timestamp: new Date().toISOString(),
        edited_timestamp: null, attachments: [], embeds: [], mentions: [], type: replyTo ? 19 : 0,
        referenced_message: replyTo ?? undefined, pending: "sending",
    });
    try {
        const sent = await api<Message>(`/channels/${channelId}/messages`, { method: "POST", body: { ...msg, nonce } });
        S.upsertMessage({ ...sent, nonce, pending: undefined }, "replace");
    } catch (e) {
        const list = S.messages.value[channelId] ?? [];
        S.setMessages(channelId, list.map(m => (m.nonce === nonce && m.pending ? { ...m, pending: "failed" } : m)));
        throw e;
    }
}

export async function editMessage(msg: Message, content: string) {
    const body = { content };
    runBeforeEdit(body, msg.channel_id);
    const updated = await api<Message>(`/channels/${msg.channel_id}/messages/${msg.id}`, { method: "PATCH", body });
    S.upsertMessage(updated, "replace");
}

export async function deleteMessage(msg: Message) {
    await api(`/channels/${msg.channel_id}/messages/${msg.id}`, { method: "DELETE" });
    S.removeMessage(msg.channel_id, msg.id);
}

export async function toggleReaction(msg: Message, emoji: { id: string | null; name: string }, mine: boolean) {
    const e = encodeURIComponent(emoji.id ? `${emoji.name}:${emoji.id}` : emoji.name);
    await api(`/channels/${msg.channel_id}/messages/${msg.id}/reactions/${e}/@me`, { method: mine ? "DELETE" : "PUT" });
}

let lastTyping = 0;
export function sendTyping(channelId: string) {
    if (Date.now() - lastTyping < 8000 || !allowTyping(channelId)) return;
    lastTyping = Date.now();
    api(`/channels/${channelId}/typing`, { method: "POST" }).catch(() => { });
}
export const resetTypingThrottle = () => { lastTyping = 0; };
