// Dice expression parser/roller. Supports things like:
//   "1d20+3", "2d6", "3d6x10", "4d6kh3" (keep highest 3), "d%", "1d8+1d6-2"

export interface DieGroup {
  count: number;
  sides: number;
  rolls: number[];
  kept: number[];
  sign: 1 | -1;
}

export interface RollResult {
  expression: string;
  total: number;
  groups: DieGroup[];
  modifier: number;
  multiplier: number;
  /** Human readable breakdown like "[4, 2] + 3" */
  detail: string;
}

let rng: () => number = Math.random;
/** For tests: replace the random source. */
export function setRandom(fn: () => number) {
  rng = fn;
}

export function rollDie(sides: number): number {
  return Math.floor(rng() * sides) + 1;
}

const TERM = /([+-]?)\s*(?:(\d*)d(\d+|%)(?:k([hl])(\d+))?|(\d+))/gi;

export function isDiceExpression(expr: string): boolean {
  const e = normalize(expr);
  if (!e) return false;
  return /^[+-]?\s*(\d*d(\d+|%)(k[hl]\d+)?|\d+)(\s*[+-]\s*(\d*d(\d+|%)(k[hl]\d+)?|\d+))*(\s*[x*]\s*\d+)?$/i.test(e);
}

function normalize(expr: string) {
  return expr.trim().replace(/\s+/g, '').replace(/×/g, 'x');
}

export function roll(expression: string): RollResult {
  let expr = normalize(expression);
  let multiplier = 1;
  const mult = expr.match(/[x*](\d+)$/i);
  if (mult) {
    multiplier = parseInt(mult[1], 10);
    expr = expr.slice(0, mult.index);
  }
  if (!isDiceExpression(expr)) throw new Error(`Can't roll "${expression}"`);
  const groups: DieGroup[] = [];
  let modifier = 0;
  TERM.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TERM.exec(expr))) {
    const sign = m[1] === '-' ? -1 : 1;
    if (m[3]) {
      const count = Math.min(parseInt(m[2] || '1', 10), 200);
      const sides = m[3] === '%' ? 100 : parseInt(m[3], 10);
      const rolls = Array.from({ length: count }, () => rollDie(sides));
      let kept = rolls;
      if (m[4] && m[5]) {
        const n = parseInt(m[5], 10);
        const sorted = [...rolls].sort((a, b) => (m![4].toLowerCase() === 'h' ? b - a : a - b));
        kept = sorted.slice(0, n);
      }
      groups.push({ count, sides, rolls, kept, sign });
    } else if (m[6]) {
      modifier += sign * parseInt(m[6], 10);
    }
  }
  const diceTotal = groups.reduce((sum, g) => sum + g.sign * g.kept.reduce((a, b) => a + b, 0), 0);
  const total = (diceTotal + modifier) * multiplier;
  const parts = groups.map((g, i) => {
    const shown = g.rolls.length === g.kept.length ? g.rolls.join(', ') : g.rolls.map((r) => r).join(', ') + ` → kept ${g.kept.join(', ')}`;
    return `${i === 0 ? (g.sign < 0 ? '-' : '') : g.sign < 0 ? ' - ' : ' + '}[${shown}]`;
  });
  let detail = parts.join('');
  if (modifier) detail += `${detail ? (modifier < 0 ? ' - ' : ' + ') : modifier < 0 ? '-' : ''}${Math.abs(modifier)}`;
  if (multiplier !== 1) detail = `(${detail}) × ${multiplier}`;
  return { expression: expression.trim(), total, groups, modifier, multiplier, detail };
}

/** First d20 natural value of a roll, if any (for nat 1 / nat 20 display). */
export function natural(result: RollResult): number | undefined {
  const g = result.groups.find((x) => x.sides === 20 && x.count === 1);
  return g?.rolls[0];
}

export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** Build "1d20+3" style strings without "+0". */
export function expr(dice: string, mod: number): string {
  if (!mod) return dice;
  return `${dice}${mod > 0 ? '+' : '-'}${Math.abs(mod)}`;
}
