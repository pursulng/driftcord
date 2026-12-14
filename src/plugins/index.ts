import { builtinPlugins } from "./builtins";
import { settings } from "./settings";
import type { OutgoingMessage, Plugin } from "./types";

export const plugins = builtinPlugins;

export function isEnabled(p: Plugin) {
    return settings.value.plugins[p.name]?.enabled ?? p.enabledByDefault ?? false;
}

const active = () => plugins.filter(isEnabled);

function safe<T>(p: Plugin, fn: () => T): T | undefined {
    try {
        return fn();
    } catch (e) {
        console.error(`[Driftcord] ${p.name} failed`, e);
        return undefined;
    }
}

export function runBeforeSend(msg: OutgoingMessage, channelId: string) {
    for (const p of active()) if (p.beforeSend && safe(p, () => p.beforeSend!(msg, channelId)) === false) return false;
    return true;
}

export function runBeforeEdit(msg: { content: string }, channelId: string) {
    for (const p of active()) if (p.beforeEdit) safe(p, () => p.beforeEdit!(msg, channelId));
}

export function allowTyping(channelId: string) {
    return !active().some(p => p.beforeTyping && safe(p, () => p.beforeTyping!(channelId)) === false);
}

/** Returns true if a plugin handled the event itself. */
export function runOnEvent(type: string, data: any) {
    let handled = false;
    for (const p of active()) if (p.onEvent && safe(p, () => p.onEvent!(type, data))) handled = true;
    return handled;
}

export function messageClasses(msg: Parameters<NonNullable<Plugin["messageClass"]>>[0]) {
    return active().map(p => p.messageClass && safe(p, () => p.messageClass!(msg))).filter(Boolean).join(" ");
}
