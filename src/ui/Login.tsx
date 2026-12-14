import { useState } from "preact/hooks";

import { setToken } from "../api/config";
import { api, ApiError } from "../api/rest";
import { Logo } from "./Logo";

export function Login({ onLogin }: { onLogin: () => void }) {
    const [token, setValue] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [help, setHelp] = useState(false);

    async function submit(e: Event) {
        e.preventDefault();
        const t = token.trim().replace(/^"|"$/g, "");
        if (!t) return;
        setBusy(true);
        setError("");
        try {
            await api("/users/@me", { token: t });
            setToken(t);
            onLogin();
        } catch (err) {
            setError(err instanceof ApiError && err.status === 401 ? "That token didn't work. Check you copied all of it." : `Couldn't reach Discord: ${(err as Error).message}`);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div class="login">
            <Logo size={72} />
            <h1>Driftcord</h1>
            <p class="muted">A Discord client for your phone, with plugins and themes.</p>
            <form onSubmit={submit}>
                <label for="token">Account token</label>
                <input id="token" type="password" autocomplete="off" autocapitalize="off" spellcheck={false}
                    value={token} onInput={e => setValue((e.target as HTMLInputElement).value)} placeholder="Paste your token" />
                {error && <div class="error">{error}</div>}
                <button class="btn" disabled={busy || !token.trim()}>{busy ? "Checking…" : "Log in"}</button>
            </form>
            <div class="notice">
                <strong>Your token is a password.</strong> Anyone who has it controls your account. Driftcord keeps it only on this device and sends it only to Discord.
                Third-party clients break Discord's Terms of Service; Discord may ask you to verify your account or, rarely, lock it.
            </div>
            <button class="link" onClick={() => setHelp(!help)}>{help ? "Hide" : "How do I find my token?"}</button>
            {help && (
                <ol class="help">
                    <li>On a computer, open discord.com/app in Chrome or Firefox and log in.</li>
                    <li>Press F12 (Cmd+Option+I on a Mac) and open the <b>Network</b> tab.</li>
                    <li>Click any channel, then click a request named <b>messages?limit=50</b>.</li>
                    <li>Under <b>Request Headers</b>, copy the value of <b>authorization</b>.</li>
                    <li>Send it to your phone privately (for example AirDrop or a note), paste it here, then delete the copy.</li>
                </ol>
            )}
        </div>
    );
}
