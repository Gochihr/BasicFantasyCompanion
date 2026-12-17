// Discord webhook integration. Each kind of post can go to its own channel
// (its own webhook URL); any left blank falls back to the default webhook.

import { dbGet, dbPut } from './db';

export type DiscordChannel = 'characters' | 'rolls' | 'npcs' | 'maps' | 'initiative';

export const CHANNEL_LABELS: Record<DiscordChannel, { label: string; help: string }> = {
  characters: { label: 'Character sheets', help: 'Character summaries posted from the sheet.' },
  rolls: { label: 'Dice rolls', help: 'Rolls from sheets, NPCs, initiative and the dice tray.' },
  npcs: { label: 'NPC stat blocks', help: 'Monster / NPC stat blocks from the bestiary.' },
  maps: { label: 'Battle map images', help: 'PNG snapshots of the battle map.' },
  initiative: { label: 'Initiative', help: 'Initiative order and round updates.' },
};

export interface DiscordSettings {
  defaultWebhook: string;
  webhooks: Record<DiscordChannel, string>;
  /** Post every roll automatically (otherwise use the send button in the roll log). */
  autoPostRolls: boolean;
  /** Display name used when a post isn't tied to a character. */
  botName: string;
}

export const DEFAULT_DISCORD: DiscordSettings = {
  defaultWebhook: '',
  webhooks: { characters: '', rolls: '', npcs: '', maps: '', initiative: '' },
  autoPostRolls: false,
  botName: 'Basic Fantasy Companion',
};

let cache: DiscordSettings | null = null;
const listeners = new Set<(s: DiscordSettings) => void>();

export async function loadDiscordSettings(): Promise<DiscordSettings> {
  if (cache) return cache;
  const saved = await dbGet<Partial<DiscordSettings>>('kv', 'discord');
  cache = {
    ...DEFAULT_DISCORD,
    ...saved,
    webhooks: { ...DEFAULT_DISCORD.webhooks, ...(saved?.webhooks ?? {}) },
  };
  return cache;
}

export async function saveDiscordSettings(s: DiscordSettings) {
  cache = s;
  await dbPut('kv', 'discord', s);
  listeners.forEach((l) => l(s));
}

export function onDiscordSettings(fn: (s: DiscordSettings) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const WEBHOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+\/?$/;

export function isWebhookUrl(url: string): boolean {
  return WEBHOOK_RE.test(url.trim());
}

export function webhookFor(s: DiscordSettings, channel: DiscordChannel): string {
  const url = s.webhooks[channel]?.trim() || s.defaultWebhook.trim();
  return isWebhookUrl(url) ? url : '';
}

export async function hasWebhook(channel: DiscordChannel): Promise<boolean> {
  return !!webhookFor(await loadDiscordSettings(), channel);
}

export interface DiscordEmbed {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
  image?: { url: string };
  thumbnail?: { url: string };
}

export interface DiscordMessage {
  content?: string;
  username?: string;
  avatar_url?: string;
  embeds?: DiscordEmbed[];
  files?: { name: string; blob: Blob }[];
}

const LIMITS = { title: 256, description: 4096, fieldName: 256, fieldValue: 1024, fields: 25, content: 2000 };

function trim(s: string | undefined, n: number) {
  if (!s) return s;
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Make an embed safe for Discord's size limits. */
export function sanitizeEmbed(e: DiscordEmbed): DiscordEmbed {
  return {
    ...e,
    title: trim(e.title, LIMITS.title),
    description: trim(e.description, LIMITS.description),
    fields: e.fields
      ?.filter((f) => f.name && f.value)
      .slice(0, LIMITS.fields)
      .map((f) => ({ ...f, name: trim(f.name, LIMITS.fieldName)!, value: trim(f.value, LIMITS.fieldValue)! })),
  };
}

export async function sendToWebhook(url: string, msg: DiscordMessage, botName: string): Promise<void> {
  const payload = {
    content: trim(msg.content, LIMITS.content),
    username: trim(msg.username || botName, 80),
    avatar_url: msg.avatar_url,
    embeds: msg.embeds?.slice(0, 10).map(sanitizeEmbed),
    allowed_mentions: { parse: [] as string[] },
  };
  const target = url.trim() + (url.includes('?') ? '&' : '?') + 'wait=true';
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    if (msg.files?.length) {
      const form = new FormData();
      form.append('payload_json', JSON.stringify(payload));
      msg.files.forEach((f, i) => form.append(`files[${i}]`, f.blob, f.name));
      res = await fetch(target, { method: 'POST', body: form });
    } else {
      res = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    if (res.ok) return;
    if (res.status === 429 && attempt === 0) {
      const body = await res.json().catch(() => ({}));
      await new Promise((r) => setTimeout(r, Math.min(5000, ((body as { retry_after?: number }).retry_after ?? 1) * 1000)));
      continue;
    }
    const text = await res.text().catch(() => '');
    throw new Error(`Discord returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
}

export async function postToDiscord(channel: DiscordChannel, msg: DiscordMessage): Promise<void> {
  const s = await loadDiscordSettings();
  const url = webhookFor(s, channel);
  if (!url) throw new Error(`No Discord webhook set for "${CHANNEL_LABELS[channel].label}". Add one in Settings.`);
  await sendToWebhook(url, msg, s.botName);
}

export const COLORS = {
  gold: 0xc9a227,
  red: 0xb3261e,
  green: 0x2e7d32,
  blue: 0x3b6fb6,
  purple: 0x7b4bb3,
  gray: 0x6b6b6b,
};
