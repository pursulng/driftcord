import { ChannelType, type Channel } from "../api/types";
import { computePermissions, can, VIEW_CHANNEL } from "../state/permissions";
import { openChannel } from "../state/session";
import * as S from "../state/store";
import { Logo } from "./Logo";
import { avatarUrl, guildIconUrl, haptic, initials } from "./util";

const TEXTUAL = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const SHOWN = [...TEXTUAL, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.GuildForum, ChannelType.GuildMedia];

function GuildRail({ onSettings }: { onSettings: () => void }) {
    const unreadIn = (gid: string) => S.guildById.value.get(gid)?.channels.some(c => S.unread.value[c.id]);
    const dmUnread = S.dms.value.some(c => S.unread.value[c.id]);
    return (
        <nav class="rail" aria-label="Servers">
            <button class={`rail-item ${S.selectedGuild.value === "@me" ? "active" : ""}`} aria-label="Direct messages"
                onClick={() => { haptic(); S.selectedGuild.value = "@me"; }}>
                <Logo size={44} />
                {dmUnread && <span class="pip" />}
            </button>
            <div class="rail-sep" />
            {S.guilds.value.map(g => {
                const icon = guildIconUrl(g);
                return (
                    <button key={g.id} class={`rail-item ${S.selectedGuild.value === g.id ? "active" : ""}`} aria-label={g.name}
                        onClick={() => { haptic(); S.selectedGuild.value = g.id; }}>
                        {icon ? <img src={icon} alt="" loading="lazy" /> : <span class="rail-initials">{initials(g.name)}</span>}
                        {unreadIn(g.id) && <span class="pip" />}
                    </button>
                );
            })}
            <div class="rail-spacer" />
            <button class="rail-item settings-btn" aria-label="Settings" onClick={onSettings}>⚙︎</button>
        </nav>
    );
}

function ChannelRow({ c, label, icon, img }: { c: Channel; label: string; icon?: string; img?: string }) {
    const selectable = TEXTUAL.includes(c.type) || c.type === ChannelType.DM || c.type === ChannelType.GroupDM;
    const count = S.unread.value[c.id];
    return (
        <button class={`chan ${S.selectedChannel.value === c.id ? "active" : ""} ${count ? "unread" : ""}`} disabled={!selectable}
            onClick={() => { haptic(); openChannel(c.id).catch(e => alert(e.message)); }}>
            {img ? <img class="chan-avatar" src={img} alt="" loading="lazy" /> : <span class="chan-icon">{icon}</span>}
            <span class="chan-name">{label}</span>
            {count ? <span class="badge">{count > 99 ? "99+" : count}</span> : null}
        </button>
    );
}

function iconFor(c: Channel) {
    switch (c.type) {
        case ChannelType.GuildAnnouncement: return "📢";
        case ChannelType.GuildVoice:
        case ChannelType.GuildStageVoice: return "🔊";
        case ChannelType.GuildForum:
        case ChannelType.GuildMedia: return "💬";
        default: return "#";
    }
}

function GuildChannels({ guildId }: { guildId: string }) {
    const guild = S.guildById.value.get(guildId);
    if (!guild) return null;
    const meId = S.me.value!.id;
    const roles = S.memberRoles.value[guildId];
    const visible = (c: Channel) => can(computePermissions(guild, c, meId, roles), VIEW_CHANNEL);

    const byPos = (a: Channel, b: Channel) => (a.position ?? 0) - (b.position ?? 0) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
    const channels = guild.channels.filter(c => SHOWN.includes(c.type) && visible(c)).sort((a, b) => {
        // Text above voice within each category, like Discord.
        const va = TEXTUAL.includes(a.type) ? 0 : 1, vb = TEXTUAL.includes(b.type) ? 0 : 1;
        return va - vb || byPos(a, b);
    });
    const categories = guild.channels.filter(c => c.type === ChannelType.GuildCategory).sort(byPos);
    const loose = channels.filter(c => !c.parent_id);

    return (
        <div class="chan-list">
            <header class="chan-header">{guild.name}</header>
            {loose.map(c => <ChannelRow key={c.id} c={c} label={c.name ?? ""} icon={iconFor(c)} />)}
            {categories.map(cat => {
                const inCat = channels.filter(c => c.parent_id === cat.id);
                if (!inCat.length) return null;
                return (
                    <details key={cat.id} open class="cat">
                        <summary>{cat.name}</summary>
                        {inCat.map(c => <ChannelRow key={c.id} c={c} label={c.name ?? ""} icon={iconFor(c)} />)}
                    </details>
                );
            })}
        </div>
    );
}

function DmList() {
    return (
        <div class="chan-list">
            <header class="chan-header">Direct Messages</header>
            {!S.dms.value.length && <p class="muted pad">No conversations yet.</p>}
            {S.dms.value.map(c => {
                const r = S.recipients(c);
                const img = c.type === ChannelType.DM && r[0] ? avatarUrl(r[0], 64) : undefined;
                return <ChannelRow key={c.id} c={c} label={S.channelName(c)} img={img} icon="👥" />;
            })}
        </div>
    );
}

export function Home({ onSettings }: { onSettings: () => void }) {
    const g = S.selectedGuild.value;
    return (
        <div class="home">
            <GuildRail onSettings={onSettings} />
            {g === "@me" ? <DmList /> : <GuildChannels guildId={g} />}
        </div>
    );
}
