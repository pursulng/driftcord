import { signal } from "@preact/signals";

export interface AppSettings {
    plugins: Record<string, { enabled?: boolean; [k: string]: any }>;
    theme: "dark" | "midnight" | "light";
    accent: string;
    compact: boolean;
    quickCss: string;
    themeLinks: string[];
}

const KEY = "driftcord.settings";
const defaults: AppSettings = { plugins: {}, theme: "dark", accent: "#7c5cff", compact: false, quickCss: "", themeLinks: [] };

function load(): AppSettings {
    try {
        return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
        return { ...defaults };
    }
}

export const settings = signal<AppSettings>(load());

export function updateSettings(patch: Partial<AppSettings>) {
    settings.value = { ...settings.value, ...patch };
    localStorage.setItem(KEY, JSON.stringify(settings.value));
}

export function updatePluginSettings(name: string, patch: Record<string, any>) {
    const plugins = { ...settings.value.plugins, [name]: { ...settings.value.plugins[name], ...patch } };
    updateSettings({ plugins });
}
