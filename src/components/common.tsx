import { useEffect, useState, type ReactNode } from 'react';
import type { Block } from '../data/content';
import { useRolls, type LogEntry } from '../lib/rolls';
import { natural } from '../lib/dice';
import { loadDiscordSettings, onDiscordSettings, webhookFor, type DiscordChannel } from '../lib/discord';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { width: 'min(1000px, 100%)' } : undefined} role="dialog" aria-label={title}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="ghost right" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Blocks({ blocks }: { blocks?: Block[] }) {
  if (!blocks?.length) return null;
  return (
    <div className="desc">
      {blocks.map((b, i) =>
        b.type === 'p' ? (
          <p key={i}>{b.text}</p>
        ) : (
          <table key={i}>
            <tbody>
              {b.rows.map((r, j) => (
                <tr key={j}>
                  {r.map((c, k) => (j === 0 ? <th key={k}>{c}</th> : <td key={k}>{c}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        ),
      )}
    </div>
  );
}

/** True when a webhook is configured for the channel (re-renders when settings change). */
export function useWebhook(channel: DiscordChannel): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    loadDiscordSettings().then((s) => setOk(!!webhookFor(s, channel)));
    const off = onDiscordSettings((s) => setOk(!!webhookFor(s, channel)));
    return () => {
      off();
    };
  }, [channel]);
  return ok;
}

/** A "Send to Discord" button that runs an async sender and reports the result. */
export function DiscordButton({ channel, send, label = 'Discord', small }: { channel: DiscordChannel; send: () => Promise<void>; label?: string; small?: boolean }) {
  const ok = useWebhook(channel);
  const { notify } = useRolls();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={small ? 'small' : undefined}
      disabled={busy}
      title={ok ? 'Post to Discord' : 'Set up a Discord webhook in Settings first'}
      onClick={async () => {
        if (!ok) {
          notify('No Discord webhook set for this. Add one under Settings.', 'error');
          return;
        }
        setBusy(true);
        try {
          await send();
          notify('Posted to Discord.', 'success');
        } catch (e) {
          notify((e as Error).message, 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      <DiscordIcon /> {busy ? 'Posting…' : label}
    </button>
  );
}

export function DiscordIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.5 0L8.6 3a19.6 19.6 0 0 0-4.9 1.4C.6 9 0 13.5.3 18a19.8 19.8 0 0 0 6 3l1.3-2a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 12 0l.5.4-2 1 1.3 2a19.7 19.7 0 0 0 6-3c.4-5.2-.7-9.7-3.6-13.6ZM8.5 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
    </svg>
  );
}

function EntryView({ e, compact }: { e: LogEntry; compact?: boolean }) {
  const nat = natural(e.result);
  return (
    <>
      <div className="row">
        <span className="total">{e.result.total}</span>
        <span style={{ fontWeight: 600 }}>{e.label}</span>
        {nat === 20 && <span className="tag accent">nat 20</span>}
        {nat === 1 && <span className="tag" style={{ color: 'var(--danger)' }}>nat 1</span>}
      </div>
      <div className="muted small">
        {e.who ? `${e.who} · ` : ''}
        <code>{e.result.expression}</code> → {e.result.detail}
      </div>
      {e.outcomeText && <div className={`small ${e.outcome === 'success' ? 'ok' : 'warn'}`}>{e.outcomeText}</div>}
      {!compact && e.note && <div className="small muted">{e.note}</div>}
    </>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useRolls();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
          {t.entry ? <EntryView e={t.entry} compact /> : t.text}
        </div>
      ))}
    </div>
  );
}

export function RollLog({ onClose }: { onClose: () => void }) {
  const { log, clearLog, sendEntry, roll } = useRolls();
  const hasHook = useWebhook('rolls');
  const [expr, setExpr] = useState('1d20');
  return (
    <aside className="drawer">
      <header>
        <strong>Roll log</strong>
        <button className="small ghost right" onClick={clearLog} disabled={!log.length}>Clear</button>
        <button className="small ghost" onClick={onClose} aria-label="Close roll log">✕</button>
      </header>
      <form
        className="row"
        style={{ padding: 8, borderBottom: '1px solid var(--border)' }}
        onSubmit={(ev) => {
          ev.preventDefault();
          roll(expr, expr);
        }}
      >
        <input className="grow" value={expr} onChange={(e) => setExpr(e.target.value)} aria-label="Dice expression" placeholder="e.g. 2d6+1" />
        <button className="primary" type="submit">Roll</button>
      </form>
      <div className="row" style={{ padding: '6px 8px', gap: 4 }}>
        {['1d4', '1d6', '1d8', '1d10', '1d12', '1d20', '1d100'].map((d) => (
          <button key={d} className="small" onClick={() => roll(d, d)}>{d.replace('1d', 'd')}</button>
        ))}
      </div>
      <div className="entries">
        {!log.length && <p className="muted small">Click any stat, save, weapon or skill to roll. Results show up here.</p>}
        {log.map((e) => (
          <div key={e.id} className={`entry ${e.outcome ?? ''}`}>
            <EntryView e={e} />
            <div className="row" style={{ marginTop: 4 }}>
              <span className="muted small">{new Date(e.time).toLocaleTimeString()}</span>
              <button className="small ghost right" disabled={!hasHook || e.sent} onClick={() => sendEntry(e)} title={hasHook ? 'Post this roll to Discord' : 'No dice-roll webhook set'}>
                <DiscordIcon /> {e.sent ? 'Sent' : 'Send'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

export function ConfirmButton({ onConfirm, children, className = 'danger', confirmText = 'Click again to confirm' }: { onConfirm: () => void; children: ReactNode; className?: string; confirmText?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button className={className} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? confirmText : children}
    </button>
  );
}

export function NumberInput({ value, onChange, min, max, width = 64, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; width?: number; label?: string }) {
  return (
    <input
      type="number"
      aria-label={label}
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      style={{ width }}
      onChange={(e) => {
        let n = parseInt(e.target.value, 10);
        if (Number.isNaN(n)) n = 0;
        if (min !== undefined) n = Math.max(min, n);
        if (max !== undefined) n = Math.min(max, n);
        onChange(n);
      }}
    />
  );
}
