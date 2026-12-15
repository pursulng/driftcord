import type Anthropic from "@anthropic-ai/sdk";
import type {
    BetaContentBlock, BetaContentBlockParam, BetaImageBlockParam, BetaMessage, BetaMessageParam, BetaMessageStreamParams,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

import { EngineError, type Draft, type EngineRequest, type Source, type UserMsg } from "../types";
import { preset } from "./presets";
import { turns } from "./turns";

type SDK = typeof Anthropic;

// Models that accept server-side refusal fallbacks (Claude Haiku 5.5 has none).
const FALLBACKS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2"]);
// Server-side web search resumes: how many paused turns to continue before giving up.
const MAX_RESUMES = 4;

let sdk: Promise<SDK> | undefined;
const loadSdk = () => (sdk ??= import("@anthropic-ai/sdk").then(m => m.default));

function imageBlock(dataUrl: string): BetaImageBlockParam {
    const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.*)$/.exec(dataUrl);
    if (!m) throw new EngineError("One of the images couldn't be read. Remove it and try again.");
    return { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg", data: m[2] } };
}

function userContent(m: UserMsg): string | BetaContentBlockParam[] {
    if (!m.images?.length) return m.text;
    const blocks: BetaContentBlockParam[] = m.images.map(imageBlock);
    if (m.text.trim()) blocks.push({ type: "text", text: m.text });
    return blocks;
}

/**
 * A stored response, ready to send back. After a mid-reply fallback to another
 * model, reasoning and unpaired tool calls from before the switch are left out;
 * the fallback block itself stays where it was.
 */
function replayBlocks(blocks: BetaContentBlock[]): BetaContentBlockParam[] {
    let cut = -1;
    blocks.forEach((b, i) => { if (b.type === "fallback") cut = i; });
    if (cut < 0) return blocks as BetaContentBlockParam[];
    const answered = new Set(blocks.map(b => (b as { tool_use_id?: string }).tool_use_id).filter(Boolean));
    return blocks.filter((b, i) => {
        if (i >= cut || b.type === "text") return true;
        if (b.type === "server_tool_use") return answered.has(b.id);
        return "tool_use_id" in b && b.type.endsWith("_tool_result");
    }) as BetaContentBlockParam[];
}

function buildMessages(req: EngineRequest): BetaMessageParam[] {
    const out: BetaMessageParam[] = [];
    for (const t of turns(req.history)) {
        if (t.role === "user") out.push({ role: "user", content: userContent(t.msg) });
        // A mid-chat instruction, e.g. a new reply style. Appending it keeps
        // the earlier conversation (and Claude's reasoning in it) intact.
        else if (t.role === "system") out.push({ role: "system", content: t.text } as unknown as BetaMessageParam);
        else if (t.msg.engine === "claude" && t.msg.raw?.length && !t.msg.partial) {
            for (const part of t.msg.raw) out.push({ role: "assistant", content: replayBlocks(part as BetaContentBlock[]) });
        } else out.push({ role: "assistant", content: t.msg.text });
    }
    return out;
}

/** What to show for the content so far: answer text, reasoning summary, sources, status. */
export function view(parts: BetaContentBlock[][]): Omit<Draft, "raw"> {
    let text = "", thinking = "", status: string | undefined;
    const sources: Source[] = [], cited: Source[] = [];
    const add = (list: Source[], url: string, title: string) => {
        if (url && !list.some(s => s.url === url)) list.push({ url, title: title || new URL(url).hostname });
    };
    const blocks = parts.flat();
    let prev: string | undefined;
    for (const b of blocks) {
        if (b.type === "text") {
            if (prev && prev !== "text" && text && !text.endsWith("\n")) text += "\n\n";
            text += b.text;
            for (const c of b.citations ?? []) if (c.type === "web_search_result_location") add(cited, c.url, c.title ?? "");
            status = undefined;
        } else if (b.type === "thinking") {
            if (b.thinking) thinking += (thinking ? "\n\n" : "") + b.thinking;
        } else if (b.type === "server_tool_use") {
            const q = (b.input as { query?: string } | undefined)?.query;
            status = b.name === "web_search" ? (q ? `Searching the web for “${q}”` : "Searching the web") : "Working";
        } else if (b.type === "web_search_tool_result") {
            if (Array.isArray(b.content)) for (const r of b.content) add(sources, r.url, r.title);
            status = "Reading results";
        }
        if (b.type !== "fallback") prev = b.type;
    }
    return { text, thinking: thinking || undefined, sources: cited.length ? cited : sources.length ? sources : undefined, status };
}

function friendly(e: unknown, A: SDK): Error {
    if (e instanceof A.APIUserAbortError) return e;
    if (e instanceof A.AuthenticationError) return new EngineError("Claude rejected the API key. Check it in Settings.");
    if (e instanceof A.PermissionDeniedError) return new EngineError("This API key isn't allowed to use that model. Check your Anthropic account, or pick another model in Settings.");
    if (e instanceof A.NotFoundError) return new EngineError("That Claude model wasn't found. Pick another one in Settings.");
    if (e instanceof A.RateLimitError) return new EngineError("Claude is rate-limiting this key. Wait a minute and try again.");
    if (e instanceof A.BadRequestError) {
        const msg = e.message;
        if (/credit balance/i.test(msg)) return new EngineError("Your Anthropic account is out of credit. Add credit in the Claude Console, then try again.");
        return new EngineError(`Claude couldn't take this request: ${msg.replace(/^\d+\s*/, "")}`);
    }
    if (e instanceof A.InternalServerError) return new EngineError("Claude is overloaded or having trouble right now. Try again in a moment.");
    if (e instanceof A.APIConnectionError) return new EngineError("Couldn't reach Claude. Check your connection and try again.");
    if (e instanceof A.APIError) return new EngineError(`Claude returned an error: ${e.message}`);
    return e instanceof Error ? e : new Error(String(e));
}

/** Checks a key by listing the models it can use. Costs nothing. */
export async function claudeModels(key: string): Promise<string[]> {
    const A = await loadSdk();
    const client = new A({ apiKey: key, dangerouslyAllowBrowser: true, baseURL: preset("claude").base });
    try {
        const ids: string[] = [];
        for await (const m of client.models.list({ limit: 100 })) ids.push(m.id);
        return ids;
    } catch (e) {
        throw friendly(e, A);
    }
}

export async function runClaude(req: EngineRequest): Promise<Draft & { container?: { id: string; expiresAt: number } }> {
    if (!req.key) throw new EngineError("Add your Anthropic API key in Settings to use Claude.");
    const A = await loadSdk();
    // The key is the person's own and never leaves their phone except to call
    // Anthropic, so calling the API straight from the browser is intended here.
    const client = new A({ apiKey: req.key, dangerouslyAllowBrowser: true, baseURL: preset("claude").base });

    const fallback = FALLBACKS.has(req.model);
    const messages = buildMessages(req);
    const container = req.chat.container && req.chat.container.expiresAt > Date.now() + 60_000 ? req.chat.container.id : undefined;
    const params: BetaMessageStreamParams = {
        model: req.model,
        max_tokens: 64000,
        system: req.chat.system,
        messages,
        // Show a readable summary of Claude's reasoning while it thinks. If the
        // history no longer matches what a past thought was based on (an edited
        // message, a switched setting), drop that thought instead of failing.
        thinking: { type: "adaptive", display: "summarized", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        output_config: { effort: req.think ? "high" : "medium" },
        cache_control: { type: "ephemeral" },
        betas: ["thinking-binding-controls-2026-08-01", ...(fallback ? ["server-side-fallback-2026-07-01" as const] : [])],
        ...(fallback ? { fallbacks: "default" as const } : {}),
        ...(req.web ? { tools: [{ type: "web_search_20260318" as const, name: "web_search" as const, max_uses: 5 }] } : {}),
        ...(container ? { container } : {}),
    };

    const parts: BetaContentBlock[][] = [];
    const started = Date.now();
    let thinkingMs: number | undefined;
    let last: BetaMessage | undefined;
    let containerOut: { id: string; expiresAt: number } | undefined;

    const emit = (current: BetaContentBlock[], partial = false) => {
        const all = [...parts, current];
        const v = view(all);
        if (thinkingMs === undefined && v.text) thinkingMs = Date.now() - started;
        req.onDraft({ ...v, thinkingMs: v.thinking ? thinkingMs : undefined, partial });
    };

    try {
        for (let round = 0; round <= MAX_RESUMES; round++) {
            const stream = client.beta.messages.stream(params, { signal: req.signal });
            let frame = 0;
            for await (const _ of stream) {
                // Redraw at most once per animation frame.
                if (frame) continue;
                frame = requestAnimationFrame(() => {
                    frame = 0;
                    const snap = stream.currentMessage;
                    if (snap) emit(snap.content);
                });
            }
            cancelAnimationFrame(frame);
            last = await stream.finalMessage();
            if (last.container) containerOut = { id: last.container.id, expiresAt: Date.parse(last.container.expires_at) };

            if (last.stop_reason === "refusal") {
                throw new EngineError("Claude declined to answer this. Try asking in a different way.");
            }
            // Plain JSON copies, so they store and replay exactly as received.
            parts.push(JSON.parse(JSON.stringify(last.content)));
            if (last.stop_reason !== "pause_turn") break;
            // A long web search paused; send it back unchanged and Claude continues.
            params.messages = [...params.messages, { role: "assistant", content: last.content as BetaContentBlockParam[] }];
            if (containerOut) params.container = containerOut.id;
        }
    } catch (e) {
        throw friendly(e, A);
    }

    const v = view(parts);
    return {
        ...v,
        status: undefined,
        thinkingMs: v.thinking ? thinkingMs ?? Date.now() - started : undefined,
        raw: parts,
        partial: last?.stop_reason === "max_tokens" || last?.stop_reason === "pause_turn",
        container: containerOut,
    };
}
