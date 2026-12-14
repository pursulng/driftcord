import { CDN } from "../api/config";
import type { Guild, User } from "../api/types";

export function avatarUrl(u: User, size = 80) {
    if (u.avatar) return `${CDN}/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith("a_") ? "gif" : "webp"}?size=${size}`;
    const index = u.id.length > 5 ? Number((BigInt(u.id) >> 22n) % 6n) : 0;
    return `${CDN}/embed/avatars/${index}.png`;
}

export const guildIconUrl = (g: Guild, size = 96) =>
    g.icon ? `${CDN}/icons/${g.id}/${g.icon}.webp?size=${size}` : undefined;

export function initials(name: string) {
    return name.split(/\s+/).map(w => w[0]).join("").slice(0, 3);
}

export function formatTime(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return `Today at ${time}`;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return `Yesterday at ${time}`;
    return `${d.toLocaleDateString()} ${time}`;
}

export const shortTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function haptic() {
    (navigator as any).vibrate?.(8);
}
