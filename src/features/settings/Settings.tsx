import { useEffect, useState } from 'react';
import {
  CHANNEL_LABELS, COLORS, DEFAULT_DISCORD, isWebhookUrl, loadDiscordSettings, saveDiscordSettings, sendToWebhook,
  type DiscordChannel, type DiscordSettings,
} from '../../lib/discord';
import { downloadFile, exportAll, importAll, pickFile } from '../../lib/db';
import { useRolls } from '../../lib/rolls';
import { ConfirmButton } from '../../components/common';
import { themeStore } from '../../theme';

export default function Settings() {
  const [s, setS] = useState<DiscordSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [theme, setTheme] = themeStore.useValue();
  const { notify } = useRolls();

  useEffect(() => {
    loadDiscordSettings().then((x) => setS(structuredClone(x)));
  }, []);
  if (!s) return <div className="page muted">Loading…</div>;

  const edit = (p: Partial<DiscordSettings>) => {
    setS({ ...s, ...p });
    setDirty(true);
  };
  const setHook = (k: DiscordChannel, v: string) => edit({ webhooks: { ...s.webhooks, [k]: v } });

  async function test(url: string, label: string) {
    try {
      await sendToWebhook(url, { embeds: [{ title: '✅ Webhook connected', description: `Basic Fantasy Companion will post **${label}** here.`, color: COLORS.green }] }, s!.botName);
      notify(`Test message sent for ${label}.`, 'success');
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  }

  const field = (value: string, onChange: (v: string) => void, label: string, help: string, fallback: boolean) => {
    const bad = value.trim() && !isWebhookUrl(value);
    return (
      <div className="col" style={{ gap: 4, marginBottom: 12 }}>
        <div className="row">
          <strong>{label}</strong>
          <span className="muted small">{help}</span>
        </div>
        <div className="row">
          <input
            className="grow"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={fallback ? 'Uses the default webhook' : 'https://discord.com/api/webhooks/…'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => (e.target.type = 'text')}
            onBlur={(e) => (e.target.type = 'password')}
            aria-label={`${label} webhook URL`}
          />
          <button disabled={!isWebhookUrl(value)} onClick={() => test(value.trim(), label)}>Test</button>
        </div>
        {bad && <span className="warn small">That doesn't look like a Discord webhook URL.</span>}
      </div>
    );
  };

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <h1>Settings</h1>

      <div className="panel">
        <h2>Discord</h2>
        <p className="small muted">
          In Discord: <em>Channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL</em>. Paste one URL into “Default” to send everything
          to one channel, or give each kind of post its own channel. Webhook URLs are stored only in this browser; anyone with a URL can post to that channel,
          so keep them private.
        </p>
        {field(s.defaultWebhook, (v) => edit({ defaultWebhook: v }), 'Default', 'Used for anything without its own webhook.', false)}
        <hr />
        {(Object.keys(CHANNEL_LABELS) as DiscordChannel[]).map((k) => (
          <div key={k}>{field(s.webhooks[k], (v) => setHook(k, v), CHANNEL_LABELS[k].label, CHANNEL_LABELS[k].help, true)}</div>
        ))}
        <hr />
        <div className="row">
          <label className="inline">
            <input type="checkbox" checked={s.autoPostRolls} onChange={(e) => edit({ autoPostRolls: e.target.checked })} />
            Post every dice roll automatically
          </label>
          <label className="right">
            Post as (name)
            <input value={s.botName} onChange={(e) => edit({ botName: e.target.value })} />
          </label>
        </div>
        <p className="small muted">Rolls from a character sheet post under the character's name. With auto-post off, use the Send button in the roll log.</p>
        <div className="row" style={{ marginTop: 8 }}>
          <button
            className="primary"
            disabled={!dirty}
            onClick={async () => {
              await saveDiscordSettings({ ...s, defaultWebhook: s.defaultWebhook.trim(), webhooks: Object.fromEntries(Object.entries(s.webhooks).map(([k, v]) => [k, v.trim()])) as DiscordSettings['webhooks'] });
              setDirty(false);
              notify('Discord settings saved.', 'success');
            }}
          >
            Save Discord settings
          </button>
          {dirty && <span className="warn small">Unsaved changes</span>}
          <ConfirmButton className="danger right" onConfirm={async () => { await saveDiscordSettings(structuredClone(DEFAULT_DISCORD)); setS(structuredClone(DEFAULT_DISCORD)); setDirty(false); }}>
            Forget all webhooks
          </ConfirmButton>
        </div>
      </div>

      <div className="panel">
        <h2>Appearance</h2>
        <div className="row">
          <label className="inline"><input type="radio" checked={theme === 'dark'} onChange={() => setTheme('dark')} /> Dark</label>
          <label className="inline"><input type="radio" checked={theme === 'light'} onChange={() => setTheme('light')} /> Parchment (light)</label>
        </div>
      </div>

      <div className="panel">
        <h2>Backup</h2>
        <p className="small muted">Everything (characters, maps, custom monsters, settings) lives in this browser's storage. Export a backup file to move it to another computer or keep it safe.</p>
        <div className="row">
          <button
            onClick={async () => {
              const data = await exportAll();
              // Leave webhook URLs out of backups so they aren't shared by accident.
              const kv = { ...(data.kv ?? {}) };
              delete kv.discord;
              downloadFile(`bf-companion-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...data, kv }));
            }}
          >
            Export backup
          </button>
          <button
            onClick={async () => {
              const f = await pickFile('.json,application/json');
              if (!f) return;
              try {
                const data = JSON.parse(await f.text());
                if (!data.characters && !data.maps) throw new Error('Not a backup file.');
                await importAll(data, false);
                notify('Backup imported. Reloading…', 'success');
                setTimeout(() => window.location.reload(), 800);
              } catch (e) {
                notify((e as Error).message, 'error');
              }
            }}
          >
            Import backup (merge)
          </button>
        </div>
        <p className="small muted">Webhook URLs are not included in backups.</p>
      </div>

      <div className="panel">
        <h2>About</h2>
        <p className="small">
          Rules, spells and monsters come from the <strong>Basic Fantasy Role-Playing Game</strong> Core Rules (4th Edition), the Field Guide Omnibus and
          the class and spell supplements, © Chris Gonnerman and contributors, released under the Creative Commons Attribution-ShareAlike 4.0 license
          (Rangers and Paladins under the OGL 1.0a). Get the free books at basicfantasy.org.
        </p>
      </div>
    </div>
  );
}
