import { EngineError, type Draft, type EngineId, type EngineRequest } from "../types";
import { chatUrl, preset, type Preset } from "./presets";
import { turns } from "./turns";

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatMessage = { role: "system" | "user" | "assistant"; content: string | Part[] };

function buildMessages(req: EngineRequest, vision: boolean): ChatMessage[] {
    const out: ChatMessage[] = [{ role: "system", content: req.chat.system }];
    for (const t of turns(req.history)) {
        if (t.role === "system") out.push({ role: "system", content: t.text });
        else if (t.role === "assistant") out.push({ role: "assistant", content: t.msg.text });
        else if (t.msg.images?.length && vision) {
            const parts: Part[] = t.msg.images.map(url => ({ type: "image_url", image_url: { url } }));
            if (t.msg.text.trim()) parts.push({ type: "text", text: t.msg.text });
            out.push({ role: "user", content: parts });
        } else out.push({ role: "user", content: t.msg.text || "(image)" });
    }
    return out;
}

/** Seconds to wait, from a Retry-After header or a "retry after 23s" message. */
function retryAfter(res: Response, body: string): number | undefined {
    const h = Number(res.headers.get("retry-after"));
    if (h > 0) return h;
    const m = /retry after (\d+)\s*s/i.exec(body);
    return m ? Number(m[1]) : undefined;
}

function errorText(body: string): string {
    try {
        const j = JSON.parse(body);
        const e = Array.isArray(j) ? j[0]?.error : j.error;
        return (typeof e === "string" ? e : e?.message) ?? j.message ?? body;
    } catch {
        return body;
    }
}

class RateLimited extends Error { constructor(public seconds: number, message: string) { super(message); } }

function explain(engine: EngineId, p: Preset, status: number, body: string): Error {
    const detail = errorText(body).slice(0, 300);
    if (engine === "free") {
        if (/invalid model|bad_request/i.test(body) || status >= 500)
            return new EngineError("The free service is having trouble right now. Try again later, or add a free Gemini key in Settings.");
        return new EngineError(`The free service said: ${detail}`);
    }
    if (status === 401 || status === 403) return new EngineError(`${p.name} rejected the API key. Check it in Settings.`);
    if (status === 404) return new EngineError(`${p.name} doesn't have that model. Pick another one in Settings.`);
    if (status === 402) return new EngineError(`${p.name} says the account needs credit: ${detail}`);
    if (status === 429) return new EngineError(`${p.name} is rate-limiting this key: ${detail}`);
    if (status >= 500) return new EngineError(`${p.name} is having trouble right now. Try again in a moment.`);
    return new EngineError(`${p.name} returned an error: ${detail}`);
}

function wait(seconds: number, signal: AbortSignal, tick: (left: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
        let left = seconds;
        tick(left);
        const t = setInterval(() => {
            left--;
            if (left <= 0) { clearInterval(t); resolve(); } else tick(left);
        }, 1000);
        signal.addEventListener("abort", () => { clearInterval(t); reject(new DOMException("Stopped", "AbortError")); }, { once: true });
    });
}

