import type { AssistantMsg, Msg, UserMsg } from "../types";

export type Turn =
    | { role: "user"; msg: UserMsg }
    | { role: "assistant"; msg: AssistantMsg }
    | { role: "system"; text: string };

/** An assistant reply worth sending back to the model: it has an answer. */
export const usable = (m: AssistantMsg) => !!m.text.trim() || (!!m.raw?.length && !m.partial);

/**
 * The chat as the model should see it. Failed replies are left out, and a
 * mid-chat instruction is placed after a user message and before the next reply
 * (or at the end), which is where the APIs accept one.
 */
export function turns(history: Msg[]): Turn[] {
    const out: Turn[] = [];
    let pending: string[] = [];
    for (const m of history) {
        if (m.role === "system") pending.push(m.text);
        else if (m.role === "user") out.push({ role: "user", msg: m });
        else if (usable(m)) {
            for (const text of pending) out.push({ role: "system", text });
            pending = [];
            out.push({ role: "assistant", msg: m });
        }
    }
    for (const text of pending) out.push({ role: "system", text });
    return out;
}
