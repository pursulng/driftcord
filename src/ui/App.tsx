import { useEffect, useState } from "preact/hooks";

import { getToken } from "../api/config";
import { settings } from "../plugins/settings";
import { loggedOut, startSession } from "../state/session";
import * as S from "../state/store";
import { Chat } from "./Chat";
import { Home } from "./Home";
import { Login } from "./Login";
import { Logo } from "./Logo";
import { Settings } from "./Settings";

function useAppearance() {
    const s = settings.value;
    useEffect(() => {
        document.documentElement.dataset.theme = s.theme;
        document.documentElement.style.setProperty("--accent", s.accent);
        const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg-2").trim();
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg || "#1e1f24");
    }, [s.theme, s.accent]);

    useEffect(() => {
        let el = document.getElementById("quickcss") as HTMLStyleElement | null;
        if (!el) { el = document.createElement("style"); el.id = "quickcss"; document.head.append(el); }
        el.textContent = s.quickCss;
    }, [s.quickCss]);

    useEffect(() => {
        document.querySelectorAll("link[data-theme-link]").forEach(l => l.remove());
        for (const href of s.themeLinks) {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = href;
            link.dataset.themeLink = "";
            document.head.append(link);
        }
    }, [s.themeLinks.join("\n")]);
}

export function App() {
    const [loggedIn, setLoggedIn] = useState(!!getToken());
    const [showSettings, setShowSettings] = useState(false);
    useAppearance();

    useEffect(() => {
        loggedOut.handler = () => { setLoggedIn(false); setShowSettings(false); };
        if (loggedIn) startSession();
    }, [loggedIn]);

    // The phone back gesture / browser back closes the chat.
    useEffect(() => {
        const onPop = () => { S.selectedChannel.value = null; setShowSettings(false); };
        addEventListener("popstate", onPop);
        return () => removeEventListener("popstate", onPop);
    }, []);

    if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />;

    if (!S.me.value) {
        return (
            <div class="splash">
                <Logo size={64} />
                <p class="muted">{S.connection.value === "disconnected" ? "Can't reach Discord. Retrying…" : "Connecting…"}</p>
            </div>
        );
    }

    const channel = S.selectedChannel.value;
    const open = (fn: () => void) => { history.pushState({ dc: 1 }, ""); fn(); };
    const back = () => (history.state?.dc ? history.back() : (S.selectedChannel.value = null, setShowSettings(false)));

    return (
        <div class={`app ${channel || showSettings ? "chat-open" : ""}`}>
            <div class="pane pane-home"><Home onSettings={() => open(() => setShowSettings(true))} /></div>
            <div class="pane pane-chat">
                {showSettings ? <Settings onClose={back} /> : channel ? <Chat channelId={channel} onBack={back} /> : <div class="empty muted">Pick a channel</div>}
            </div>
            <ChannelHistory />
        </div>
    );
}

/** Pushes a history entry when a channel opens, so the back gesture returns to the list. */
function ChannelHistory() {
    const channel = S.selectedChannel.value;
    useEffect(() => {
        if (channel && !history.state?.dc) history.pushState({ dc: 1 }, "");
    }, [channel]);
    return null;
}
