export type EngineId = "free" | "claude" | "gemini" | "xai" | "openrouter" | "custom";
export type PersonaId = "default" | "playful" | "blunt" | "teacher";

export interface Source { url: string; title: string }

export interface UserMsg {
    id: string;
    role: "user";
    text: string;
    /** JPEG data URLs, already resized. */
    images?: string[];
    at: number;
}

export interface AssistantMsg {
    id: string;
    role: "assistant";
    text: string;
    /** Readable summary of the model's reasoning, when the engine gives one. */
    thinking?: string;
    thinkingMs?: number;
    sources?: Source[];
    /** Engine and model that wrote it, for the label under the reply. */
    engine: EngineId;
    model: string;
    /**
     * Claude only: the API's content blocks for each response in this turn,
     * replayed unchanged on later requests so its reasoning carries over.
     */
    raw?: unknown[][];
    error?: string;
    /** The reply ended early: stopped, cut off, or hit the length limit. */
    partial?: boolean;
    at: number;
}

/** An instruction added mid-chat, such as a change of reply style. Not shown as a bubble. */
export interface SystemMsg {
    id: string;
    role: "system";
    text: string;
    at: number;
}

export type Msg = UserMsg | AssistantMsg | SystemMsg;

export interface Chat {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    /** Fixed when the chat starts; later changes are appended as SystemMsg. */
    system: string;
    persona: PersonaId;
    messages: Msg[];
    /** Claude's code container for web search filtering, reused within the chat. */
    container?: { id: string; expiresAt: number };
}

export interface Settings {
    engine: EngineId;
    keys: Partial<Record<EngineId, string>>;
    models: Partial<Record<EngineId, string>>;
    customUrl: string;
    persona: PersonaId;
    aboutMe: string;
    think: boolean;
    web: boolean;
}

/** What an engine shows while it works and returns when it is done. */
export interface Draft {
    text: string;
    thinking?: string;
    thinkingMs?: number;
    sources?: Source[];
    /** Short status line, e.g. "Searching the web". */
    status?: string;
    raw?: unknown[][];
    partial?: boolean;
}

export interface EngineRequest {
    chat: Chat;
    /** The chat's messages up to and including the new user message. */
    history: Msg[];
    model: string;
    key: string;
    think: boolean;
    web: boolean;
    signal: AbortSignal;
    onDraft(d: Draft): void;
}

/** Errors meant to be shown to the person as written. */
export class EngineError extends Error { }
