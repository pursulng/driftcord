import type { EngineId } from "../types";

// Tests build with VITE_MOCK_BASE so every engine talks to a local mock server.
const MOCK = import.meta.env.VITE_MOCK_BASE as string | undefined;

export interface Preset {
    id: EngineId;
    name: string;
    blurb: string;
    kind: "claude" | "openai";
    /** OpenAI-compatible base URL (…/v1); the chat URL is base + /chat/completions. */
    base?: string;
    /** Full chat URL when it is not base + /chat/completions. */
    chatUrl?: string;
    needsKey: boolean;
    keyUrl?: string;
    keyLabel?: string;
    defaultModel: string;
    /** Picks a default from the provider's model list when defaultModel is missing. */
    prefer?: RegExp;
    /** Hand-picked choices shown before the live list loads. */
    models?: { id: string; label: string }[];
    vision: boolean;
    /** Accepts reasoning_effort, so the Think switch does something. */
    reasoningEffort?: boolean;
}

export const PRESETS: Preset[] = [
    {
        id: "free",
        name: "Free",
        blurb: "No key needed. Runs on Pollinations, a free public service: one reply every 45 seconds, smaller model, and it is sometimes down. Don't send anything private.",
        kind: "openai",
        chatUrl: MOCK ? `${MOCK}/free/openai` : "https://text.pollinations.ai/openai",
        needsKey: false,
        defaultModel: "openai-fast",
        vision: false,
    },
    {
        id: "claude",
        name: "Claude",
        blurb: "Anthropic's models. The smartest option here, with web search and deep thinking. Needs an API key with credit.",
        kind: "claude",
        base: MOCK ? `${MOCK}/anthropic` : undefined,
        needsKey: true,
        keyUrl: "https://platform.claude.com/keys/api-keys",
        keyLabel: "Anthropic API key",
        defaultModel: "claude-opus-5-5",
        models: [
            { id: "claude-opus-5-5", label: "Claude Opus 5.5 (smartest)" },
            { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (faster, cheaper)" },
            { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest, cheapest)" },
        ],
        vision: true,
    },
    {
        id: "gemini",
        name: "Gemini",
        blurb: "Google's models. Free key from Google AI Studio (needs a Google account to create, then never again).",
        kind: "openai",
        base: MOCK ? `${MOCK}/v1` : "https://generativelanguage.googleapis.com/v1beta/openai",
        needsKey: true,
        keyUrl: "https://aistudio.google.com/apikey",
        keyLabel: "Gemini API key",
        defaultModel: "gemini-flash-latest",
        prefer: /flash/,
        vision: true,
        reasoningEffort: true,
    },
    {
        id: "xai",
        name: "Grok (xAI)",
        blurb: "xAI's Grok models through their API. Needs an xAI API key with credit.",
        kind: "openai",
        base: MOCK ? `${MOCK}/v1` : "https://api.x.ai/v1",
        needsKey: true,
        keyUrl: "https://console.x.ai",
        keyLabel: "xAI API key",
        defaultModel: "grok-4.6",
        prefer: /^grok-\d/,
        vision: true,
    },
    {
        id: "openrouter",
        name: "OpenRouter",
        blurb: "One key for hundreds of models, including some free ones (names ending in :free).",
        kind: "openai",
        base: MOCK ? `${MOCK}/v1` : "https://openrouter.ai/api/v1",
        needsKey: true,
        keyUrl: "https://openrouter.ai/keys",
        keyLabel: "OpenRouter API key",
        defaultModel: "openrouter/auto",
        vision: true,
    },
    {
        id: "custom",
        name: "Other",
        blurb: "Any service with an OpenAI-compatible API, such as Groq, Mistral or your own server.",
        kind: "openai",
        needsKey: false,
        keyLabel: "API key (if it needs one)",
        defaultModel: "",
        vision: true,
    },
];

export const preset = (id: EngineId) => PRESETS.find(p => p.id === id) ?? PRESETS[0];

export function chatUrl(p: Preset, customUrl: string): string {
    if (p.chatUrl) return p.chatUrl;
    return `${baseUrl(p, customUrl)}/chat/completions`;
}

export function baseUrl(p: Preset, customUrl: string): string {
    return (p.id === "custom" ? customUrl : p.base ?? "").trim().replace(/\/+$/, "");
}

/** A short name for the model, for labels: "claude-opus-5-5" → "Claude Opus 5.5". */
export function modelLabel(engine: EngineId, model: string): string {
    if (engine === "free") return "Free";
    const known = preset(engine).models?.find(m => m.id === model);
    if (known) return known.label.replace(/\s*\(.*\)$/, "");
    return model.replace(/^models\//, "") || preset(engine).name;
}
