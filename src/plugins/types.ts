import type { Message } from "../api/types";

export type PluginSetting =
    | { type: "boolean"; label: string; default: boolean }
    | { type: "string"; label: string; default: string; multiline?: boolean; placeholder?: string }
    | { type: "select"; label: string; default: string; options: { label: string; value: string }[] };

export interface OutgoingMessage {
    content: string;
    allowed_mentions?: { parse?: string[]; replied_user?: boolean };
    message_reference?: { message_id: string };
}

/** What a plugin may hook into. Every hook is optional. */
export interface Plugin {
    name: string;
    description: string;
    enabledByDefault?: boolean;
    settings?: Record<string, PluginSetting>;
    /** Change an outgoing message. Return false to cancel sending. */
    beforeSend?(msg: OutgoingMessage, channelId: string): void | false;
    /** Change an edit before it is sent. */
    beforeEdit?(msg: { content: string }, channelId: string): void;
    /** Return false to stop the typing indicator being sent. */
    beforeTyping?(channelId: string): void | false;
    /**
     * See a gateway event before the app applies it.
     * Return true if the plugin handled it and the default handling must be skipped.
     */
    onEvent?(type: string, data: any): boolean | void;
    /** Extra classes for a rendered message. */
    messageClass?(msg: Message): string | undefined;
}
