/**
 * A small stand-in for Discord's REST API and gateway, for testing the client
 * without a real account. Run: node test/mockDiscord.mjs [port]
 */
import http from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.argv[2] ?? process.env.MOCK_PORT ?? 8787);
const TOKEN = "test-token";
let snow = 1300000000000000000n;
const id = () => String(snow++);

const me = { id: "100000000000000001", username: "drifter", global_name: "Drifter", avatar: null };
const mika = { id: "100000000000000002", username: "mika", global_name: "Mika", avatar: null };
const rory = { id: "100000000000000003", username: "rory", global_name: "Rory", avatar: null };

const G1 = "200000000000000001", G2 = "200000000000000002";
const perms = String((1n << 10n) | (1n << 11n) | (1n << 16n) | (1n << 6n));
const guilds = [
    {
        id: G1, name: "Drift Lab", icon: null, owner_id: rory.id,
        roles: [{ id: G1, name: "@everyone", permissions: perms, position: 0, color: 0 }, { id: "300000000000000001", name: "Crew", permissions: "0", position: 1, color: 0x22d3ee }],
        channels: [
            { id: "400000000000000001", type: 4, name: "Text Channels", position: 0 },
            { id: "400000000000000002", type: 0, name: "general", position: 0, parent_id: "400000000000000001", topic: "Say hi 👋" },
            { id: "400000000000000003", type: 0, name: "memes", position: 1, parent_id: "400000000000000001" },
            { id: "400000000000000004", type: 0, name: "staff-only", position: 2, parent_id: "400000000000000001",
                permission_overwrites: [{ id: G1, type: 0, allow: "0", deny: String(1n << 10n) }] },
            { id: "400000000000000005", type: 5, name: "announcements", position: 3, parent_id: "400000000000000001",
                permission_overwrites: [{ id: G1, type: 0, allow: "0", deny: String(1n << 11n) }] },
            { id: "400000000000000006", type: 4, name: "Voice", position: 1 },
            { id: "400000000000000007", type: 2, name: "Lounge", position: 0, parent_id: "400000000000000006" },
        ],
    },
    {
        id: G2, name: "Night Owls", icon: null, owner_id: me.id,
        roles: [{ id: G2, name: "@everyone", permissions: perms, position: 0, color: 0 }],
        channels: [{ id: "400000000000000010", type: 0, name: "late-night", position: 0 }],
    },
];
const DM = { id: "500000000000000001", type: 1, recipients: [mika], last_message_id: null };

const ago = min => new Date(Date.now() - min * 60_000).toISOString();
const mk = (channel_id, author, content, extra = {}) => ({
    id: id(), channel_id, author, content, timestamp: ago(extra.min ?? 1), edited_timestamp: null,
    attachments: [], embeds: [], mentions: [], type: 0, ...extra,
});

const store = new Map();
const general = "400000000000000002";
const first = mk(general, rory, "Welcome to **Drift Lab**! Read the rules in <#400000000000000005>.", { min: 60 });
store.set(general, [
    first,
    mk(general, mika, "hey <@100000000000000001> did you try the new build?", { min: 50, mentions: [me] }),
    mk(general, mika, "it has `QuickCSS` now", { min: 49 }),
    mk(general, me, "yep! ||it's great||", { min: 40 }),
    mk(general, rory, "```js\nconst drift = () => \"smooth\";\n```", { min: 30, reactions: [{ count: 3, me: true, emoji: { id: null, name: "🔥" } }, { count: 1, me: false, emoji: { id: null, name: "👀" } }] }),
    mk(general, mika, "> quoting the docs\nthat's how it works", { min: 10, type: 19, referenced_message: first, message_reference: { message_id: first.id } }),
    mk(general, rory, "🚀🚀", { min: 5 }),
]);
store.set(DM.id, [mk(DM.id, mika, "send me that link later", { min: 3 })]);
store.set("400000000000000005", [mk("400000000000000005", rory, "# Rules\n1. Be kind\n-# updated weekly", { min: 100 })]);

export const log = [];
const sockets = new Set();
let seq = 0;
const dispatch = (t, d) => {
    for (const ws of sockets) ws.send(JSON.stringify({ op: 0, t, s: ++seq, d }));
};

const json = (res, code, body) => {
    res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(body === undefined ? "" : JSON.stringify(body));
};

