import { useRef, useState } from "preact/hooks";

import { setToken } from "../api/config";
import { login, solveCaptcha, verifyMfa, type LoginResult } from "../api/auth";
import { api, ApiError } from "../api/rest";
import { Logo } from "./Logo";

type Mode = "password" | "token";

export function Login({ onLogin }: { onLogin: () => void }) {
    const [mode, setMode] = useState<Mode>("password");

    // password flow
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [mfa, setMfa] = useState<{ ticket: string; totp: boolean; sms: boolean } | null>(null);
    const [code, setCode] = useState("");
    const captchaRef = useRef<HTMLDivElement>(null);
    const [captchaOpen, setCaptchaOpen] = useState(false);

    // token flow
    const [token, setTokenValue] = useState("");
    const [tokenHelp, setTokenHelp] = useState(false);

    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    function finish(result: LoginResult) {
        if (result.status === "ok" && result.token) {
            setToken(result.token);
            onLogin();
            return true;
        }
        return false;
    }

    async function handleResult(result: LoginResult) {
        if (finish(result)) return;
        if (result.status === "mfa" && result.ticket) {
            setMfa({ ticket: result.ticket, totp: result.mfaMethods?.totp ?? true, sms: result.mfaMethods?.sms ?? false });
            return;
        }
        if (result.status === "captcha" && result.captcha) {
            setCaptchaOpen(true);
            // Wait for the container to render, then show the challenge.
            setTimeout(async () => {
                try {
                    const key = await solveCaptcha(captchaRef.current!, result.captcha!.sitekey, result.captcha!.rqdata);
                    setCaptchaOpen(false);
                    setBusy(true);
                    await handleResult(await login(email, password, { key, rqtoken: result.captcha!.rqtoken }));
                } catch (e) {
                    setError((e as Error).message);
                } finally {
                    setCaptchaOpen(false);
                    setBusy(false);
                }
            }, 50);
            return;
        }
        setError(result.message ?? "Login failed.");
    }

    async function submitPassword(e: Event) {
        e.preventDefault();
        if (!email.trim() || !password) return;
        setBusy(true); setError("");
        try {
            await handleResult(await login(email, password));
        } catch {
            setError("Couldn't reach Discord. Check your connection and try again.");
        } finally {
            setBusy(false);
        }
    }

    async function submitMfa(e: Event) {
        e.preventDefault();
        if (!mfa || !code.trim()) return;
        setBusy(true); setError("");
        try {
            const method = mfa.totp ? "totp" : "sms";
            if (!finish(await verifyMfa(method, code, mfa.ticket))) setError("That code didn't work. Try again.");
        } catch {
            setError("Couldn't reach Discord. Try again.");
        } finally {
            setBusy(false);
        }
    }

    async function submitToken(e: Event) {
        e.preventDefault();
        const t = token.trim().replace(/^"|"$/g, "");
        if (!t) return;
        setBusy(true); setError("");
        try {
            await api("/users/@me", { token: t });
            setToken(t); onLogin();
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

            {mode === "password" && !mfa && (
                <form onSubmit={submitPassword}>
                    <label for="email">Email or phone number</label>
                    <input id="email" type="text" autocomplete="username" autocapitalize="off" spellcheck={false}
                        value={email} onInput={e => setEmail((e.target as HTMLInputElement).value)} placeholder="you@example.com" />
                    <label for="password">Password</label>
                    <input id="password" type="password" autocomplete="current-password"
                        value={password} onInput={e => setPassword((e.target as HTMLInputElement).value)} placeholder="Password" />
                    {error && <div class="error">{error}</div>}
                    <button class="btn" disabled={busy || !email.trim() || !password}>{busy ? "Logging in…" : "Log in"}</button>
                    <button type="button" class="link" onClick={() => { setMode("token"); setError(""); }}>Log in with a token instead</button>
                </form>
            )}

            {mode === "password" && mfa && (
                <form onSubmit={submitMfa}>
                    <label for="code">{mfa.totp ? "2-factor code from your authenticator app" : "Code sent to your phone"}</label>
                    <input id="code" type="text" inputMode="numeric" autocomplete="one-time-code" autoFocus
                        value={code} onInput={e => setCode((e.target as HTMLInputElement).value)} placeholder="123456" />
                    {error && <div class="error">{error}</div>}
                    <button class="btn" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Verify"}</button>
                    <button type="button" class="link" onClick={() => { setMfa(null); setCode(""); setError(""); }}>Back</button>
                </form>
            )}

            {mode === "token" && (
                <form onSubmit={submitToken}>
                    <label for="token">Account token</label>
                    <input id="token" type="password" autocomplete="off" autocapitalize="off" spellcheck={false}
                        value={token} onInput={e => setTokenValue((e.target as HTMLInputElement).value)} placeholder="Paste your token" />
                    {error && <div class="error">{error}</div>}
                    <button class="btn" disabled={busy || !token.trim()}>{busy ? "Checking…" : "Log in"}</button>
                    <button type="button" class="link" onClick={() => { setMode("password"); setError(""); }}>Log in with email and password instead</button>
                </form>
            )}

            {captchaOpen && (
                <div class="captcha-backdrop">
                    <div class="captcha-box">
                        <p>Discord wants a captcha check.</p>
                        <div ref={captchaRef} />
                        <button class="link" onClick={() => setCaptchaOpen(false)}>Cancel</button>
                    </div>
                </div>
            )}

            <div class="notice">
                <strong>Your login stays on this device</strong> and is sent only to Discord. Third-party clients break Discord's Terms of Service; Discord may ask you to verify your account or, rarely, lock it. Password sign-in is more likely to trigger a verification check than a token.
            </div>

            {mode === "token" && (
                <>
                    <button class="link" onClick={() => setTokenHelp(!tokenHelp)}>{tokenHelp ? "Hide" : "How do I find my token?"}</button>
                    {tokenHelp && (
                        <ol class="help">
                            <li>On a computer, open discord.com/app in Chrome and log in.</li>
                            <li>Press F12, open the <b>Network</b> tab.</li>
                            <li>Click a channel, then the request named <b>messages?limit=50</b>.</li>
                            <li>Under <b>Request Headers</b>, copy the value of <b>authorization</b>.</li>
                            <li>Send it to your phone privately, paste it here, then delete the copy.</li>
                        </ol>
                    )}
                </>
            )}
        </div>
    );
}
