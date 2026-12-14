import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { editMessage, resetTypingThrottle, sendMessage, sendTyping } from "../state/session";
import * as S from "../state/store";

export function Composer({ channelId, placeholder, disabled }: { channelId: string; placeholder: string; disabled?: string }) {
    const [text, setText] = useState("");
    const ref = useRef<HTMLTextAreaElement>(null);
    const reply = S.replyingTo.value;
    const editing = S.editing.value;

    // Layout effect, so the old text is in place before anything else can be typed.
    useLayoutEffect(() => {
        if (editing) {
            setText(editing.content);
            ref.current?.focus();
        }
    }, [editing]);

    useEffect(() => { if (reply) ref.current?.focus(); }, [reply]);

    // Grow with the text, up to a limit.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    }, [text]);

    async function submit() {
        const content = text;
        if (!content.trim()) return;
        setText("");
        resetTypingThrottle();
        try {
            if (editing) {
                S.editing.value = null;
                await editMessage(editing, content);
            } else {
                const r = S.replyingTo.value;
                S.replyingTo.value = null;
                await sendMessage(channelId, content, r);
            }
        } catch (e) {
            alert((e as Error).message);
        }
    }

    if (disabled) return <div class="composer disabled">{disabled}</div>;

    return (
        <div class="composer-wrap">
            {(reply || editing) && (
                <div class="composer-context">
                    <span>{editing ? "Editing message" : <>Replying to <b>{S.displayName(reply!.author)}</b></>}</span>
                    <button aria-label="Cancel" onClick={() => { S.replyingTo.value = null; if (editing) { S.editing.value = null; setText(""); } }}>✕</button>
                </div>
            )}
            <div class="composer">
                <textarea ref={ref} rows={1} value={text} placeholder={placeholder} enterkeyhint="send"
                    onInput={e => { setText((e.target as HTMLTextAreaElement).value); sendTyping(channelId); }}
                    onKeyDown={e => {
                        // Enter sends on hardware keyboards; Shift+Enter adds a line.
                        if (e.key === "Enter" && !e.shiftKey && !(e as any).isComposing) { e.preventDefault(); submit(); }
                    }} />
                <button class="send" aria-label="Send" disabled={!text.trim()} onMouseDown={e => e.preventDefault()} onClick={submit}>
                    <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6l-.1 6.5L15 12 3.3 13.9z" /></svg>
                </button>
            </div>
        </div>
    );
}
