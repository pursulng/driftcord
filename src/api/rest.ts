import { API_BASE, getToken } from "./config";

export class ApiError extends Error {
    constructor(public status: number, public body: any) {
        super(body?.message ?? `HTTP ${status}`);
    }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Calls Discord's REST API, retrying once per rate limit. */
export async function api<T = any>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
    const token = init.token ?? getToken();
    if (!token) throw new ApiError(401, { message: "Not logged in" });

    for (let attempt = 0; attempt < 4; attempt++) {
        const res = await fetch(API_BASE + path, {
            method: init.method ?? "GET",
            headers: {
                Authorization: token,
                ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
            },
            body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        });
        if (res.status === 429) {
            const data = await res.json().catch(() => ({}));
            await sleep(Math.min(10, Number(data.retry_after ?? 1)) * 1000);
            continue;
        }
        if (res.status === 204) return undefined as T;
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new ApiError(res.status, data);
        return data as T;
    }
    throw new ApiError(429, { message: "Rate limited; try again shortly." });
}
