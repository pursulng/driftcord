/**
 * A stand-in for the AI services Drift talks to, for tests:
 *   /anthropic/v1/messages      Claude (streams thinking, web search, cited text)
 *   /anthropic/v1/models
 *   /v1/chat/completions        OpenAI-compatible (Gemini, xAI, OpenRouter, custom)
 *   /v1/models
 *   /free/openai                the free service: refuses the first reply with a short wait
 * Every request is recorded at GET /__test/requests.
 */
import http from "node:http";

const port = Number(process.argv[2] ?? 8790);
const GOOD = "good-key";
// Current SDKs send the key as a bearer token; older ones used x-api-key.
const claudeKey = req => req.headers["x-api-key"] ?? req.headers.authorization?.replace(/^Bearer /, "");
const requests = [];
let freeCalls = 0, claudeCalls = 0;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Expose-Headers": "Retry-After",
};

const REPLY = [
    "Here's what I found.",
    "",
    "## Top stories",
    "",
    "1. **Ocean drift** sensors mapped a new current.",
    "2. A *new* lighthouse opened, see [the report](https://example.com/report).",
    "   - nested detail",
    "",
    "| Item | Count |",
    "|---|---:|",
    "| Buoys | 12 |",
    "| Ships | 3 |",
    "",
    "```js",
    "console.log(\"<b>not bold</b>\");",
    "```",
    "",
    "Inline `code` and ~~old~~ news.",
].join("\n");

function lastUserText(messages) {
    const u = [...messages].reverse().find(m => m.role === "user");
    if (!u) return "";
    return typeof u.content === "string" ? u.content : u.content.filter(b => b.type === "text").map(b => b.text).join(" ");
}

