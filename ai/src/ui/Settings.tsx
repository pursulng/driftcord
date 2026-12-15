import { useEffect, useState } from "preact/hooks";

import { claudeModels } from "../engines/claude";
import { listModels } from "../engines/openai";
import { baseUrl, PRESETS, preset, type Preset } from "../engines/presets";
import { PERSONAS } from "../personas";
import * as S from "../state";
import { EngineError } from "../types";
import { Icon } from "./icons";

const LIST_KEY = (id: string) => `drift-ai.models.${id}`;

function savedList(id: string): string[] {
    try { return JSON.parse(localStorage.getItem(LIST_KEY(id)) ?? "[]"); } catch { return []; }
}

/** The best default from a provider's list: the preferred model, else the newest that matches. */
function pickModel(list: string[], p: Preset): string | undefined {
    if (!list.length || list.includes(p.defaultModel)) return undefined;
    const skip = /lite|nano|image|tts|audio|live|embed|guard|transcrib|realtime|preview|exp|vision|search/i;
    const pool = list.filter(m => (!p.prefer || p.prefer.test(m)) && !skip.test(m));
    const version = (m: string) => (m.match(/\d+(\.\d+)?/g) ?? []).map(Number);
    pool.sort((a, b) => {
        const va = version(a), vb = version(b);
        for (let i = 0; i < Math.max(va.length, vb.length); i++) if ((vb[i] ?? 0) !== (va[i] ?? 0)) return (vb[i] ?? 0) - (va[i] ?? 0);
        return a.length - b.length;
    });
    return pool[0] ?? list[0];
}

