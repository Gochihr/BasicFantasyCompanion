import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { natural, roll as rollDice, type RollResult } from './dice';
import { COLORS, loadDiscordSettings, postToDiscord, webhookFor, type DiscordEmbed } from './discord';

export interface RollTarget {
  value: number;
  /** gte: success if total >= value (saves, turning). lte: success if total <= value (percentile skills, morale). */
  mode: 'gte' | 'lte';
  /** Natural 20 always succeeds / natural 1 always fails (d20 saves). */
  naturals?: boolean;
}

export interface RollOptions {
  who?: string;
  avatar?: string;
  target?: RollTarget;
  note?: string;
  /** Don't auto-post this roll to Discord. */
  quiet?: boolean;
}

export interface LogEntry {
  id: string;
  time: number;
  who?: string;
  avatar?: string;
  label: string;
  result: RollResult;
  outcome?: 'success' | 'failure';
  outcomeText?: string;
  note?: string;
  sent?: boolean;
}

export interface Toast {
  id: string;
  text: string;
  kind: 'info' | 'error' | 'success' | 'roll';
  entry?: LogEntry;
}

interface RollContextValue {
  roll: (expression: string, label: string, opts?: RollOptions) => LogEntry | null;
  log: LogEntry[];
  sendEntry: (e: LogEntry) => Promise<void>;
  clearLog: () => void;
  notify: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  dismiss: (id: string) => void;
}

const Ctx = createContext<RollContextValue | null>(null);

export function useRolls() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRolls outside provider');
  return v;
}

let counter = 0;
const nextId = () => `${Date.now().toString(36)}-${counter++}`;

function evaluate(result: RollResult, target?: RollTarget): Pick<LogEntry, 'outcome' | 'outcomeText'> {
  if (!target) return {};
  const nat = natural(result);
  let ok = target.mode === 'gte' ? result.total >= target.value : result.total <= target.value;
  let why = '';
  if (target.naturals && nat === 20) {
    ok = true;
    why = ' (natural 20)';
  } else if (target.naturals && nat === 1) {
    ok = false;
    why = ' (natural 1)';
  }
  const need = target.mode === 'gte' ? `needs ${target.value}+` : `needs ${target.value} or less`;
  return { outcome: ok ? 'success' : 'failure', outcomeText: `${ok ? 'Success' : 'Failure'}${why} — ${need}` };
}

export function rollEmbed(e: LogEntry): DiscordEmbed {
  const nat = natural(e.result);
  const natText = nat === 20 ? ' ✨ natural 20!' : nat === 1 ? ' 💀 natural 1' : '';
  const lines = [`🎲 **${e.result.total}**${natText}`, `\`${e.result.expression}\` → ${e.result.detail}`];
  if (e.outcomeText) lines.push(e.outcome === 'success' ? `✅ ${e.outcomeText}` : `❌ ${e.outcomeText}`);
  if (e.note) lines.push(`_${e.note}_`);
  return {
    title: e.label,
    description: lines.join('\n'),
    color: e.outcome === 'failure' ? COLORS.red : e.outcome === 'success' ? COLORS.green : COLORS.gold,
  };
}

export function RollProvider({ children }: { children: ReactNode }) {
  const [log, setLog] = useState<LogEntry[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id));
    const tm = timers.current.get(id);
    if (tm) window.clearTimeout(tm);
    timers.current.delete(id);
  }, []);

  const pushToast = useCallback(
    (t: Omit<Toast, 'id'>, ms = 4500) => {
      const id = nextId();
      setToasts((list) => [...list.slice(-4), { ...t, id }]);
      timers.current.set(id, window.setTimeout(() => dismiss(id), ms));
    },
    [dismiss],
  );

  const notify = useCallback((text: string, kind: Toast['kind'] = 'info') => pushToast({ text, kind }, kind === 'error' ? 8000 : 4500), [pushToast]);

  const markSent = (id: string) => setLog((l) => l.map((x) => (x.id === id ? { ...x, sent: true } : x)));

  const sendEntry = useCallback(
    async (e: LogEntry) => {
      try {
        await postToDiscord('rolls', { username: e.who, avatar_url: e.avatar?.startsWith('http') ? e.avatar : undefined, embeds: [rollEmbed(e)] });
        markSent(e.id);
      } catch (err) {
        notify((err as Error).message, 'error');
      }
    },
    [notify],
  );

  const roll = useCallback(
    (expression: string, label: string, opts: RollOptions = {}): LogEntry | null => {
      let result: RollResult;
      try {
        result = rollDice(expression);
      } catch (err) {
        notify((err as Error).message, 'error');
        return null;
      }
      const entry: LogEntry = {
        id: nextId(),
        time: Date.now(),
        who: opts.who,
        avatar: opts.avatar,
        label,
        result,
        note: opts.note,
        ...evaluate(result, opts.target),
      };
      setLog((l) => [entry, ...l].slice(0, 200));
      pushToast({ text: label, kind: 'roll', entry }, 5000);
      if (!opts.quiet) {
        loadDiscordSettings().then((s) => {
          if (s.autoPostRolls && webhookFor(s, 'rolls')) sendEntry(entry);
        });
      }
      return entry;
    },
    [notify, pushToast, sendEntry],
  );

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const value = useMemo(
    () => ({ roll, log, sendEntry, clearLog: () => setLog([]), notify, toasts, dismiss }),
    [roll, log, sendEntry, notify, toasts, dismiss],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
