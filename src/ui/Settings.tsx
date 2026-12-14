import { useState } from "preact/hooks";

import { isEnabled, plugins } from "../plugins";
import { settings, updatePluginSettings, updateSettings, type AppSettings } from "../plugins/settings";
import type { Plugin } from "../plugins/types";
import { logout } from "../state/session";
import * as S from "../state/store";
import { avatarUrl } from "./util";

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
    return <button role="switch" aria-checked={on} aria-label={label} class={`switch ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;
}

function PluginCard({ p }: { p: Plugin }) {
    const [open, setOpen] = useState(false);
    const store = settings.value.plugins[p.name] ?? {};
    const value = (k: string) => store[k] ?? p.settings![k].default;
    return (
        <div class="card">
            <div class="card-row">
                <div class="card-text">
                    <div class="card-title">{p.name}</div>
                    <div class="muted small">{p.description}</div>
                </div>
                {p.settings && <button class="icon-btn" aria-label={`${p.name} settings`} onClick={() => setOpen(!open)}>⚙︎</button>}
                <Switch label={p.name} on={isEnabled(p)} onChange={v => updatePluginSettings(p.name, { enabled: v })} />
            </div>
            {open && p.settings && Object.entries(p.settings).map(([k, s]) => (
                <label key={k} class="field">
                    <span class="muted small">{s.label}</span>
                    {s.type === "boolean" ? (
                        <Switch label={s.label} on={!!value(k)} onChange={v => updatePluginSettings(p.name, { [k]: v })} />
                    ) : s.type === "select" ? (
                        <select value={value(k)} onChange={e => updatePluginSettings(p.name, { [k]: (e.target as HTMLSelectElement).value })}>
                            {s.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                    ) : s.multiline ? (
                        <textarea rows={4} placeholder={s.placeholder} value={value(k)} onInput={e => updatePluginSettings(p.name, { [k]: (e.target as HTMLTextAreaElement).value })} />
                    ) : (
                        <input placeholder={s.placeholder} value={value(k)} onInput={e => updatePluginSettings(p.name, { [k]: (e.target as HTMLInputElement).value })} />
                    )}
                </label>
            ))}
        </div>
    );
}

const THEMES: { id: AppSettings["theme"]; label: string }[] = [
    { id: "dark", label: "Dark" }, { id: "midnight", label: "Midnight" }, { id: "light", label: "Light" },
];
const ACCENTS = ["#7c5cff", "#5865f2", "#22c55e", "#f97316", "#ec4899", "#06b6d4", "#eab308"];

export function Settings({ onClose }: { onClose: () => void }) {
    const s = settings.value;
    const u = S.me.value;
    const [links, setLinks] = useState(s.themeLinks.join("\n"));

    return (
        <div class="settings">
            <header class="chat-header">
                <button class="back" aria-label="Back" onClick={onClose}>‹</button>
                <div class="chat-title"><span class="chat-name">Settings</span></div>
            </header>
            <div class="settings-body">
                {u && (
                    <div class="card account">
                        <img src={avatarUrl(u, 96)} alt="" />
                        <div class="card-text">
                            <div class="card-title">{S.displayName(u)}</div>
                            <div class="muted small">@{u.username}</div>
                        </div>
                        <button class="btn danger" onClick={() => confirm("Log out of Driftcord on this device?") && logout()}>Log out</button>
                    </div>
                )}

                <h3>Plugins</h3>
                {plugins.map(p => <PluginCard key={p.name} p={p} />)}

                <h3>Appearance</h3>
                <div class="card">
                    <div class="segmented">
                        {THEMES.map(t => <button key={t.id} class={s.theme === t.id ? "on" : ""} onClick={() => updateSettings({ theme: t.id })}>{t.label}</button>)}
                    </div>
                    <div class="swatches">
                        {ACCENTS.map(c => <button key={c} aria-label={`Accent ${c}`} class={`swatch ${s.accent === c ? "on" : ""}`} style={{ background: c }} onClick={() => updateSettings({ accent: c })} />)}
                        <input type="color" aria-label="Custom accent" value={s.accent} onInput={e => updateSettings({ accent: (e.target as HTMLInputElement).value })} />
                    </div>
                    <div class="card-row">
                        <div class="card-text"><div class="card-title">Compact messages</div></div>
                        <Switch label="Compact messages" on={s.compact} onChange={v => updateSettings({ compact: v })} />
                    </div>
                </div>

                <h3>QuickCSS</h3>
                <div class="card">
                    <p class="muted small">CSS applied on top of the app, live as you type.</p>
                    <textarea class="code" rows={8} spellcheck={false} placeholder=".msg .author { color: hotpink; }" value={s.quickCss}
                        onInput={e => updateSettings({ quickCss: (e.target as HTMLTextAreaElement).value })} />
                </div>

                <h3>Online themes</h3>
                <div class="card">
                    <p class="muted small">One https stylesheet URL per line.</p>
                    <textarea class="code" rows={3} placeholder="https://example.com/theme.css" value={links} onInput={e => setLinks((e.target as HTMLTextAreaElement).value)} />
                    <button class="btn" onClick={() => updateSettings({ themeLinks: links.split("\n").map(l => l.trim()).filter(l => l.startsWith("https://")) })}>Apply themes</button>
                </div>

                <p class="muted small center">Driftcord 0.1.0 · Not affiliated with Discord.</p>
            </div>
        </div>
    );
}
