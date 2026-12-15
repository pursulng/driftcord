# Driftcord (web)

A Discord client that runs in Safari and installs to your iPhone's Home Screen like an app.
It's built around Vencord-style plugins, themes and QuickCSS.

> ⚠️ Logging into your account from a third-party client breaks Discord's Terms of Service.
> Discord may ask you to verify your account or, rarely, lock it. Not affiliated with Discord.

## Features

- Servers, channels (grouped by category, with permission checks) and DMs
- Live messages, edits, deletions, typing indicators and reactions over Discord's gateway
- Markdown: bold, italics, underline, strikethrough, spoilers, code, quotes, headings, mentions, custom emoji, timestamps
- Images, videos, files and link embeds
- Long-press a message to reply, react, copy, edit or delete
- Dark, Midnight (OLED) and Light themes, custom accent colour, compact mode
- QuickCSS and online theme links
- Works offline-first as an installed app; your token stays on the device

### Plugins

| Plugin | Default | What it does |
|---|---|---|
| ClearURLs | on | Strips `utm_*`, `fbclid`, `si` and other trackers from links you send |
| MessageLogger | off | Keeps deleted messages (in red) and earlier versions of edited ones while the app is open |
| NoReplyMention | off | Replies don't ping the person you reply to |
| SilentTyping | off | Others don't see you typing |
| TextReplace | off | Your own find → replace rules for outgoing messages |
| HideWords | off | Blurs messages containing words you choose (tap and hold to peek) |

## Put it on your iPhone

The app is a static website, so it needs to be hosted on HTTPS. GitHub Pages is free:

1. Create a GitHub repository and push this folder to it.
2. Run `npm install && npm run build` and publish the `dist/` folder. The simplest way: in the repository, open
   **Settings → Pages**, set **Source** to **GitHub Actions**, and add the workflow in `.github/workflows/pages.yml` (included).
3. Open the Pages URL in **Safari** on your iPhone, tap **Share → Add to Home Screen**.
4. Open Driftcord from your Home Screen and paste your token (the login screen explains how to find it).

## Drift: an AI chat app (in `ai/`)

Drift is a separate app in this repository: an AI chat you install the same way, at `<your Pages URL>/ai/`.
There is no account and nothing to sign in to. Chats and keys stay on the phone.

- Streaming replies with Markdown, tables and code blocks (with a Copy button)
- Reply styles: Balanced, Playful, Blunt and Teacher, plus an "About you" note for every new chat
- **Think** for deeper reasoning, **Web** for live web search with sources (Claude)
- Photos: attach up to four images and ask about them
- Edit an earlier message, write a new reply, stop a reply midway, read a reply aloud, share it
- Chat history in a side drawer, kept on the device (IndexedDB)

### Engines

Pick one in Settings. Keys are stored on the phone and only sent to the service they belong to.

| Engine | Key | Notes |
|---|---|---|
| Free | none | [Pollinations](https://pollinations.ai)' free tier: one reply every 45 seconds, smaller model, sometimes down. Drift waits out the limit by itself. |
| Claude | [Anthropic API key](https://platform.claude.com/keys/api-keys) (paid) | Claude Opus 5.5 by default (Sonnet 5.5 and Haiku 5.5 to choose from), with adaptive thinking, web search and refusal fallback. |
| Gemini | [Google AI Studio key](https://aistudio.google.com/apikey) (free tier) | Uses Gemini's OpenAI-compatible API. |
| Grok (xAI) | [xAI key](https://console.x.ai) (paid) | |
| OpenRouter | [OpenRouter key](https://openrouter.ai/keys) | Hundreds of models, some free. |
| Other | optional | Any OpenAI-compatible API that allows requests from browsers. |

### Put Drift on your iPhone

Once this repository is deployed to GitHub Pages (see above), open `https://<you>.github.io/<repo>/ai/` in
**Safari**, tap **Share → Add to Home Screen**, and open Drift from your Home Screen.

## Develop

```sh
npm install
npm run dev     # local dev server
npm run dev:ai  # local dev server for Drift
npm run build   # type-check and build both apps into dist/ (Drift into dist/ai/)
npm test        # drives both apps on an emulated iPhone, against mock Discord and mock AI servers
npm run test:ai # Drift only
npm run mock    # run the mock Discord server alone (token: test-token)
```

Icons are drawn from each app's `icon.svg`: `node test/makeIcons.cjs` (Driftcord) or `node test/makeIcons.cjs ai/public/icons` (Drift).

To point a build at the mock server: `VITE_API_BASE=http://localhost:8787/api/v10 VITE_GATEWAY=ws://localhost:8787 VITE_CDN=http://localhost:8787/cdn npm run build`.

### Writing a plugin

Add an object to `src/plugins/builtins.ts`. Every hook is optional:

```ts
const Shout: Plugin = {
    name: "Shout",
    description: "Uppercases your messages.",
    settings: { loud: { type: "boolean", label: "Uppercase everything", default: true } },
    beforeSend(msg) { if (store("Shout").loud) msg.content = msg.content.toUpperCase(); },
    beforeTyping() { /* return false to hide typing */ },
    onEvent(type, data) { /* see gateway events; return true to skip default handling */ },
    messageClass(msg) { return msg.author.bot ? "from-bot" : undefined; },
};
```

## Not yet supported

Voice and video, uploading files, threads and forum posts, notifications while closed, and syncing read
state with other devices (unread dots are local to this session).
