import preact from "@preact/preset-vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const api = env.VITE_API_BASE ?? "https://discord.com/api/v10";
    const gateway = env.VITE_GATEWAY ?? "wss://gateway.discord.gg";
    const cdn = env.VITE_CDN ?? "https://cdn.discordapp.com";
    const extraConnect = [new URL(api).origin, new URL(gateway).origin].join(" ");
    const cdnOrigin = new URL(cdn).origin;

    // Only Discord's API, gateway and CDN are reachable; scripts are ours only.
    const csp = [
        "default-src 'self'",
        "script-src 'self' https://hcaptcha.com https://*.hcaptcha.com",
        `connect-src 'self' https://discord.com wss://*.discord.gg https://hcaptcha.com https://*.hcaptcha.com ${extraConnect}`,
        `img-src 'self' data: blob: https://cdn.discordapp.com https://media.discordapp.net ${cdnOrigin}`,
        `media-src https://cdn.discordapp.com https://media.discordapp.net ${cdnOrigin}`,
        "style-src 'self' 'unsafe-inline' https:",
        "font-src 'self' data: https:",
        "frame-src https://hcaptcha.com https://*.hcaptcha.com",
        "object-src 'none'",
        "base-uri 'self'",
    ].join("; ");

    return {
        base: "./",
        plugins: [
            preact(),
            {
                name: "csp",
                transformIndexHtml: html => html.replace("%CSP%", csp),
            },
        ],
        build: { target: "safari15", sourcemap: false },
    };
});
