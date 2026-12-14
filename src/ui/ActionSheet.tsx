import type { Message } from "../api/types";
import { deleteMessage, toggleReaction } from "../state/session";
import * as S from "../state/store";

const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

export function ActionSheet({ msg, onClose }: { msg: Message; onClose: () => void }) {
    const mine = msg.author.id === S.me.value?.id;
    const act = (fn: () => void | Promise<unknown>) => async () => {
        onClose();
        try { await fn(); } catch (e) { alert((e as Error).message); }
    };
    return (
        <div class="sheet-backdrop" onClick={onClose}>
            <div class="sheet" role="dialog" aria-label="Message actions" onClick={e => e.stopPropagation()}>
                <div class="sheet-grip" />
                <div class="quick-reacts">
                    {QUICK.map(e => (
                        <button key={e} onClick={act(() => toggleReaction(msg, { id: null, name: e }, !!msg.reactions?.find(r => r.emoji.name === e && r.me)))}>{e}</button>
                    ))}
                </div>
                {!msg.deleted && <button class="sheet-item" onClick={act(() => { S.replyingTo.value = msg; S.editing.value = null; })}>↩︎ Reply</button>}
                {msg.content && <button class="sheet-item" onClick={act(() => navigator.clipboard.writeText(msg.content))}>⧉ Copy text</button>}
                <button class="sheet-item" onClick={act(() => navigator.clipboard.writeText(msg.id))}># Copy message ID</button>
                {mine && !msg.deleted && msg.content && <button class="sheet-item" onClick={act(() => { S.editing.value = msg; S.replyingTo.value = null; })}>✎ Edit</button>}
                {mine && !msg.deleted && (
                    <button class="sheet-item danger" onClick={act(async () => { if (confirm("Delete this message?")) await deleteMessage(msg); })}>🗑 Delete</button>
                )}
                <button class="sheet-item cancel" onClick={onClose}>Cancel</button>
            </div>
        </div>
    );
}
