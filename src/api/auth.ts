import { API_BASE } from "./config";

/** Static client properties, base64-encoded, so the login looks like a normal browser. */
const SUPER_PROPS = btoa(JSON.stringify({
    os: "iOS", browser: "Safari", device: "iPhone",
    system_locale: navigator.language || "en-US",
    browser_user_agent: navigator.userAgent, browser_version: "17.0",
    os_version: "17.0", referrer: "", referring_domain: "",
    referrer_current: "", referring_domain_current: "", release_channel: "stable",
    client_build_number: 9999, client_event_source: null,
}));

export interface LoginResult {
    status: "ok" | "mfa" | "captcha" | "error";
    token?: string;
    ticket?: string;
    mfaMethods?: { totp: boolean; sms: boolean };
    captcha?: { sitekey: string; rqdata?: string; rqtoken?: string };
    message?: string;
}

async function post(path: string, body: unknown) {
    const res = await fetch(API_BASE + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Super-Properties": SUPER_PROPS },
        body: JSON.stringify(body),
    });
    return res.json().catch(() => ({}));
}

function errorText(data: any): string {
    if (data.errors?.login?._errors?.[0]?.message) return data.errors.login._errors[0].message;
    if (data.errors?.password?._errors?.[0]?.message) return data.errors.password._errors[0].message;
    if (data.code === 50035) return "Invalid email or password.";
    return data.message || "Login failed. Check your email and password.";
}

export async function login(email: string, password: string, captcha?: { key: string; rqtoken?: string }): Promise<LoginResult> {
    const body: any = { login: email.trim(), password, undelete: false, login_source: null, gift_code_sku_id: null };
    if (captcha) { body.captcha_key = captcha.key; if (captcha.rqtoken) body.captcha_rqtoken = captcha.rqtoken; }
    const data = await post("/auth/login", body);

    if (data.token) return { status: "ok", token: data.token };

    const ticket = data.ticket ?? data.mfa?.ticket;
    if (ticket && (data.mfa || data.totp || data.sms)) {
        return { status: "mfa", ticket, mfaMethods: { totp: data.totp ?? data.mfa?.totp ?? true, sms: !!(data.sms ?? data.mfa?.sms) } };
    }
    if (data.captcha_key) {
        return { status: "captcha", captcha: { sitekey: data.captcha_sitekey, rqdata: data.captcha_rqdata, rqtoken: data.captcha_rqtoken } };
    }
    return { status: "error", message: errorText(data) };
}

export async function verifyMfa(method: "totp" | "sms", code: string, ticket: string): Promise<LoginResult> {
    const data = await post(`/auth/mfa/${method}`, { code: code.replace(/\s/g, ""), ticket });
    if (data.token) return { status: "ok", token: data.token };
    return { status: "error", message: data.message || "That code didn't work." };
}

/* ------------------------------ hCaptcha ------------------------------ */

let hcaptchaLoad: Promise<any> | undefined;
function loadHcaptcha(): Promise<any> {
    hcaptchaLoad ??= new Promise((resolve, reject) => {
        if ((window as any).hcaptcha) return resolve((window as any).hcaptcha);
        (window as any).__dcHcaptcha = () => resolve((window as any).hcaptcha);
        const s = document.createElement("script");
        s.src = "https://js.hcaptcha.com/1/api.js?render=explicit&onload=__dcHcaptcha";
        s.async = true; s.defer = true;
        s.onerror = () => reject(new Error("Couldn't load the captcha."));
        document.head.appendChild(s);
    });
    return hcaptchaLoad;
}

/** Renders Discord's hCaptcha challenge and resolves with the solved key. */
export async function solveCaptcha(el: HTMLElement, sitekey: string, rqdata?: string): Promise<string> {
    const h = await loadHcaptcha();
    el.innerHTML = "";
    return new Promise((resolve, reject) => {
        h.render(el, {
            sitekey,
            ...(rqdata ? { rqdata } : {}),
            callback: (token: string) => resolve(token),
            "error-callback": () => reject(new Error("The captcha couldn't be completed here. You may need the token method instead.")),
            "expired-callback": () => reject(new Error("The captcha expired — try again.")),
        });
    });
}