const avatarSvg = n => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="hsl(${(n * 67) % 360} 60% 55%)"/></svg>`;

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") {
        res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Super-Properties", "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE" });
        return res.end();
    }
    if (url.pathname.startsWith("/cdn/")) {
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Access-Control-Allow-Origin": "*" });
        return res.end(avatarSvg(url.pathname.length));
    }
    // Test controls.
    if (url.pathname === "/__test/log") return json(res, 200, log);
    if (url.pathname === "/__test/event") {
        let body = ""; for await (const c of req) body += c;
        const { t, d } = JSON.parse(body);
        dispatch(t, d);
        return json(res, 200, { ok: true });
    }

    const path = url.pathname.replace(/^\/api\/v10/, "");
    let body = "";
    for await (const c of req) body += c;
    const data = body ? JSON.parse(body) : undefined;
    log.push({ method: req.method, path, body: data });

    // --- email/password auth (unauthenticated) ---
    if (path === "/auth/login") {
        if (data.login === "captcha@test.com" && !data.captcha_key)
            return json(res, 400, { captcha_key: ["captcha-required"], captcha_sitekey: "10000000-ffff-ffff-ffff-000000000001", captcha_service: "hcaptcha" });
        if (data.login === "captcha@test.com" && data.captcha_key)
            return json(res, 200, { token: TOKEN, user_id: me.id });
        if (data.login === "mfa@test.com" && data.password === "password")
            return json(res, 200, { token: null, mfa: true, totp: true, sms: false, ticket: "mfa-ticket-1" });
        if (data.login === "test@test.com" && data.password === "password")
            return json(res, 200, { token: TOKEN, user_id: me.id });
        return json(res, 400, { code: 50035, message: "Invalid Form Body", errors: { login: { _errors: [{ code: "INVALID_LOGIN", message: "Login or password is invalid." }] } } });
    }
    if (path === "/auth/mfa/totp") {
        if (data.ticket === "mfa-ticket-1" && data.code === "123456") return json(res, 200, { token: TOKEN });
        return json(res, 400, { message: "Invalid two-factor code" });
    }

    if (req.headers.authorization !== TOKEN) return json(res, 401, { message: "401: Unauthorized", code: 0 });
    if (path === "/users/@me") return json(res, 200, me);

    let m;
    if ((m = /^\/channels\/(\d+)\/messages$/.exec(path))) {
        const list = store.get(m[1]) ?? [];
        if (m[1] === "400000000000000004") return json(res, 403, { message: "Missing Access" });
        if (req.method === "GET") {
            const before = url.searchParams.get("before");
            const limit = Number(url.searchParams.get("limit") ?? 50);
            const pool = before ? list.filter(x => BigInt(x.id) < BigInt(before)) : list;
            return json(res, 200, pool.slice(-limit).reverse());
        }
        const ref = data.message_reference && list.find(x => x.id === data.message_reference.message_id);
        const msg = mk(m[1], me, data.content, { min: 0, nonce: data.nonce, ...(ref ? { type: 19, referenced_message: ref, message_reference: data.message_reference } : {}) });
        store.set(m[1], [...list, msg]);
        setTimeout(() => dispatch("MESSAGE_CREATE", msg), 30);
        return json(res, 200, msg);
    }
    if ((m = /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(path))) {
        const list = store.get(m[1]) ?? [];
        const msg = list.find(x => x.id === m[2]);
        if (!msg) return json(res, 404, { message: "Unknown Message" });
        if (req.method === "DELETE") {
            store.set(m[1], list.filter(x => x !== msg));
            setTimeout(() => dispatch("MESSAGE_DELETE", { id: msg.id, channel_id: m[1] }), 30);
            return json(res, 204);
        }
        Object.assign(msg, { content: data.content, edited_timestamp: new Date().toISOString() });
        setTimeout(() => dispatch("MESSAGE_UPDATE", msg), 30);
        return json(res, 200, msg);
    }
    if (/^\/channels\/\d+\/typing$/.test(path)) return json(res, 204);
    if ((m = /^\/channels\/(\d+)\/messages\/(\d+)\/reactions\/([^/]+)\/@me$/.exec(path))) {
        const name = decodeURIComponent(m[3]);
        setTimeout(() => dispatch(req.method === "PUT" ? "MESSAGE_REACTION_ADD" : "MESSAGE_REACTION_REMOVE",
            { user_id: me.id, channel_id: m[1], message_id: m[2], emoji: { id: null, name } }), 30);
        return json(res, 204);
    }
    json(res, 404, { message: "404: Not Found" });
});

const wss = new WebSocketServer({ server });
wss.on("connection", ws => {
    sockets.add(ws);
    ws.on("close", () => sockets.delete(ws));
    ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 41250 } }));
    ws.on("message", raw => {
        const p = JSON.parse(raw);
        log.push({ op: p.op, d: p.op === 2 ? { token: p.d.token } : p.d });
        if (p.op === 1) ws.send(JSON.stringify({ op: 11 }));
        if (p.op === 2) {
            if (p.d.token !== TOKEN) return ws.close(4004, "Authentication failed.");
            ws.send(JSON.stringify({ op: 0, t: "READY", s: ++seq, d: {
                v: 10, user: me, session_id: "sess", resume_gateway_url: `ws://localhost:${PORT}`,
                guilds, private_channels: [DM], users: [mika, rory],
                merged_members: [[{ user_id: me.id, roles: [] }], [{ user_id: me.id, roles: [] }]],
            } }));
        }
    });
});

server.listen(PORT, () => console.log(`Mock Discord on http://localhost:${PORT} (token: ${TOKEN})`));
