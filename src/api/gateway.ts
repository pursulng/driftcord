import { GATEWAY_URL } from "./config";

type Dispatch = (type: string, data: any) => void;

export const enum CloseReason { AuthFailed = 4004 }

/**
 * A minimal Discord gateway connection: heartbeats, identify, resume and
 * reconnect with backoff. Uses plain JSON (no compression).
 */
export class Gateway {
    private ws?: WebSocket;
    private seq: number | null = null;
    private sessionId?: string;
    private resumeUrl?: string;
    private heartbeatTimer?: ReturnType<typeof setInterval>;
    private acked = true;
    private backoff = 1000;
    private closedByUs = false;

    onStatus: (s: "connecting" | "connected" | "disconnected") => void = () => { };
    onFatal: (code: number) => void = () => { };

    constructor(private token: string, private dispatch: Dispatch) { }

    connect() {
        this.closedByUs = false;
        this.onStatus("connecting");
        const base = this.sessionId && this.resumeUrl ? this.resumeUrl : GATEWAY_URL;
        const ws = (this.ws = new WebSocket(`${base}/?v=10&encoding=json`));
        ws.onmessage = e => this.onMessage(JSON.parse(e.data));
        ws.onclose = e => this.onClose(e.code);
    }

    close() {
        this.closedByUs = true;
        clearInterval(this.heartbeatTimer);
        this.ws?.close(1000);
    }

    send(op: number, d: unknown) {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ op, d }));
    }

    private heartbeat() {
        if (!this.acked) {
            // Zombie connection: reconnect and resume.
            this.ws?.close(4000);
            return;
        }
        this.acked = false;
        this.send(1, this.seq);
    }

    private identify() {
        this.send(2, {
            token: this.token,
            capabilities: 0,
            properties: {
                os: "iOS",
                browser: "Safari",
                device: "",
                system_locale: navigator.language,
                browser_user_agent: navigator.userAgent,
                browser_version: "",
                os_version: "",
                referrer: "",
                referring_domain: "",
                release_channel: "stable",
            },
            presence: { status: "online", since: 0, activities: [], afk: false },
            compress: false,
        });
    }

    private onMessage(p: { op: number; d: any; s: number | null; t: string | null }) {
        if (p.s != null) this.seq = p.s;
        switch (p.op) {
            case 10: {
                clearInterval(this.heartbeatTimer);
                const interval = p.d.heartbeat_interval;
                this.acked = true;
                setTimeout(() => this.heartbeat(), Math.random() * interval);
                this.heartbeatTimer = setInterval(() => this.heartbeat(), interval);
                if (this.sessionId) this.send(6, { token: this.token, session_id: this.sessionId, seq: this.seq });
                else this.identify();
                break;
            }
            case 11: this.acked = true; break;
            case 1: this.send(1, this.seq); break;
            case 7: this.ws?.close(4000); break; // server asks us to reconnect
            case 9: // invalid session
                if (!p.d) { this.sessionId = undefined; this.seq = null; }
                setTimeout(() => this.ws?.close(4000), 1000 + Math.random() * 4000);
                break;
            case 0:
                if (p.t === "READY") {
                    this.sessionId = p.d.session_id;
                    this.resumeUrl = p.d.resume_gateway_url;
                    this.backoff = 1000;
                    this.onStatus("connected");
                } else if (p.t === "RESUMED") {
                    this.backoff = 1000;
                    this.onStatus("connected");
                }
                this.dispatch(p.t!, p.d);
                break;
        }
    }

    private onClose(code: number) {
        clearInterval(this.heartbeatTimer);
        this.onStatus("disconnected");
        if (this.closedByUs) return;
        if ([4004, 4010, 4011, 4012, 4013, 4014].includes(code)) {
            this.onFatal(code);
            return;
        }
        if ([4007, 4009].includes(code)) { this.sessionId = undefined; this.seq = null; }
        setTimeout(() => this.connect(), this.backoff);
        this.backoff = Math.min(this.backoff * 2, 30000);
    }

    /** Asks for live events (messages, typing) from a large server. */
    subscribeGuild(guildId: string) {
        this.send(14, { guild_id: guildId, typing: true, activities: false, threads: false });
    }
}
