import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { ChannelType, type Message } from "../api/types";
import { can, computePermissions, SEND_MESSAGES } from "../state/permissions";
import { loadOlder, openChannel } from "../state/session";
import * as S from "../state/store";
import { ActionSheet } from "./ActionSheet";
import { Composer } from "./Composer";
import { MessageItem } from "./MessageItem";

function sameGroup(a: Message | undefined, b: Message) {
    if (!a || a.author.id !== b.author.id || a.deleted || b.referenced_message) return false;
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime() < 7 * 60_000;
}

function dayLabel(iso: string) {
    return new Date(iso).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function TypingBar({ channelId }: { channelId: string }) {
    const [, tick] = useState(0);
    useEffect(() => { const t = setInterval(() => tick(x => x + 1), 2000); return () => clearInterval(t); }, []);
    const now = Date.now();
    const names = Object.entries(S.typing.value[channelId] ?? {})
        .filter(([, until]) => until > now)
        .map(([id]) => { const u = S.users.get(id); return u ? S.displayName(u) : "Someone"; });
    if (!names.length) return <div class="typing" />;
    const text = names.length > 3 ? "Several people are typing…" : `${names.join(", ")} ${names.length > 1 ? "are" : "is"} typing…`;
    return <div class="typing"><span class="dots"><i /><i /><i /></span>{text}</div>;
}

export function Chat({ channelId, onBack }: { channelId: string; onBack: () => void }) {
    const channel = S.channelById.value.get(channelId);
    const list = S.messages.value[channelId];
    const scroller = useRef<HTMLDivElement>(null);
    const stick = useRef(true);
    const prevHeight = useRef(0);
    const loadingOlder = useRef(false);
    const [sheet, setSheet] = useState<Message | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        stick.current = true;
        setError("");
        openChannel(channelId).catch(e => setError(e.status === 403 ? "You don't have access to this channel." : e.message));
    }, [channelId]);

    // Keep the view pinned to the newest message, or steady while loading older ones.
    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el) return;
        if (loadingOlder.current) {
            el.scrollTop += el.scrollHeight - prevHeight.current;
            loadingOlder.current = false;
        } else if (stick.current) {
            el.scrollTop = el.scrollHeight;
        }
    }, [list]);

    async function onScroll() {
        const el = scroller.current!;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        if (el.scrollTop < 300 && !loadingOlder.current && !S.reachedStart.value[channelId] && list?.length) {
            loadingOlder.current = true;
            prevHeight.current = el.scrollHeight;
            await loadOlder(channelId).catch(() => { loadingOlder.current = false; });
        }
    }

    if (!channel) return null;
    const isDm = channel.type === ChannelType.DM || channel.type === ChannelType.GroupDM;
    const name = S.channelName(channel);
    const guild = channel.guild_id ? S.guildById.value.get(channel.guild_id) : undefined;
    const canSend = !guild || can(computePermissions(guild, channel, S.me.value!.id, S.memberRoles.value[guild.id]), SEND_MESSAGES);

    return (
        <div class="chat">
            <header class="chat-header">
                <button class="back" aria-label="Back" onClick={onBack}>‹</button>
                <div class="chat-title">
                    <span class="chat-name">{isDm ? name : `# ${name}`}</span>
                    {channel.topic && <span class="chat-topic">{channel.topic}</span>}
                </div>
                {S.connection.value !== "connected" && <span class="conn">{S.connection.value === "connecting" ? "Connecting…" : "Offline"}</span>}
            </header>

            <div class="messages" ref={scroller} onScroll={onScroll}>
                {S.reachedStart.value[channelId] && (
                    <div class="chan-start">
                        <h2>{isDm ? name : `Welcome to #${name}!`}</h2>
                        <p class="muted">This is the start of {isDm ? "your conversation" : "the channel"}.</p>
                    </div>
                )}
                {!list && !error && <div class="loading">Loading messages…</div>}
                {error && <div class="error pad">{error}</div>}
                {list?.map((m, i) => {
                    const prev = list[i - 1];
                    const newDay = !prev || new Date(prev.timestamp).toDateString() !== new Date(m.timestamp).toDateString();
                    return (
                        <div key={m.nonce && m.pending ? m.nonce : m.id}>
                            {newDay && <div class="day"><span>{dayLabel(m.timestamp)}</span></div>}
                            <MessageItem msg={m} grouped={!newDay && sameGroup(prev, m)} guildId={channel.guild_id}
                                onPress={setSheet} onChannel={id => { S.selectedChannel.value = id; }} />
                        </div>
                    );
                })}
            </div>

            <TypingBar channelId={channelId} />
            <Composer channelId={channelId} placeholder={`Message ${isDm ? "@" : "#"}${name}`}
                disabled={canSend ? undefined : "You don't have permission to send messages here."} />
            {sheet && <ActionSheet msg={sheet} onClose={() => setSheet(null)} />}
        </div>
    );
}
