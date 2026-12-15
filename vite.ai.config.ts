import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

// Drift, the AI chat app. Built separately from Driftcord into dist/ai/, so it
// installs as its own Home Screen app at <site>/ai/.
export default defineConfig(() => {
    // The app calls whichever AI service the person picks (including a custom
    // URL), so any HTTPS origin may be reached; scripts are ours only.
    const mock = process.env.VITE_MOCK_BASE;
    const csp = [
        "default-src 'self'",
        "script-src 'self'",
        `connect-src 'self' https:${mock ? ` ${new URL(mock).origin}` : ""}`,
        "img-src 'self' data: blob:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
    ].join("; ");

    return {
        root: "ai",
        base: "./",
        plugins: [
            preact(),
            { name: "csp", transformIndexHtml: (html: string) => html.replace("%CSP%", csp) },
        ],
        build: {
            outDir: process.env.AI_OUT_DIR ?? "../dist/ai",
            emptyOutDir: true,
            target: "safari15",
            sourcemap: false,
        },
    };
});
