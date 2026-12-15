import type { PersonaId } from "./types";

export interface Persona { id: PersonaId; name: string; hint: string; instruction: string }

export const PERSONAS: Persona[] = [
    {
        id: "default",
        name: "Balanced",
        hint: "Clear and thorough, brief when the question is simple.",
        instruction: "Match the depth of your answer to the question: a quick fact gets a sentence or two, a hard problem gets a careful, well-organized answer.",
    },
    {
        id: "playful",
        name: "Playful",
        hint: "Witty, a bit cheeky, still right.",
        instruction: "Be witty and a little cheeky: dry humor, playful asides, and a friendly roast when the user invites one. The jokes never get in the way of a correct, useful answer, and you drop them when the topic is serious or the user is upset.",
    },
    {
        id: "blunt",
        name: "Blunt",
        hint: "Straight answers, no hedging.",
        instruction: "Skip pleasantries, filler and hedging. Lead with the direct answer, then give only the reasoning that matters. If the user is wrong, say so plainly and explain why.",
    },
    {
        id: "teacher",
        name: "Teacher",
        hint: "Explains step by step.",
        instruction: "Explain like a patient tutor: start from what the user likely already knows, build up step by step, use concrete examples and analogies, and when it helps, end with one short question that checks understanding.",
    },
];

export const persona = (id: PersonaId) => PERSONAS.find(p => p.id === id) ?? PERSONAS[0];

/** The system prompt for a new chat. Fixed for the chat's lifetime. */
export function systemPrompt(id: PersonaId, aboutMe: string, now = new Date()): string {
    const date = now.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const parts = [
        "You are a helpful AI assistant inside Drift, a chat app on the user's phone.",
        `Today is ${date}.`,
        "Be genuinely useful: answer the question that was asked, get the facts right, and say when you are unsure or when something may have changed since your training.",
        "The user reads on a small screen. Use Markdown when it helps (short paragraphs, lists, tables, fenced code blocks with a language), and don't pad answers.",
        persona(id).instruction,
    ];
    const about = aboutMe.trim();
    if (about) parts.push(`What the user has told you about themselves:\n${about}`);
    return parts.join("\n\n");
}

export const styleChange = (id: PersonaId) =>
    `The user switched the reply style to "${persona(id).name}". From now on: ${persona(id).instruction}`;
