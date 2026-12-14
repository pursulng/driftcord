/** Driftcord's own mark: a drifting comet. */
export function Logo({ size = 40 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
            <defs>
                <linearGradient id="dc-g" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stop-color="#a78bfa" />
                    <stop offset="1" stop-color="#22d3ee" />
                </linearGradient>
            </defs>
            <rect width="64" height="64" rx="18" fill="url(#dc-g)" />
            <path d="M14 44c8-2 16-8 22-16" stroke="#fff" stroke-opacity=".45" stroke-width="5" stroke-linecap="round" fill="none" />
            <path d="M18 50c10-3 18-10 24-19" stroke="#fff" stroke-opacity=".7" stroke-width="4" stroke-linecap="round" fill="none" />
            <circle cx="44" cy="22" r="9" fill="#fff" />
        </svg>
    );
}
