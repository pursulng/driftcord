import type { Channel, Guild } from "../api/types";

export const VIEW_CHANNEL = 1n << 10n;
export const SEND_MESSAGES = 1n << 11n;
export const READ_HISTORY = 1n << 16n;
const ADMINISTRATOR = 1n << 3n;

/** Discord's permission algorithm: base role permissions, then channel overwrites. */
export function computePermissions(guild: Guild, channel: Channel | undefined, userId: string, memberRoles: string[] | undefined): bigint {
    if (guild.owner_id === userId) return ~0n;
    // Without member data, assume access; the API refuses anything we can't open.
    if (!memberRoles) return ~0n;

    const roles = new Map(guild.roles.map(r => [r.id, r]));
    let perms = BigInt(roles.get(guild.id)?.permissions ?? "0");
    for (const id of memberRoles) perms |= BigInt(roles.get(id)?.permissions ?? "0");
    if (perms & ADMINISTRATOR) return ~0n;
    if (!channel?.permission_overwrites) return perms;

    const ow = channel.permission_overwrites;
    const everyone = ow.find(o => o.id === guild.id);
    if (everyone) perms = (perms & ~BigInt(everyone.deny)) | BigInt(everyone.allow);

    let allow = 0n, deny = 0n;
    for (const o of ow) {
        if (o.type === 0 && memberRoles.includes(o.id)) {
            allow |= BigInt(o.allow);
            deny |= BigInt(o.deny);
        }
    }
    perms = (perms & ~deny) | allow;

    const member = ow.find(o => o.type === 1 && o.id === userId);
    if (member) perms = (perms & ~BigInt(member.deny)) | BigInt(member.allow);
    return perms;
}

export const can = (perms: bigint, flag: bigint) => (perms & flag) === flag;