export async function runOpenAI(req: EngineRequest, engine: EngineId, customUrl: string): Promise<Draft> {
    const p = preset(engine);
    if (engine === "custom" && !customUrl.trim()) throw new EngineError("Add the service's URL in Settings.");
    if (p.needsKey && !req.key) throw new EngineError(`Add your ${p.keyLabel ?? "API key"} in Settings to use ${p.name}.`);
    if (!req.model) throw new EngineError(`Pick a model for ${p.name} in Settings.`);

    const body: Record<string, unknown> = {
        model: req.model.replace(/^models\//, ""),
        messages: buildMessages(req, p.vision),
        stream: true,
    };
    if (req.think && p.reasoningEffort) body.reasoning_effort = "high";

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (req.key) headers.Authorization = `Bearer ${req.key}`;
    if (engine === "openrouter") headers["X-Title"] = "Drift";

    // The free service allows one reply every 45 seconds; wait it out and retry.
    for (let attempt = 0; ; attempt++) {
        try {
            return await once(req, engine, p, chatUrl(p, customUrl), headers, body);
        } catch (e) {
            if (!(e instanceof RateLimited) || attempt >= 2) throw e;
            await wait(e.seconds, req.signal, left =>
                req.onDraft({ text: "", status: `${e.message} Sending in ${left}s` }));
        }
    }
}

async function once(req: EngineRequest, engine: EngineId, p: Preset, url: string, headers: Record<string, string>, body: object): Promise<Draft> {
    let res: Response;
    try {
        res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: req.signal });
    } catch (e) {
        if ((e as Error).name === "AbortError") throw e;
        throw new EngineError(engine === "custom"
            ? "Couldn't reach that service. Check the URL, your connection, and that it allows requests from browsers."
            : `Couldn't reach ${p.name}. Check your connection and try again.`);
    }

    if (!res.ok) {
        const text = await res.text().catch(() => "");
        const secs = retryAfter(res, text);
        if (engine === "free" && (res.status === 402 || res.status === 429) && secs && secs <= 90)
            throw new RateLimited(secs + 1, "The free service allows one reply every 45 seconds.");
        throw explain(engine, p, res.status, text);
    }

    const type = res.headers.get("content-type") ?? "";
    const started = Date.now();
    let text = "", thinking = "", thinkingMs: number | undefined, finish: string | undefined;
    const draft = (): Draft => ({ text, thinking: thinking || undefined, thinkingMs: thinking ? thinkingMs ?? Date.now() - started : undefined });

    if (!type.includes("event-stream")) {
        const raw = await res.text();
        try {
            const j = JSON.parse(raw);
            text = j.choices?.[0]?.message?.content ?? "";
            thinking = j.choices?.[0]?.message?.reasoning_content ?? j.choices?.[0]?.message?.reasoning ?? "";
            finish = j.choices?.[0]?.finish_reason;
        } catch {
            text = raw;
        }
        if (!text.trim() && !thinking) throw new EngineError(`${p.name} sent back an empty reply. Try again.`);
        return { ...draft(), partial: finish === "length" };
    }

    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "", frame = 0;
    const redraw = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => { frame = 0; req.onDraft(draft()); });
    };
    try {
        for (; ;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += value;
            const lines = buf.split("\n");
            buf = lines.pop()!;
            for (const line of lines) {
                const data = line.startsWith("data:") ? line.slice(5).trim() : "";
                if (!data || data === "[DONE]") continue;
                let j: any;
                try { j = JSON.parse(data); } catch { continue; }
                if (j.error) throw explain(engine, p, 500, JSON.stringify(j));
                const c = j.choices?.[0];
                const d = c?.delta ?? {};
                const r = d.reasoning_content ?? d.reasoning;
                if (typeof r === "string" && r) thinking += r;
                if (typeof d.content === "string" && d.content) {
                    if (thinkingMs === undefined && thinking) thinkingMs = Date.now() - started;
                    text += d.content;
                }
                if (c?.finish_reason) finish = c.finish_reason;
            }
            redraw();
        }
    } catch (e) {
        if ((e as Error).name === "AbortError" || e instanceof EngineError) throw e;
        throw new EngineError("The connection dropped before the reply finished. Tap Retry.");
    } finally {
        cancelAnimationFrame(frame);
    }
    if (!text.trim() && !thinking) throw new EngineError(`${p.name} sent back an empty reply. Try again.`);
    return { ...draft(), partial: finish === "length" };
}

/** The models a service offers, for the picker in Settings. */
export async function listModels(p: Preset, base: string, key: string): Promise<string[]> {
    let res: Response;
    try {
        res = await fetch(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
    } catch {
        throw new EngineError(`Couldn't reach ${p.id === "custom" ? "that URL" : p.name}. Check the address and your connection.`);
    }
    if (!res.ok) throw explain(p.id, p, res.status, await res.text().catch(() => ""));
    const j = await res.json();
    const ids: string[] = (j.data ?? j.models ?? []).map((m: { id?: string; name?: string }) => (m.id ?? m.name ?? "").replace(/^models\//, ""));
    return [...new Set(ids.filter(Boolean))].sort();
}
