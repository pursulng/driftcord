export const API_BASE = import.meta.env.VITE_API_BASE ?? "https://discord.com/api/v10";
export const GATEWAY_URL = import.meta.env.VITE_GATEWAY ?? "wss://gateway.discord.gg";
export const CDN = import.meta.env.VITE_CDN ?? "https://cdn.discordapp.com";

const TOKEN_KEY = "driftcord.token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);
