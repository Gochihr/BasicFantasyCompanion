// Loads the generated book data (see scripts/extract_data.py) lazily, plus
// any custom monsters the user created (stored in IndexedDB).

import { dbAll, dbDelete, dbPut } from '../lib/db';
import { SAVE_TABLES, SAVES, monsterAttackBonus, type SaveId, type SpellClass } from './rules';

export type Block = { type: 'p'; text: string } | { type: 'table'; rows: string[][] };

export interface Monster {
  id: string;
  name: string;
  source: string;
  group: string;
  ac: string;
  hd: string;
  attacks: string;
  damage: string;
  movement: string;
  appearing: string;
  saveAs: string;
  morale: string;
  treasure: string;
  xp: string;
  description: Block[];
  familyText?: Block[];
  custom?: boolean;
}

export interface Spell {
  name: string;
  reversible: boolean;
  levels: Partial<Record<SpellClass, number>>;
  range: string;
  duration: string;
  description: Block[];
  source: string;
}

let monstersP: Promise<Monster[]> | null = null;
let spellsP: Promise<Spell[]> | null = null;

export function loadBookMonsters(): Promise<Monster[]> {
  monstersP ??= import('./generated/monsters.json').then((m) => m.default as unknown as Monster[]);
  return monstersP;
}

export async function loadMonsters(): Promise<Monster[]> {
  const [book, custom] = await Promise.all([loadBookMonsters(), dbAll<Monster>('monsters')]);
  return [...custom.map((m) => ({ ...m, custom: true })), ...book];
}

export function saveCustomMonster(m: Monster) {
  return dbPut('monsters', m.id, { ...m, custom: true, source: m.source || 'Custom' });
}

export function deleteCustomMonster(id: string) {
  return dbDelete('monsters', id);
}

export function loadSpells(): Promise<Spell[]> {
  spellsP ??= import('./generated/spells.json').then((m) => m.default as unknown as Spell[]);
  return spellsP;
}

// ------------------------------------------------------------------ monster helpers
export interface HitDiceInfo {
  /** Dice expression for hit points, e.g. "3d8+1" or "1d4". */
  hp: string;
  count: number;
  attackBonus: number;
  specials: number;
}

export function parseHitDice(hd: string): HitDiceInfo {
  const text = hd.trim();
  const specials = (text.split(/\s|to|or|,/)[0].match(/\*/g) ?? []).length;
  const override = text.match(/\(\s*([+-]\d+)\s*\)/);
  const ab = (fallback: number) => (override ? parseInt(override[1], 10) : fallback);
  if (/^(½|1\/2)/.test(text)) {
    const d = text.match(/(\d+d\d+)/);
    return { hp: d?.[1] ?? '1d4', count: 0, attackBonus: ab(0), specials };
  }
  const fixed = text.match(/^(\d+)\s*(?:hit points?|hp)/i);
  if (fixed) return { hp: fixed[1], count: 0, attackBonus: ab(0), specials };
  const diceHp = text.match(/^(\d+d\d+)\s*(?:hit points?|points?|hp)?/i);
  if (diceHp) return { hp: diceHp[1], count: 0, attackBonus: ab(0), specials };
  const m = text.match(/^(\d+)\s*([+-]\s*\d+)?/);
  if (!m) return { hp: '1d8', count: 1, attackBonus: ab(1), specials };
  const count = parseInt(m[1], 10);
  const bonus = m[2] ? parseInt(m[2].replace(/\s/g, ''), 10) : 0;
  const lessThanOne = count <= 1 && bonus < 0;
  const hp = `${count}d8${bonus ? (bonus > 0 ? `+${bonus}` : `${bonus}`) : ''}`;
  return { hp, count, attackBonus: ab(monsterAttackBonus(count, lessThanOne)), specials };
}

export interface DamageOption {
  expr: string;
  label: string;
}

/** "1d4 claw, 1d6 bite, 2d6 hug" → [{expr:"1d4",label:"claw"}, ...] */
export function parseDamage(damage: string): DamageOption[] {
  const out: DamageOption[] = [];
  for (const part of damage.split(/[,/;]| and /)) {
    const m = part.match(/(\d*d\d+(?:\s*[+-]\s*\d+)?)/i);
    if (!m) continue;
    const expr = m[1].replace(/\s/g, '').replace(/^d/, '1d');
    const label = part.replace(m[1], '').replace(/\s+/g, ' ').trim() || 'damage';
    out.push({ expr, label });
  }
  return out;
}

/** "2d4, Wild 6d10, Lair 6d10" → [{label:"Dungeon", expr:"2d4"}, ...] */
export function parseAppearing(text: string): DamageOption[] {
  const out: DamageOption[] = [];
  text.split(',').forEach((part, i) => {
    const m = part.match(/(\d*d\d+(?:\s*[+-]\s*\d+)?)/i);
    if (!m) return;
    const label = part.replace(m[1], '').trim() || (i === 0 ? 'Dungeon' : 'Group');
    out.push({ expr: m[1].replace(/\s/g, ''), label });
  });
  return out;
}

