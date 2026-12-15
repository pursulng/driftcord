/**
 * End-to-end test for Drift, the AI app: builds it against a mock AI server and
 * drives it on an emulated iPhone. Screenshots land in test/screenshots/.
 */
import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const MOCK = 8790, APP = 4174;
const OUT = "dist-test-ai";
const shots = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(shots, { recursive: true });

execSync("npx vite build --config vite.ai.config.ts", {
    stdio: "inherit",
    env: { ...process.env, VITE_MOCK_BASE: `http://localhost:${MOCK}`, AI_OUT_DIR: `../${OUT}` },
});

const mock = spawn("node", ["test/mockAI.mjs", String(MOCK)], { stdio: "inherit" });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
// Served under /ai/, as on GitHub Pages.
const app = http.createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname.replace(/^\/ai/, "");
    const file = join(OUT, p === "/" || p === "" ? "index.html" : p);
    try {
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
        res.end(body);
    } catch { res.writeHead(404); res.end(); }
}).listen(APP);
await new Promise(r => setTimeout(r, 600));

const requests = async path => (await (await fetch(`http://localhost:${MOCK}/__test/requests`)).json()).filter(r => r.path === path);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => {
    // Failed requests the app handles (a wrong key on purpose) are logged by the browser; ignore those.
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
});
page.on("dialog", d => d.accept());

const step = async (name, fn) => {
    try { await fn(); console.log(`✔ ${name}`); }
    catch (e) { console.log(`✖ ${name}\n  ${e.message}`); process.exitCode = 1; }
};
const shot = name => page.screenshot({ path: join(shots, `${name}.png`) });
const lastReply = () => page.locator(".turn.assistant").last();
const send = async text => {
    await page.fill("textarea[aria-label='Message']", text);
    await page.click("button[aria-label='Send']");
};
const waitIdle = () => page.waitForSelector("button[aria-label='Send']", { timeout: 15000 });