function EngineSetup({ p }: { p: Preset }) {
    const s = S.settings.value;
    const key = s.keys[p.id] ?? "";
    const model = S.modelFor(s, p.id);
    const [list, setList] = useState<string[]>(() => savedList(p.id));
    const [check, setCheck] = useState<{ ok: boolean; text: string } | null>(null);
    const [checking, setChecking] = useState(false);
    const [reveal, setReveal] = useState(false);

    useEffect(() => { setList(savedList(p.id)); setCheck(null); }, [p.id]);

    async function test() {
        setChecking(true);
        setCheck(null);
        try {
            const ids = p.kind === "claude"
                ? await claudeModels(key.trim())
                : await listModels(p, baseUrl(p, s.customUrl), key.trim());
            setList(ids);
            localStorage.setItem(LIST_KEY(p.id), JSON.stringify(ids));
            const better = p.kind === "claude" ? undefined : pickModel(ids, p);
            if (better && !s.models[p.id]) S.setSettings({ models: { ...s.models, [p.id]: better } });
            setCheck({ ok: true, text: ids.length ? `It works. ${ids.length} models available.` : "It works." });
        } catch (e) {
            setCheck({ ok: false, text: e instanceof EngineError ? e.message : `That didn't work: ${(e as Error).message}` });
        }
        setChecking(false);
    }

    if (p.id === "free") {
        return <p class="setup-note">Nothing to set up. If replies fail, the free service may be busy or down; any of the other engines will work with a key.</p>;
    }

    const setKey = (v: string) => S.setSettings({ keys: { ...s.keys, [p.id]: v } });
    const setModel = (v: string) => S.setSettings({ models: { ...s.models, [p.id]: v.trim() } });

    return (
        <div class="setup">
            {p.id === "custom" && (
                <label class="field">
                    <span>Service URL</span>
                    <input type="url" inputMode="url" placeholder="https://api.example.com/v1" value={s.customUrl}
                        autocapitalize="off" autocorrect="off" spellcheck={false}
                        onInput={e => S.setSettings({ customUrl: (e.target as HTMLInputElement).value })} />
                    <small>The address that ends in /v1. Drift adds /chat/completions.</small>
                </label>
            )}
            <label class="field">
                <span>{p.keyLabel ?? "API key"}</span>
                <div class="key-row">
                    <input type={reveal ? "text" : "password"} value={key} placeholder="Paste your key"
                        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck={false}
                        onInput={e => setKey((e.target as HTMLInputElement).value)} />
                    <button class="btn ghost small" onClick={() => setReveal(!reveal)}>{reveal ? "Hide" : "Show"}</button>
                </div>
                {p.keyUrl && <small>Don't have one? <a href={p.keyUrl} target="_blank" rel="noopener noreferrer">Get a {p.name} key</a></small>}
            </label>
            <label class="field">
                <span>Model</span>
                {p.models ? (
                    <select value={model} onChange={e => setModel((e.target as HTMLSelectElement).value)}>
                        {[...p.models.map(m => m.id), ...list.filter(id => !p.models!.some(m => m.id === id) && /^claude-/.test(id))].map(id => (
                            <option key={id} value={id}>{p.models!.find(m => m.id === id)?.label ?? id}</option>
                        ))}
                    </select>
                ) : (
                    <>
                        <input list={`models-${p.id}`} value={model} placeholder="Model name" autocapitalize="off" autocorrect="off" spellcheck={false}
                            onChange={e => setModel((e.target as HTMLInputElement).value)} />
                        <datalist id={`models-${p.id}`}>{list.map(id => <option key={id} value={id} />)}</datalist>
                        <small>{list.length ? "Type to search the list, or enter any model name." : "Check the key to load the list of models."}</small>
                    </>
                )}
            </label>
            <div class="check-row">
                <button class="btn" disabled={checking || (p.needsKey && !key.trim()) || (p.id === "custom" && !s.customUrl.trim())} onClick={test}>
                    {checking ? "Checking…" : "Check key"}
                </button>
                {check && <span class={check.ok ? "ok" : "bad"} role="status">{check.text}</span>}
            </div>
        </div>
    );
}

export function Settings() {
    const s = S.settings.value;
    const p = preset(s.engine);
    const [about, setAbout] = useState(s.aboutMe);

    return (
        <div class="settings">
            <header class="bar">
                <h1>Settings</h1>
                <button class="btn small" onClick={() => { S.setSettings({ aboutMe: about }); S.screen.value = "chat"; }}>Done</button>
            </header>
            <div class="settings-body">
                <section>
                    <h2>Engine</h2>
                    <p class="section-note">The AI that writes the replies. Keys stay on this phone and are only sent to the service they belong to.</p>
                    <div class="engines" role="radiogroup" aria-label="Engine">
                        {PRESETS.map(e => (
                            <div key={e.id} class={`engine${e.id === p.id ? " on" : ""}`}>
                                <button role="radio" aria-checked={e.id === p.id} class="engine-pick" onClick={() => S.setSettings({ engine: e.id })}>
                                    <span class="dot" />
                                    <span class="engine-text">
                                        <b>{e.name}</b>
                                        <span>{e.blurb}</span>
                                    </span>
                                </button>
                                {e.id === p.id && <EngineSetup p={e} />}
                            </div>
                        ))}
                    </div>
                </section>

                <section>
                    <h2>Reply style</h2>
                    <div class="options" role="radiogroup" aria-label="Reply style">
                        {PERSONAS.map(x => (
                            <button key={x.id} role="radio" aria-checked={s.persona === x.id} class={`option${s.persona === x.id ? " on" : ""}`}
                                onClick={() => S.setSettings({ persona: x.id })}>
                                <span class="dot" />
                                <span class="engine-text"><b>{x.name}</b><span>{x.hint}</span></span>
                            </button>
                        ))}
                    </div>
                </section>

                <section>
                    <h2>About you</h2>
                    <label class="field">
                        <span class="sr">About you</span>
                        <textarea rows={4} value={about} placeholder="For example: I'm Sam, I'm studying biology, and I like short answers."
                            onInput={e => setAbout((e.target as HTMLTextAreaElement).value)}
                            onBlur={() => S.setSettings({ aboutMe: about })} />
                        <small>Shared with the AI at the start of every new chat.</small>
                    </label>
                </section>

                <section>
                    <h2>Your chats</h2>
                    <p class="section-note">Chats are saved on this phone only. There's no account and nothing to sign in to.</p>
                    <button class="btn danger" disabled={!S.chats.value.length}
                        onClick={() => { if (confirm("Delete all chats? This can't be undone.")) S.removeAllChats(); }}>
                        <Icon name="trash" size={18} /> Delete all chats
                    </button>
                </section>

                <section>
                    <h2>Put Drift on your Home Screen</h2>
                    <p class="section-note">In Safari, tap the Share button, then “Add to Home Screen”. Drift then opens full screen like any other app.</p>
                </section>
            </div>
        </div>
    );
}
