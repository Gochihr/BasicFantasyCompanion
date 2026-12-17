import { afterEach, describe, expect, it, vi } from 'vitest';
import { isWebhookUrl, sanitizeEmbed, sendToWebhook } from './lib/discord';

const URL = 'https://discord.com/api/webhooks/123456789/abcDEF_-ghi';

afterEach(() => vi.unstubAllGlobals());

describe('discord webhooks', () => {
  it('recognizes webhook URLs', () => {
    expect(isWebhookUrl(URL)).toBe(true);
    expect(isWebhookUrl('https://canary.discord.com/api/webhooks/1/x')).toBe(true);
    expect(isWebhookUrl('https://example.com/api/webhooks/1/x')).toBe(false);
    expect(isWebhookUrl('')).toBe(false);
  });

  it('posts JSON embeds with ?wait=true and no mentions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendToWebhook(URL, { username: 'Elowen', embeds: [{ title: 'Save vs. Spells', description: '🎲 **15**' }] }, 'Bot');
    const [target, init] = fetchMock.mock.calls[0];
    expect(target).toBe(`${URL}?wait=true`);
    const body = JSON.parse(init.body);
    expect(body.username).toBe('Elowen');
    expect(body.embeds[0].title).toBe('Save vs. Spells');
    expect(body.allowed_mentions).toEqual({ parse: [] });
  });

  it('uploads files as multipart with payload_json', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const blob = new Blob(['png'], { type: 'image/png' });
    await sendToWebhook(URL, { embeds: [{ title: 'Map', image: { url: 'attachment://map.png' } }], files: [{ name: 'map.png', blob }] }, 'Bot');
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(JSON.parse(form.get('payload_json') as string).embeds[0].image.url).toBe('attachment://map.png');
    expect((form.get('files[0]') as File).name).toBe('map.png');
  });

  it('retries once on rate limit and reports errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ retry_after: 0.01 }), { status: 429 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendToWebhook(URL, { content: 'hi' }, 'Bot');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unknown Webhook', { status: 404 })));
    await expect(sendToWebhook(URL, { content: 'hi' }, 'Bot')).rejects.toThrow(/404/);
  });

  it('trims embeds to Discord limits', () => {
    const e = sanitizeEmbed({ title: 'x'.repeat(300), fields: Array.from({ length: 30 }, (_, i) => ({ name: `f${i}`, value: 'v'.repeat(2000) })) });
    expect(e.title!.length).toBe(256);
    expect(e.fields).toHaveLength(25);
    expect(e.fields![0].value.length).toBe(1024);
  });
});