try {
    await page.goto(`http://localhost:${APP}/ai/`);

    await step("opens straight into a new chat, no sign-in", async () => {
        await page.waitForSelector(".greet");
        assert.equal(await page.locator(".idea").count(), 4);
        assert.equal(await page.locator(".style").count(), 4);
        await page.waitForSelector(".free-note");
        await page.waitForSelector(".install-hint");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(overflow, false, "page scrolls sideways");
    });
    await page.waitForTimeout(300);
    await shot("ai-1-empty");

    await step("free engine waits out the rate limit, then replies", async () => {
        await send("Hello there");
        await page.waitForSelector(".status:has-text('Sending in')");
        await lastReply().locator(".md:has-text('You said: Hello there')").waitFor({ timeout: 10000 });
        await waitIdle();
        const [first] = await requests("/free/openai");
        assert.equal(first.body.model, "openai-fast");
        assert.equal(first.body.messages[0].role, "system");
        assert.match(first.body.messages[0].content, /Drift/);
        assert.equal(first.headers.authorization, undefined);
    });

    await step("the composer offers no photo button on the free engine", async () => {
        assert.equal(await page.locator("button[aria-label='Add a photo']").count(), 0);
        assert.equal(await page.locator(".chip:has-text('Web')").count(), 0);
    });

    await step("settings rejects a wrong Claude key and accepts a good one", async () => {
        await page.click("button[aria-label='Change engine']");
        await page.click(".engine-pick:has-text('Claude')");
        await page.fill("input[placeholder='Paste your key']", "wrong");
        await page.click("button:has-text('Check key')");
        await page.waitForSelector(".check-row .bad:has-text('rejected the API key')");
        await page.fill("input[placeholder='Paste your key']", "good-key");
        await page.click("button:has-text('Check key')");
        await page.waitForSelector(".check-row .ok:has-text('It works')");
        assert.equal(await page.locator(".engine.on select").inputValue(), "claude-opus-5-5");
    });
    await shot("ai-2-settings");

    await step("Claude searches the web, thinks, and cites sources", async () => {
        await page.click("button:has-text('Done')");
        await page.click("button[aria-label='New chat']");
        await page.waitForSelector(".chip:has-text('Web').on");
        await send("What's in the news today?");
        await lastReply().locator(".md h4:has-text('Top stories')").waitFor();
        await waitIdle();
        const r = lastReply();
        await r.locator(".thinking-head:has-text('Thought for')").waitFor();
        await r.locator(".source:has-text('example.com')").waitFor();
        assert.equal(await r.locator(".md table td").first().textContent(), "Buoys");
        assert.equal(await r.locator(".md ol > li").count(), 2);
        assert.equal(await r.locator(".md li ul li").count(), 1);
        // Code is shown as text, not run as HTML.
        assert.equal(await r.locator(".md pre code").textContent(), "console.log(\"<b>not bold</b>\");");
        assert.equal(await r.locator(".md pre b").count(), 0);
        assert.equal(await r.locator(".actions .model").textContent(), "Claude Opus 5.5");
        await r.locator(".thinking-head").click();
        await r.locator(".thinking-body:has-text('Working out')").waitFor();

        const [req] = await requests("/anthropic/v1/messages");
        assert.equal(req.body.model, "claude-opus-5-5");
        assert.equal(req.body.stream, true);
        assert.equal(req.body.max_tokens, 64000);
        assert.deepEqual(req.body.thinking, { type: "adaptive", display: "summarized", block_binding: { prefix_mismatch_behavior: "drop_block" } });
        assert.deepEqual(req.body.output_config, { effort: "medium" });
        assert.equal(req.body.fallbacks, "default");
        assert.equal(req.body.tools[0].type, "web_search_20260318");
        assert.match(req.headers["anthropic-beta"], /thinking-binding-controls-2026-08-01/);
        assert.match(req.headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
        assert.equal(req.headers["anthropic-dangerous-direct-browser-access"], "true");
    });
    await page.evaluate(() => { document.querySelector(".chat").scrollTop = 0; });
    await shot("ai-3-claude-reply");

    await step("a follow-up replays Claude's earlier turn unchanged, with Think on", async () => {
        await page.click(".chip:has-text('Think')");
        await send("Echo: and the weather?");
        await lastReply().locator(".md:has-text('Echo: and the weather?')").waitFor();
        await waitIdle();
        const all = await requests("/anthropic/v1/messages");
        const [first, second] = all.slice(-2);
        assert.equal(second.body.system, first.body.system, "system prompt stays fixed for the chat");
        const prev = second.body.messages[1];
        assert.equal(prev.role, "assistant");
        assert.deepEqual(prev.content.map(b => b.type), ["thinking", "server_tool_use", "web_search_tool_result", "text"]);
        assert.equal(prev.content[0].signature, "sig-" + (all.length - 2));
        assert.equal(second.body.container, "container_test");
        assert.deepEqual(second.body.output_config, { effort: "high" });
        await page.click(".chip:has-text('Think')");
    });

    await step("switching reply style mid-chat adds an instruction after the new message", async () => {
        await page.click("button[aria-label='Change engine']");
        await page.click(".option:has-text('Playful')");
        await page.click("button:has-text('Done')");
        await send("Echo: tell me a joke");
        await lastReply().locator(".md:has-text('Echo: tell me a joke')").waitFor();
        await waitIdle();
        const msgs = (await requests("/anthropic/v1/messages")).at(-1).body.messages;
        assert.deepEqual(msgs.slice(-2).map(m => m.role), ["user", "system"]);
        assert.match(msgs.at(-1).content, /Playful/);
    });

    await step("write a new reply in place of the last one", async () => {
        const before = await page.locator(".turn.assistant").count();
        await lastReply().locator("button[aria-label='Write a new reply']").click();
        await waitIdle();
        assert.equal(await page.locator(".turn.assistant").count(), before);
        const msgs = (await requests("/anthropic/v1/messages")).at(-1).body.messages;
        assert.equal(msgs.at(-2).role, "user");
        assert.equal(msgs.at(-1).role, "system");
    });

    await step("stop keeps what was written so far", async () => {
        await send("Please be slow");
        await lastReply().locator(".md:has-text('word3')").waitFor();
        await page.click("button[aria-label='Stop']");
        await waitIdle();
        const text = await lastReply().locator(".md").textContent();
        assert.ok(text.startsWith("word0") && !text.includes("word199"));
        await lastReply().locator(".note:has-text('cut short')").waitFor();
    });

    await step("edit an earlier message and continue from there", async () => {
        const n = await page.locator(".turn.user").count();
        await page.locator(".turn.user .bubble", { hasText: "Please be slow" }).click();
        await page.click(".actions.right button:has-text('Edit')");
        await page.fill(".edit-box textarea", "Echo: edited question");
        await page.click(".edit-actions button:has-text('Send')");
        await lastReply().locator(".md:has-text('Echo: edited question')").waitFor();
        await waitIdle();
        assert.equal(await page.locator(".turn.user").count(), n);
    });

    await step("chats are listed, kept after a reload, and can be deleted", async () => {
        await page.click("button[aria-label='Chats']");
        await page.waitForSelector(".drawer-layer.open .chat-row");
        assert.equal(await page.locator(".chat-row").count(), 2);
        await page.waitForTimeout(400); // let the drawer finish sliding in
        await shot("ai-4-drawer");
        await page.reload();
        await page.waitForSelector(".greet");
        await page.click("button[aria-label='Chats']");
        await page.waitForSelector(".drawer-layer.open .chat-row");
        await page.click(".chat-open:has-text('Hello there')");
        await page.waitForSelector(".turn.user .bubble:has-text('Hello there')");
        await page.click("button[aria-label='Chats']");
        await page.click("button[aria-label='Delete “Hello there”']");
        await page.waitForFunction(() => document.querySelectorAll(".chat-row").length === 1);
        await page.click(".scrim", { position: { x: 375, y: 400 } }); // beside the drawer
    });

    await step("a rejected Gemini key explains what to do", async () => {
        await page.click("button[aria-label='Change engine']");
        await page.click(".engine-pick:has-text('Gemini')");
        await page.fill("input[placeholder='Paste your key']", "bad");
        await page.click("button:has-text('Done')");
        await page.click("button[aria-label='New chat']");
        await send("Hi Gemini");
        await page.waitForSelector(".error-box:has-text('Gemini rejected the API key')");
        await page.waitForSelector(".error-box button:has-text('Open settings')");
    });
    await shot("ai-5-error");

    await step("a good Gemini key loads models and picks a sensible one", async () => {
        await page.click(".error-box button:has-text('Open settings')");
        await page.fill("input[placeholder='Paste your key']", "good-key");
        await page.click("button:has-text('Check key')");
        await page.waitForSelector(".check-row .ok:has-text('4 models')");
        assert.equal(await page.locator(".engine.on input[list]").inputValue(), "gemini-3.8-flash");
        await page.click("button:has-text('Done')");
        await lastReply().locator("button:has-text('Retry')").click();
        await lastReply().locator(".md:has-text('You said: Hi Gemini')").waitFor();
        await waitIdle();
        const req = (await requests("/v1/chat/completions")).at(-1);
        assert.equal(req.body.model, "gemini-3.8-flash");
        assert.equal(req.headers.authorization, "Bearer good-key");
        await lastReply().locator(".thinking-head:has-text('Thought for')").waitFor();
    });

    await step("photos can be attached on engines that read images", async () => {
        await page.setInputFiles("input[type=file]", { name: "dot.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
        await page.waitForSelector(".attach img");
        await send("What is this?");
        await lastReply().locator(".md:has-text('You said: What is this?')").waitFor();
        await waitIdle();
        const req = (await requests("/v1/chat/completions")).at(-1);
        const parts = req.body.messages.at(-1).content;
        assert.equal(parts[0].type, "image_url");
        assert.match(parts[0].image_url.url, /^data:image\/jpeg;base64,/);
        await page.waitForSelector(".turn.user .thumbs img");
    });

    await step("no errors in the console", async () => {
        assert.deepEqual(errors, []);
    });
} finally {
    await browser.close();
    app.close();
    mock.kill();
}
