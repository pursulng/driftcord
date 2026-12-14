import { batch, computed, signal } from "@preact/signals";

import type { Channel, Guild, Message, User } from "../api/types";
import { ChannelType } from "../api/types";

export const me = signal<User | null>(null);
export const connection = signal<"connecting" | "connected" | "disconnected">("connecting");
export const guilds = signal<Guild[]>([]);
export const memberRoles = signal<Record<string, string[] | undefined>>({});
export const dms = signal<Channel[]>([]);
export const users = new Map<string, User>();

/** Messages per channel id, oldest first. */
export const messages = signal<Record<string, Message[]>>({});
/** Whether the oldest message in a channel has been loaded. */
export const reachedStart = signal<Record<string, boolean>>({});
export const typing = signal<Record<string, Record<string, number>>>({});
export const unread = signal<Record<string, number>>({});

export const selectedGuild = signal<string | "@me">("@me");
export const selectedChannel = signal<string | null>(null);
export const replyingTo = signal<Message | null>(null);
export const editing = signal<Message | null>(null);

export const channelById = computed(() => {
    const map = new Map<string, Channel>();
    for (const g of guilds.value) for (const c of g.channels) map.set(c.id, { ...c, guild_id: g.id });
    for (const c of dms.value) map.set(c.id, c);
    return map;
});

export const guildById = computed(() => new Map(guilds.value.map(g => [g.id, g])));

export function channelName(c: Channel): string {
    if (c.type === ChannelType.DM || c.type === ChannelType.GroupDM) {
        if (c.name) return c.name;
        const names = recipients(c).map(displayName);
        return names.join(", ") || "Unknown";
    }
    return c.name ?? "unknown";
}

export function recipients(c: Channel): User[] {
    if (c.recipients?.length) return c.recipients;
    return (c.recipient_ids ?? []).map(id => users.get(id)).filter((u): u is User => !!u);
}

export const displayName = (u: User) => u.global_name || u.username;

/* ----------------------------- mutations ----------------------------- */

export function setMessages(channelId: string, list: Message[]) {
    messages.value = { ...messages.value, [channelId]: list };
}

export function upsertMessage(msg: Message, mode: "append" | "replace" = "append") {
    const list = messages.value[msg.channel_id];
    if (!list) return; // channel not loaded; it will fetch fresh when opened
    const idx = list.findIndex(m => m.id === msg.id || (msg.nonce && m.nonce === msg.nonce && m.pending));
    if (idx === -1) {
        if (mode === "append") setMessages(msg.channel_id, [...list, msg]);
        return;
    }
    const next = list.slice();
    next[idx] = { ...list[idx], ...msg, pending: msg.pending };
    setMessages(msg.channel_id, next);
}

export function removeMessage(channelId: string, id: string) {
    const list = messages.value[channelId];
    if (list) setMessages(channelId, list.filter(m => m.id !== id));
}

export function setTyping(channelId: string, userId: string, until: number | null) {
    const ch = { ...(typing.value[channelId] ?? {}) };
    if (until) ch[userId] = until;
    else delete ch[userId];
    typing.value = { ...typing.value, [channelId]: ch };
}

export function markUnread(channelId: string) {
    unread.value = { ...unread.value, [channelId]: (unread.value[channelId] ?? 0) + 1 };
}

export function markRead(channelId: string) {
    if (!unread.value[channelId]) return;
    const next = { ...unread.value };
    delete next[channelId];
    unread.value = next;
}

export function resetState() {
    batch(() => {
        me.value = null;
        guilds.value = [];
        dms.value = [];
        messages.value = {};
        reachedStart.value = {};
        unread.value = {};
        selectedGuild.value = "@me";
        selectedChannel.value = null;
    });
    users.clear();
}
