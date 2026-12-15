/**
 * End-to-end test: builds the app against the mock server and drives it on an
 * emulated iPhone. Screenshots land in test/screenshots/.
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

const MOCK = 8787, APP = 4173;
const shots = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(shots, { recursive: true });

execSync("npx vite build --outDir dist-test --emptyOutDir", {
    stdio: "inherit",
    env: { ...process.env, VITE_API_BASE: `http://localhost:${MOCK}/api/v10`, VITE_GATEWAY: `ws://localhost:${MOCK}`, VITE_CDN: `http://localhost:${MOCK}/cdn` },
});

const mock = spawn("node", ["test/mockDiscord.mjs", String(MOCK)], { stdio: "inherit" });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const app = http.createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    const file = join("dist-test", p === "/" ? "index.html" : p);
    try {
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
        res.end(body);
    } catch { res.writeHead(404); res.end(); }
}).listen(APP);
await new Promise(r => setTimeout(r, 600));

const mockGet = async path => (await fetch(`http://localhost:${MOCK}${path}`)).json();
const event = (t, d) => fetch(`http://localhost:${MOCK}/__test/event`, { method: "POST", body: JSON.stringify({ t, d }) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", d => d.accept());

const step = async (name, fn) => {
    try { await fn(); console.log(`✔ ${name}`); }
    catch (e) { console.log(`✖ ${name}\n  ${e.message}`); process.exitCode = 1; }
};
// A message row, not counting reply previews that quote it.
const msgRow = text => page.locator(".msg:not(:has(.reply-preview))", { hasText: text });
const shot = name => page.screenshot({ path: join(shots, `${name}.png`) });

try {
    await page.goto(`http://localhost:${APP}/`);

    await step("rejects wrong credentials", async () => {
        await page.waitForSelector("#email");
        await page.fill("#email", "test@test.com");
        await page.fill("#password", "wrong");
        await page.click(".btn:has-text('Log in')");
        await page.waitForSelector(".error");
    });
    await shot("1-login");

    await step("logs in with email+password and shows DMs", async () => {
        await page.fill("#password", "password");
        await page.click(".btn:has-text('Log in')");
        await page.waitForSelector(".chan-header:has-text('Direct Messages')");
        await page.waitForSelector(".chan:has-text('Mika')");
    });

    await step("server list hides channels without view permission", async () => {
        await page.click("[aria-label='Drift Lab']");
        await page.waitForSelector(".chan:has-text('general')");
        assert.equal(await page.locator(".chan:has-text('staff-only')").count(), 0);
        assert.ok(await page.locator(".chan:has-text('Lounge')").isDisabled());
    });
    await shot("2-channels");

    await step("opens a channel and renders markdown", async () => {
        await page.click(".chan:has-text('general')");
        await page.waitForSelector(".msg:has-text('Welcome to')");
        assert.equal(await page.locator(".msg strong:has-text('Drift Lab')").count(), 1);
        assert.equal(await page.locator(".md-mention:has-text('@Drifter')").count(), 1);
        assert.equal(await page.locator(".md-channel:has-text('#announcements')").count(), 1);
        assert.equal(await page.locator(".md-codeblock").count(), 1);
        assert.equal(await page.locator(".md-spoiler").count(), 1);
        assert.equal(await page.locator(".reply-preview").count(), 1);
        assert.equal(await page.locator(".reaction.me").count(), 1);
    });
    await page.waitForTimeout(300);
    await shot("3-chat");

    await step("ClearURLs strips trackers from a sent link", async () => {
        await page.fill(".composer textarea", "look https://example.com/a?utm_source=x&id=5&fbclid=abc");
        await page.click(".send");
        await page.waitForSelector(".msg a:has-text('https://example.com/a?id=5')");
        const post = (await mockGet("/__test/log")).filter(l => l.method === "POST" && l.path.endsWith("/messages")).at(-1);
        assert.equal(post.body.content, "look https://example.com/a?id=5");
    });

    await step("typing indicator is sent, and live typing from others shows", async () => {
        const typed = (await mockGet("/__test/log")).some(l => l.path?.endsWith("/typing"));
        assert.ok(typed, "expected a typing request");
        await event("TYPING_START", { channel_id: "400000000000000002", user_id: "100000000000000002" });
        await page.waitForSelector(".typing:has-text('Mika is typing')");
    });

    await step("live messages from the gateway appear", async () => {
        await event("MESSAGE_CREATE", { id: "1399999999999999990", channel_id: "400000000000000002", author: { id: "100000000000000002", username: "mika", global_name: "Mika" },
            content: "live from the gateway", timestamp: new Date().toISOString(), edited_timestamp: null, attachments: [], embeds: [], mentions: [], type: 0 });
        await page.waitForSelector(".msg:has-text('live from the gateway')");
    });

    await step("reply via long-press menu", async () => {
        await msgRow("live from the gateway").click({ button: "right" });
        await page.click(".sheet-item:has-text('Reply')");
        await page.waitForSelector(".composer-context:has-text('Replying to')");
        await page.fill(".composer textarea", "replying!");
        await page.click(".send");
        await page.waitForSelector(".msg:has-text('replying!') .reply-preview");
    });

    await step("edit and delete own message", async () => {
        await page.locator(".msg:has-text('replying!')").last().click({ button: "right" });
        await page.click(".sheet-item:has-text('Edit')");
        await page.waitForFunction(() => document.querySelector(".composer textarea")?.value === "replying!");
        await page.fill(".composer textarea", "replying (edited text)");
        await page.click(".send");
        await page.waitForSelector(".msg:has-text('replying (edited text)') .edited");
        await page.locator(".msg:has-text('replying (edited text)')").click({ button: "right" });
        await page.click(".sheet-item:has-text('Delete')");
        await page.waitForFunction(() => !document.body.innerText.includes("replying (edited text)"));
    });

    await step("reaction toggles from the quick-react bar", async () => {
        await msgRow("live from the gateway").click({ button: "right" });
        await page.click(".quick-reacts button:has-text('😂')");
        await page.waitForSelector(".msg:has-text('live from the gateway') .reaction.me:has-text('😂')");
    });

    await step("no-send channel shows a notice", async () => {
        await page.click(".back");
        await page.click(".chan:has-text('announcements')");
        await page.waitForSelector(".composer.disabled");
        await page.waitForSelector(".md-h1:has-text('Rules')");
    });

    await step("enable plugins in settings", async () => {
        await page.click(".back");
        await page.click("[aria-label='Settings']");
        for (const name of ["MessageLogger", "SilentTyping", "NoReplyMention"]) await page.click(`[role=switch][aria-label='${name}']`);
        await page.click("[aria-label='TextReplace settings']");
        await page.click("[role=switch][aria-label='TextReplace']");
        await page.fill(".card:has-text('TextReplace') textarea", "teh => the");
        await page.click(".segmented button:has-text('Midnight')");
        await page.fill("textarea.code >> nth=0", ".author { letter-spacing: 1px; }");
    });
    await shot("4-settings");

    await step("plugins act on messages", async () => {
        await page.click(".back");
        await page.click(".chan:has-text('general')");
        await page.waitForSelector(".msg:has-text('live from the gateway')");
        const before = (await mockGet("/__test/log")).filter(l => l.path?.endsWith("/typing")).length;
        await page.waitForTimeout(8100); // past the typing throttle
        await page.fill(".composer textarea", "teh plan");
        await page.click(".send");
        await page.waitForSelector(".msg:has-text('the plan')");
        const log = await mockGet("/__test/log");
        assert.equal(log.filter(l => l.path?.endsWith("/typing")).length, before, "SilentTyping should block typing");

        // NoReplyMention
        await page.locator(".msg:has-text('the plan')").click({ button: "right" });
        await page.click(".sheet-item:has-text('Reply')");
        await page.fill(".composer textarea", "quiet reply");
        await page.click(".send");
        await page.waitForSelector(".msg:has-text('quiet reply')");
        const post = (await mockGet("/__test/log")).filter(l => l.method === "POST" && l.path.endsWith("/messages")).at(-1);
        assert.equal(post.body.allowed_mentions?.replied_user, false);

        // MessageLogger keeps a deleted message and the old text of an edit.
        const target = await msgRow("live from the gateway").count();
        assert.equal(target, 1);
        await event("MESSAGE_UPDATE", { id: "1399999999999999990", channel_id: "400000000000000002", content: "edited live message", edited_timestamp: new Date().toISOString(),
            author: { id: "100000000000000002", username: "mika" }, attachments: [], embeds: [], mentions: [] });
        await page.waitForSelector(".msg:has-text('edited live message') .msg-old:has-text('live from the gateway')");
        await event("MESSAGE_DELETE", { id: "1399999999999999990", channel_id: "400000000000000002" });
        await page.waitForSelector(".msg.msg-deleted:has-text('edited live message')");
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "midnight");
        assert.match(await page.evaluate(() => document.getElementById("quickcss")?.textContent ?? ""), /letter-spacing/);
    });
    await page.waitForTimeout(300);
    await shot("5-plugins");

    await step("unread badge for messages in other channels", async () => {
        await event("MESSAGE_CREATE", { id: "1399999999999999991", channel_id: "500000000000000001", author: { id: "100000000000000002", username: "mika", global_name: "Mika" },
            content: "ping", timestamp: new Date().toISOString(), edited_timestamp: null, attachments: [], embeds: [], mentions: [], type: 0 });
        await page.click(".back");
        await page.click("[aria-label='Direct messages']");
        await page.waitForSelector(".chan.unread:has-text('Mika') .badge");
    });

    await step("app is installable (manifest + icons)", async () => {
        const manifest = await page.evaluate(() => fetch(document.querySelector("link[rel=manifest]").href).then(r => r.json()));
        assert.equal(manifest.display, "standalone");
        const icon = await page.evaluate(() => fetch(document.querySelector("link[rel=apple-touch-icon]").href).then(r => r.status));
        assert.equal(icon, 200);
    });

    await step("email+password login path works end to end", async () => {
        // start fresh: clear stored token and reload
        await page.evaluate(() => { localStorage.clear(); });
        await page.goto(`http://localhost:${APP}/`);
        await page.waitForSelector("#email");
        // wrong password shows an error
        await page.fill("#email", "test@test.com");
        await page.fill("#password", "nope");
        await page.click(".btn:has-text('Log in')");
        await page.waitForSelector(".error:has-text('invalid')");
        // correct password logs in
        await page.fill("#password", "password");
        await page.click(".btn:has-text('Log in')");
        await page.waitForSelector(".chan-header:has-text('Direct Messages')");
    });

    await step("2-factor code path works", async () => {
        await page.evaluate(() => { localStorage.clear(); });
        await page.goto(`http://localhost:${APP}/`);
        await page.fill("#email", "mfa@test.com");
        await page.fill("#password", "password");
        await page.click(".btn:has-text('Log in')");
        await page.waitForSelector("#code");
        await page.fill("#code", "000000");
        await page.click(".btn:has-text('Verify')");
        await page.waitForSelector(".error:has-text(\"didn't work\")");
        await page.fill("#code", "123456");
        await page.click(".btn:has-text('Verify')");
        await page.waitForSelector(".chan-header:has-text('Direct Messages')");
    });

    await step("token fallback is still available", async () => {
        await page.evaluate(() => { localStorage.clear(); });
        await page.goto(`http://localhost:${APP}/`);
        await page.click(".link:has-text('token instead')");
        await page.waitForSelector("#token");
        await page.fill("#token", "test-token");
        await page.click(".btn:has-text('Log in')");
        await page.waitForSelector(".chan-header:has-text('Direct Messages')");
    });

    await step("no page errors", async () => {
        const real = errors.filter(e => !/Failed to load resource|hcaptcha/i.test(e));
        assert.deepEqual(real, []);
    });
} finally {
    await browser.close();
    app.close();
    mock.kill();
}
