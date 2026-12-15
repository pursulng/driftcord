import { useEffect, useRef, useState } from "preact/hooks";

import { preset } from "../engines/presets";
import { toJpeg } from "../images";
import * as S from "../state";
import { Icon } from "./icons";

const MAX_IMAGES = 4;

export function Composer() {
    const [text, setText] = useState("");
    const [images, setImages] = useState<string[]>([]);
    const [note, setNote] = useState("");
    const ref = useRef<HTMLTextAreaElement>(null);
    const file = useRef<HTMLInputElement>(null);
    const s = S.settings.value;
    const p = preset(s.engine);
    const busy = !!S.busy.value;
    const canThink = p.kind === "claude" || !!p.reasoningEffort;
    const canSearch = p.kind === "claude";

    // Grow with the text, up to a limit.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
    }, [text]);

    // A new chat starts with the keyboard ready, except on first load on a phone.
    useEffect(() => {
        if (!S.currentId.value && matchMedia("(hover: hover)").matches) ref.current?.focus();
    }, [S.currentId.value]);

    async function pick(e: Event) {
        const input = e.target as HTMLInputElement;
        const files = [...(input.files ?? [])].slice(0, MAX_IMAGES - images.length);
        input.value = "";
        try {
            const added = await Promise.all(files.map(toJpeg));
            setImages(prev => [...prev, ...added].slice(0, MAX_IMAGES));
            setNote("");
        } catch {
            setNote("That image couldn't be opened. Try a JPEG or PNG.");
        }
    }

    function submit() {
        if (busy || (!text.trim() && !images.length)) return;
        if (images.length && !p.vision) {
            setNote(`${p.name} can't read images. Pick another engine in Settings, or remove the image.`);
            return;
        }
        S.send(text.trim(), images);
        setText("");
        setImages([]);
        setNote("");
    }

    return (
        <div class="composer-wrap">
            <div class="composer">
                {images.length > 0 && (
                    <div class="attach-row">
                        {images.map((src, i) => (
                            <div class="attach" key={i}>
                                <img src={src} alt={`Image ${i + 1}`} />
                                <button aria-label="Remove image" onClick={() => setImages(images.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>
                            </div>
                        ))}
                    </div>
                )}
                <textarea ref={ref} rows={1} value={text} placeholder="Ask anything" enterkeyhint="send" aria-label="Message"
                    onInput={e => setText((e.target as HTMLTextAreaElement).value)}
                    onKeyDown={e => {
                        // Enter sends on hardware keyboards; Shift+Enter adds a line.
                        if (e.key === "Enter" && !e.shiftKey && !(e as KeyboardEvent).isComposing && matchMedia("(hover: hover)").matches) {
                            e.preventDefault();
                            submit();
                        }
                    }} />
                <div class="tools">
                    {p.vision && (
                        <button class="tool" aria-label="Add a photo" disabled={images.length >= MAX_IMAGES} onClick={() => file.current?.click()}>
                            <Icon name="image" size={20} />
                        </button>
                    )}
                    {canThink && (
                        <button class={`chip${s.think ? " on" : ""}`} aria-pressed={s.think} onClick={() => S.setSettings({ think: !s.think })}>
                            <Icon name="think" size={17} /> Think
                        </button>
                    )}
                    {canSearch && (
                        <button class={`chip${s.web ? " on" : ""}`} aria-pressed={s.web} onClick={() => S.setSettings({ web: !s.web })}>
                            <Icon name="globe" size={17} /> Web
                        </button>
                    )}
                    <span class="spacer" />
                    {busy ? (
                        <button class="send stop" aria-label="Stop" onClick={S.stop}><span class="stop-square" /></button>
                    ) : (
                        <button class="send" aria-label="Send" disabled={!text.trim() && !images.length}
                            onMouseDown={e => e.preventDefault()} onClick={submit}>
                            <Icon name="send" size={20} />
                        </button>
                    )}
                </div>
                <input ref={file} type="file" accept="image/*" multiple hidden onChange={pick} />
            </div>
            {note && <p class="composer-note" role="alert">{note}</p>}
        </div>
    );
}
