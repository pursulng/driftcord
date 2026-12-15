// Icons as inline SVG, drawn on a 24px grid with a 1.8px stroke.
const paths = {
    menu: "M4 7h16M4 12h16M4 17h10",
    compose: "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
    send: "M12 19V5M5 12l7-7 7 7",
    image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    retry: "M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5",
    speak: "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
    share: "M12 3v12M7 8l5-5 5 5M5 13v7h14v-7",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
    close: "M6 6l12 12M18 6 6 18",
    edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
    globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9s1.2-6.4 3.7-9z",
    think: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z",
    gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7 7 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7 7 0 0 1 2-1.2L10.8 3h4l.3 2.4a7 7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z",
    chevron: "M9 6l6 6-6 6",
    down: "M6 9l6 6 6-6",
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
    return (
        <svg class="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"
            fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d={paths[name]} />
        </svg>
    );
}

/** Drift's mark: a lantern glow over two ripples. Breathes while a reply is being written. */
export function Lantern({ size = 28, lit = false }: { size?: number; lit?: boolean }) {
    return (
        <svg class={`lantern${lit ? " lit" : ""}`} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
            <defs>
                <radialGradient id="lantern-orb" cx="0.42" cy="0.38" r="0.62">
                    <stop offset="0" stop-color="#fff1d2" />
                    <stop offset="0.45" stop-color="#f6c36f" />
                    <stop offset="1" stop-color="#d9893a" />
                </radialGradient>
                <radialGradient id="lantern-glow" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0" stop-color="#f6c36f" stop-opacity="0.5" />
                    <stop offset="1" stop-color="#f6c36f" stop-opacity="0" />
                </radialGradient>
            </defs>
            <circle class="lantern-glow" cx="32" cy="27" r="24" fill="url(#lantern-glow)" />
            <circle cx="32" cy="27" r="11" fill="url(#lantern-orb)" />
            <path d="M17 45q6.6-2 13.2 0t13.2 0" fill="none" stroke="#f6c36f" stroke-width="2.6" stroke-linecap="round" opacity=".85" />
            <path d="M22 51q5-1.5 10 0t10 0" fill="none" stroke="#f6c36f" stroke-width="2.2" stroke-linecap="round" opacity=".5" />
        </svg>
    );
}
