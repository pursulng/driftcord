import { useState } from "preact/hooks";

import * as S from "../state";
import { Chat } from "./Chat";
import { Composer } from "./Composer";
import { Drawer, engineLabel } from "./Drawer";
import { Settings } from "./Settings";
import { Icon, Lantern } from "./icons";

const HINT_KEY = "drift-ai.installHintDismissed";

function InstallHint() {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
    const [hidden, setHidden] = useState(() => !ios || standalone || localStorage.getItem(HINT_KEY) === "1");
    if (hidden) return null;
    return (
        <div class="install-hint" role="note">
            <p>Add Drift to your Home Screen: tap the Share button, then “Add to Home Screen”.</p>
            <button aria-label="Dismiss" onClick={() => { localStorage.setItem(HINT_KEY, "1"); setHidden(true); }}><Icon name="close" size={18} /></button>
        </div>
    );
}

export function App() {
    const s = S.settings.value;
    const busy = !!S.busy.value;

    if (S.screen.value === "settings") return <Settings />;

    return (
        <div class="shell">
            <header class="top">
                <button class="icon-btn" aria-label="Chats" onClick={() => { S.drawerOpen.value = true; }}><Icon name="menu" /></button>
                <button class="title" onClick={() => { S.screen.value = "settings"; }} aria-label="Change engine">
                    <Lantern size={26} lit={busy} />
                    <span class="title-text">
                        <span class="wordmark">Drift</span>
                        <span class="engine-pill">{engineLabel(s)}</span>
                    </span>
                </button>
                <button class="icon-btn" aria-label="New chat" onClick={S.newChat}><Icon name="compose" /></button>
            </header>
            <InstallHint />
            {S.loaded.value ? <Chat /> : <main class="chat" />}
            <Composer />
            <Drawer />
        </div>
    );
}