async function sse(res, events, delay = 15) {
    res.writeHead(200, { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    for (const [event, data] of events) {
        if (res.destroyed) return;
        res.write(event ? `event: ${event}\ndata: ${JSON.stringify(data)}\n\n` : `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`);
        await sleep(delay);
    }
    res.end();
}

function chunks(text, n = 6) {
    const out = [];
    for (let i = 0; i < text.length; i += n) out.push(text.slice(i, i + n));
    return out;
}

async function claude(req, res, body) {
    if (claudeKey(req) !== GOOD) {
        res.writeHead(401, { ...cors, "Content-Type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
    }
    const q = lastUserText(body.messages);
    const slow = /slow/i.test(q);
    const search = !!body.tools?.length && /news/i.test(q);
    const call = claudeCalls++;
    const ev = [];
    ev.push(["message_start", {
        type: "message_start", message: {
            id: `msg_${call}`, type: "message", role: "assistant", model: body.model, content: [],
            stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 },
            container: search ? { id: "container_test", expires_at: new Date(Date.now() + 3600e3).toISOString() } : null,
        },
    }]);
    let i = 0;
    ev.push(["content_block_start", { type: "content_block_start", index: i, content_block: { type: "thinking", thinking: "", signature: "" } }]);
    for (const c of chunks("Working out what they want, then answering clearly.", 10))
        ev.push(["content_block_delta", { type: "content_block_delta", index: i, delta: { type: "thinking_delta", thinking: c } }]);
    ev.push(["content_block_delta", { type: "content_block_delta", index: i, delta: { type: "signature_delta", signature: `sig-${call}` } }]);
    ev.push(["content_block_stop", { type: "content_block_stop", index: i++ }]);
    if (search) {
        ev.push(["content_block_start", { type: "content_block_start", index: i, content_block: { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: {} } }]);
        ev.push(["content_block_delta", { type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: "{\"query\": \"news today\"}" } }]);
        ev.push(["content_block_stop", { type: "content_block_stop", index: i++ }]);
        ev.push(["content_block_start", {
            type: "content_block_start", index: i, content_block: {
                type: "web_search_tool_result", tool_use_id: "srvtoolu_1", content: [
                    { type: "web_search_result", url: "https://www.example.com/report", title: "Ocean report", encrypted_content: "enc1", page_age: null },
                    { type: "web_search_result", url: "https://news.example.org/lighthouse", title: "Lighthouse opens", encrypted_content: "enc2", page_age: null },
                ],
            },
        }]);
        ev.push(["content_block_stop", { type: "content_block_stop", index: i++ }]);
    }
    ev.push(["content_block_start", { type: "content_block_start", index: i, content_block: { type: "text", text: "", citations: null } }]);
    if (search) ev.push(["content_block_delta", {
        type: "content_block_delta", index: i, delta: {
            type: "citations_delta", citation: { type: "web_search_result_location", url: "https://www.example.com/report", title: "Ocean report", encrypted_index: "e", cited_text: "current" },
        },
    }]);
    const text = slow ? Array.from({ length: 200 }, (_, n) => `word${n}`).join(" ") : q.startsWith("Echo:") ? q : REPLY;
    for (const c of chunks(text, slow ? 8 : 24)) ev.push(["content_block_delta", { type: "content_block_delta", index: i, delta: { type: "text_delta", text: c } }]);
    ev.push(["content_block_stop", { type: "content_block_stop", index: i++ }]);
    ev.push(["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 40 } }]);
    ev.push(["message_stop", { type: "message_stop" }]);
    await sse(res, ev, slow ? 60 : 8);
}

async function openai(req, res, body, free) {
    if (!free && req.headers.authorization !== `Bearer ${GOOD}`) {
        res.writeHead(401, { ...cors, "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key." } }));
    }
    if (free && freeCalls++ === 0) {
        res.writeHead(402, { ...cors, "Content-Type": "application/json", "Retry-After": "2" });
        return res.end(JSON.stringify({ status: 402, success: false, error: { code: "FREE_LIMIT", message: "Free limit reached: 1 reply every 45 seconds per network. Retry after 2s" } }));
    }
    const q = lastUserText(body.messages);
    const ev = [];
    if (!free) for (const c of chunks("Considering the question.", 8)) ev.push([null, { choices: [{ index: 0, delta: { reasoning_content: c } }] }]);
    for (const c of chunks(`You said: ${q}`, 5)) ev.push([null, { choices: [{ index: 0, delta: { content: c } }] }]);
    ev.push([null, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }]);
    ev.push([null, "[DONE]"]);
    await sse(res, ev, 10);
}

http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    if (url.pathname === "/__test/requests") {
        res.writeHead(200, { ...cors, "Content-Type": "application/json" });
        return res.end(JSON.stringify(requests));
    }
    if (url.pathname === "/__test/reset") { requests.length = 0; freeCalls = 0; claudeCalls = 0; res.writeHead(204, cors); return res.end(); }

    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : undefined;
    requests.push({ path: url.pathname, method: req.method, headers: req.headers, body });

    if (url.pathname === "/anthropic/v1/messages") return claude(req, res, body);
    if (url.pathname === "/anthropic/v1/models") {
        if (claudeKey(req) !== GOOD) {
            res.writeHead(401, { ...cors, "Content-Type": "application/json" });
            return res.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
        }
        res.writeHead(200, { ...cors, "Content-Type": "application/json" });
        return res.end(JSON.stringify({ data: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"].map(id => ({ id, type: "model", display_name: id, created_at: "2026-01-01T00:00:00Z" })), has_more: false, first_id: null, last_id: null }));
    }
    if (url.pathname === "/v1/chat/completions") return openai(req, res, body, false);
    if (url.pathname === "/free/openai") return openai(req, res, body, true);
    if (url.pathname === "/v1/models") {
        if (req.headers.authorization !== `Bearer ${GOOD}`) {
            res.writeHead(401, { ...cors, "Content-Type": "application/json" });
            return res.end(JSON.stringify({ error: { message: "API key not valid." } }));
        }
        res.writeHead(200, { ...cors, "Content-Type": "application/json" });
        return res.end(JSON.stringify({ object: "list", data: ["models/gemini-3.8-flash", "models/gemini-3.8-flash-lite", "models/gemini-3.8-pro", "models/gemini-embedding-002"].map(id => ({ id, object: "model" })) }));
    }
    res.writeHead(404, cors);
    res.end();
}).listen(port, () => console.log(`mock AI on :${port}`));
