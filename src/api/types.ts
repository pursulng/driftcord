export interface User {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
}

export interface Role { id: string; name: string; permissions: string; position: number; color: number }

export interface Overwrite { id: string; type: 0 | 1; allow: string; deny: string }

export const enum ChannelType {
    GuildText = 0,
    DM = 1,
    GuildVoice = 2,
    GroupDM = 3,
    GuildCategory = 4,
    GuildAnnouncement = 5,
    GuildStageVoice = 13,
    GuildForum = 15,
    GuildMedia = 16,
}

export interface Channel {
    id: string;
    type: ChannelType;
    guild_id?: string;
    name?: string | null;
    topic?: string | null;
    position?: number;
    parent_id?: string | null;
    permission_overwrites?: Overwrite[];
    recipients?: User[];
    recipient_ids?: string[];
    last_message_id?: string | null;
    icon?: string | null;
}

export interface Guild {
    id: string;
    name: string;
    icon: string | null;
    owner_id: string;
    roles: Role[];
    channels: Channel[];
}

export interface Attachment {
    id: string;
    filename: string;
    url: string;
    proxy_url: string;
    content_type?: string;
    width?: number | null;
    height?: number | null;
    size: number;
}

export interface Embed {
    type?: string;
    title?: string;
    description?: string;
    url?: string;
    color?: number;
    author?: { name: string; url?: string };
    thumbnail?: { url: string; proxy_url?: string; width?: number; height?: number };
    image?: { url: string; proxy_url?: string; width?: number; height?: number };
    footer?: { text: string };
    fields?: { name: string; value: string; inline?: boolean }[];
}

export interface Reaction {
    count: number;
    me: boolean;
    emoji: { id: string | null; name: string; animated?: boolean };
}

export interface Message {
    id: string;
    channel_id: string;
    guild_id?: string;
    author: User;
    content: string;
    timestamp: string;
    edited_timestamp: string | null;
    attachments: Attachment[];
    embeds: Embed[];
    mentions: User[];
    mention_roles?: string[];
    reactions?: Reaction[];
    type: number;
    message_reference?: { message_id?: string; channel_id?: string };
    referenced_message?: Message | null;
    member?: { nick?: string | null };
    nonce?: string;
    /** Client-only: added by the MessageLogger plugin. */
    deleted?: boolean;
    /** Client-only: earlier versions, added by the MessageLogger plugin. */
    editHistory?: { content: string; at: string }[];
    /** Client-only: message still sending or failed. */
    pending?: "sending" | "failed";
}