export function parseMorale(text: string): number | null {
  const m = text.match(/\d+/);
  return m ? Math.min(12, parseInt(m[0], 10)) : null;
}

export function monsterSaves(saveAs: string): { label: string; saves: Record<SaveId, number> } | null {
  const m = saveAs.match(/(Fighter|Cleric|Magic-User|Thief|Normal Man)\s*:?\s*(\d+)?/i);
  if (!m) return null;
  const cls = m[1].toLowerCase();
  const table = cls === 'normal man' ? 'fighter' : (cls as keyof typeof SAVE_TABLES);
  const level = cls === 'normal man' ? 0 : Math.max(1, Math.min(20, parseInt(m[2] ?? '1', 10)));
  const row = SAVE_TABLES[table][level] ?? SAVE_TABLES[table][1];
  const saves = Object.fromEntries(SAVES.map((s, i) => [s.id, row[i]])) as Record<SaveId, number>;
  return { label: cls === 'normal man' ? 'Normal Man' : `${m[1]} ${level}`, saves };
}

export function blocksToText(blocks: Block[] | undefined, maxChars = 1500): string {
  if (!blocks) return '';
  let out = '';
  for (const b of blocks) {
    const t = b.type === 'p' ? b.text : b.rows.map((r) => r.join(' | ')).join('\n');
    if (out.length + t.length > maxChars) {
      out += (out ? '\n\n' : '') + t.slice(0, Math.max(0, maxChars - out.length - 1)) + '…';
      break;
    }
    out += (out ? '\n\n' : '') + t;
  }
  return out;
}

// ------------------------------------------------------------------ stat block text parser
const FIELD_PATTERNS: [keyof Monster, RegExp][] = [
  ['ac', /^Armor Class\s*:?/i],
  ['hd', /^Hit Dice\s*:?/i],
  ['attacks', /^(No\.? of )?Attacks\s*:?/i],
  ['damage', /^Damage\s*:?/i],
  ['movement', /^Movement\s*:?/i],
  ['appearing', /^No\.? Appearing\s*:?/i],
  ['saveAs', /^Save As\s*:?/i],
  ['morale', /^Morale\s*:?/i],
  ['treasure', /^Treasure( Type)?\s*:?/i],
  ['xp', /^XP\s*:?/i],
];

/**
 * Parse one or more stat blocks pasted as text (from a PDF or the book).
 * The line before "Armor Class" is taken as the name; text after "XP" until
 * the next block is the description.
 */
export function parseStatBlocks(text: string): Monster[] {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const starts: number[] = [];
  lines.forEach((l, i) => {
    if (/^Armor Class\s*:?/i.test(l)) starts.push(i);
  });
  return starts.map((start, n) => {
    let nameLine = start - 1;
    while (nameLine >= 0 && !lines[nameLine]) nameLine--;
    const name = nameLine >= 0 ? lines[nameLine] : `Custom Monster ${n + 1}`;
    const end = n + 1 < starts.length ? starts[n + 1] - 1 : lines.length;
    const m: Monster = {
      id: `custom-${Date.now().toString(36)}-${n}`,
      name: name.replace(/\s*\|.*$/, ''),
      source: 'Custom',
      group: name,
      ac: '', hd: '', attacks: '', damage: '', movement: '', appearing: '', saveAs: '', morale: '', treasure: '', xp: '',
      description: [],
      custom: true,
    };
    let i = start;
    let lastField: keyof Monster | null = null;
    const desc: string[] = [];
    for (; i < end; i++) {
      const l = lines[i];
      if (!l) continue;
      const field = FIELD_PATTERNS.find(([, re]) => re.test(l));
      if (field) {
        const [key, re] = field;
        (m as unknown as Record<string, string>)[key] = l.replace(re, '').replace(/^\s*\|\s*/, '').trim();
        lastField = key;
        continue;
      }
      if (lastField && lastField !== 'xp' && desc.length === 0 && l.length < 60 && !/[.!?]$/.test(l)) {
        // wrapped continuation of a stat line
        const k = lastField as string;
        (m as unknown as Record<string, string>)[k] += ' ' + l;
        continue;
      }
      if (i === end - 1 && n + 1 < starts.length) break; // that's the next block's name
      desc.push(l);
    }
    // Merge wrapped description lines into paragraphs.
    const paras: string[] = [];
    for (const l of desc) {
      if (paras.length && !/[.!?:"”]$/.test(paras[paras.length - 1])) paras[paras.length - 1] += ' ' + l;
      else paras.push(l);
    }
    m.description = paras.map((p) => ({ type: 'p' as const, text: p }));
    return m;
  });
}
