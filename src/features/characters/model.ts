import {
  ABILITIES, ATTACK_BONUS, CLASS_BY_ID, RACE_BY_ID, SAVE_TABLES, SAVES, abilityMod, carryingCapacity, movementRate,
  type Ability, type ClassDef, type RaceDef, type RaceId, type SaveId,
} from '../../data/rules';
import { EQUIPMENT_BY_ID, type EquipmentDef, type ItemKind, type WeaponMode } from '../../data/equipment';
import { dbAll, dbDelete, dbGet, dbPut, uid } from '../../lib/db';

export interface InventoryItem {
  id: string;
  /** Equipment id from the catalog, if bought from the list. */
  ref?: string;
  name: string;
  kind: ItemKind;
  qty: number;
  weight: number;
  equipped: boolean;
  damage?: string;
  mode?: WeaponMode;
  ac?: number;
  armorType?: 'leather' | 'metal';
  /** Magic bonus (+1 sword, +1 armor, etc.) */
  bonus?: number;
  notes?: string;
}

export interface KnownSpell {
  id: string;
  name: string;
  level: number;
  /** How many times it is prepared today. */
  prepared: number;
  /** How many of the prepared castings were used. */
  used: number;
  notes?: string;
}

export interface Money {
  pp: number;
  gp: number;
  ep: number;
  sp: number;
  cp: number;
}

export interface Character {
  id: string;
  name: string;
  player: string;
  race: RaceId;
  classId: string;
  level: number;
  xp: number;
  abilities: Record<Ability, number>;
  hpMax: number;
  hp: number;
  /** Hit die rolls by level (index 0 = level 1), already including CON bonus. */
  hpRolls: number[];
  acMisc: number;
  attackMisc: number;
  inventory: InventoryItem[];
  money: Money;
  spells: KnownSpell[];
  /** Spell slots already used today, by spell level index. */
  languages: string[];
  notes: string;
  appearance: string;
  portrait?: string;
  options: { seventhLevelSpells?: boolean; zeroLevelSpells?: boolean; cantripsUsed?: number };
  conditions: string;
  created: number;
  updated: number;
}

export function newCharacter(): Character {
  const now = Date.now();
  return {
    id: uid(),
    name: '',
    player: '',
    race: 'human',
    classId: 'fighter',
    level: 1,
    xp: 0,
    abilities: { str: 10, int: 10, wis: 10, dex: 10, con: 10, cha: 10 },
    hpMax: 1,
    hp: 1,
    hpRolls: [],
    acMisc: 0,
    attackMisc: 0,
    inventory: [],
    money: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
    spells: [],
    languages: ['Common'],
    notes: '',
    appearance: '',
    options: {},
    conditions: '',
    created: now,
    updated: now,
  };
}

export function itemFromEquipment(def: EquipmentDef, qty = 1): InventoryItem {
  return {
    id: uid(),
    ref: def.id,
    name: def.name,
    kind: def.kind,
    qty,
    weight: def.weight,
    equipped: def.kind === 'weapon' || def.kind === 'armor' || def.kind === 'shield',
    damage: def.damage,
    mode: def.mode,
    ac: def.ac,
    armorType: def.armorType,
  };
}

// ------------------------------------------------------------------ derived stats
export interface Derived {
  race: RaceDef;
  cls: ClassDef;
  mods: Record<Ability, number>;
  attackBonus: number;
  meleeBonus: number;
  missileBonus: number;
  ac: number;
  acParts: string[];
  saves: Record<SaveId, number>;
  saveBonus: Partial<Record<SaveId, number>>;
  initiativeBonus: number;
  load: number;
  capacity: [number, number];
  armorType: 'none' | 'leather' | 'metal';
  movement: number;
  encumbrance: 'light' | 'heavy' | 'over';
  nextLevelXp: number | null;
  canLevelUp: boolean;
  slots: number[];
  zeroLevelPerDay: number;
  skills: { name: string; value: number }[];
  hitDie: number;
  maxLanguages: number;
  warnings: string[];
}

export const SEVENTH_LEVEL_SLOTS: Record<'cleric' | 'magic-user', number[]> = {
  // index = class level
  cleric: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3],
  'magic-user': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3],
};

export function hitDieFor(cls: ClassDef, race: RaceDef): number {
  return race.maxHitDie ? Math.min(cls.hitDie, race.maxHitDie) : cls.hitDie;
}

export function derive(c: Character): Derived {
  const race = RACE_BY_ID[c.race];
  const cls = CLASS_BY_ID[c.classId] ?? CLASS_BY_ID.fighter;
  const level = Math.max(1, Math.min(20, c.level));
  const mods = Object.fromEntries(ABILITIES.map((a) => [a.id, abilityMod(c.abilities[a.id])])) as Record<Ability, number>;
  const warnings: string[] = [];

  // Attack bonus: combination classes use the best of both.
  let attackBonus = ATTACK_BONUS[cls.attackAs][level];
  if (cls.id === 'fighter-magic-user') attackBonus = Math.max(ATTACK_BONUS.fighter[level], ATTACK_BONUS['magic-user'][level]);
  attackBonus += c.attackMisc;

  // Armor
  const armor = c.inventory.find((i) => i.kind === 'armor' && i.equipped);
  const shield = c.inventory.find((i) => i.kind === 'shield' && i.equipped);
  const acParts: string[] = [];
  let ac = 11;
  if (armor) {
    ac = (armor.ac ?? 11) + (armor.bonus ?? 0);
    acParts.push(`${armor.name} ${armor.ac}${armor.bonus ? ` +${armor.bonus}` : ''}`);
  } else acParts.push('No armor 11');
  if (shield) {
    ac += (shield.ac ?? 1) + (shield.bonus ?? 0);
    acParts.push(`Shield +${(shield.ac ?? 1) + (shield.bonus ?? 0)}`);
  }
  if (mods.dex) acParts.push(`DEX ${mods.dex > 0 ? '+' : ''}${mods.dex}`);
  ac += mods.dex;
  if (c.acMisc) {
    ac += c.acMisc;
    acParts.push(`Misc ${c.acMisc > 0 ? '+' : ''}${c.acMisc}`);
  }
  const armorType: Derived['armorType'] = armor ? (armor.armorType ?? 'metal') : 'none';
  if (armor && cls.armor === 'none') warnings.push(`${cls.name}s may not wear armor.`);
  if (armor && cls.armor === 'leather' && armorType !== 'leather') warnings.push(`${cls.name}s may only wear leather armor.`);
  if (armor && cls.armor === 'nonmetal' && armorType === 'metal') warnings.push(`${cls.name}s may not wear metal armor.`);
  if (shield && !cls.shields) warnings.push(`${cls.name}s may not use shields.`);
  for (const i of c.inventory) {
    if (i.kind !== 'weapon' || !i.equipped || !i.ref) continue;
    if (cls.weapons && !cls.weapons.includes(i.ref)) warnings.push(`${i.name} is not a ${cls.name} weapon.`);
    const def = EQUIPMENT_BY_ID[i.ref];
    if (race.id === 'halfling' && def?.size === 'L') warnings.push(`Halflings can't use Large weapons (${i.name}).`);
    if (race.id === 'dwarf' && ['two-handed-sword', 'pole-arm', 'longbow'].includes(i.ref)) warnings.push(`Dwarves can't use ${i.name}.`);
  }

  // Saves: best of the class's save tables, plus racial bonus (shown separately).
  const saves = {} as Record<SaveId, number>;
  SAVES.forEach((s, idx) => {
    saves[s.id] = Math.min(...cls.savesAs.map((t) => SAVE_TABLES[t][level][idx]));
  });

  // Encumbrance
  const load = Math.round(c.inventory.reduce((sum, i) => sum + i.weight * i.qty, 0) * 10) / 10 + coinWeight(c.money);
  const capacity = carryingCapacity(c.abilities.str, !!race.halflingCarry);
  const encumbrance = load <= capacity[0] ? 'light' : load <= capacity[1] ? 'heavy' : 'over';
  const movement = encumbrance === 'over' ? 0 : movementRate(armorType, encumbrance === 'heavy');

  const nextLevelXp = level < 20 ? cls.xp[level] : null;

  let slots = cls.slots?.[level] ?? [];
  if (c.options.seventhLevelSpells && cls.spellList) {
    const base = cls.spellList === 'cleric' || cls.spellList === 'druid' ? 'cleric' : 'magic-user';
    if (cls.id !== 'paladin') {
      const seventh = SEVENTH_LEVEL_SLOTS[base][level];
      if (seventh) slots = [...slots, ...Array(Math.max(0, 6 - slots.length)).fill(0), seventh];
    }
  }
  const divine = cls.spellList === 'cleric' || cls.spellList === 'druid';
  const zeroLevelPerDay = c.options.zeroLevelSpells && cls.spellList ? Math.max(0, level + (divine ? mods.wis : mods.int)) : 0;

  const skills = cls.skills ? cls.skills.names.map((name, i) => ({ name, value: cls.skills!.rows[level - 1][i] })) : [];

  return {
    race,
    cls,
    mods,
    attackBonus,
    meleeBonus: attackBonus + mods.str,
    missileBonus: attackBonus + mods.dex + race.missileBonus,
    ac,
    acParts,
    saves,
    saveBonus: race.saveBonus,
    initiativeBonus: mods.dex + race.initiativeBonus,
    load: Math.round(load * 10) / 10,
    capacity,
    armorType,
    movement,
    encumbrance,
    nextLevelXp,
    canLevelUp: nextLevelXp !== null && c.xp >= nextLevelXp,
    slots,
    zeroLevelPerDay,
    skills,
    hitDie: hitDieFor(cls, race),
    maxLanguages: race.languages.length + Math.max(0, mods.int),
    warnings: [...new Set(warnings)],
  };
}

export function coinWeight(m: Money): number {
  const coins = m.pp + m.gp + m.ep + m.sp + m.cp;
  return Math.round((coins / 20) * 10) / 10;
}

export function totalGp(m: Money): number {
  return m.pp * 5 + m.gp + m.ep * 0.5 + m.sp * 0.1 + m.cp * 0.01;
}

/** Subtract a gp amount from a purse, making change from smaller and larger coins. */
export function spend(m: Money, gp: number): Money | null {
  let cp = Math.round(totalGp(m) * 100) - Math.round(gp * 100);
  if (cp < 0) return null;
  // Re-express as gp/sp/cp but keep platinum and electrum where possible.
  const out: Money = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  const keepPp = Math.min(m.pp, Math.floor(cp / 500));
  out.pp = keepPp;
  cp -= keepPp * 500;
  const keepEp = Math.min(m.ep, Math.floor(cp / 50));
  out.ep = keepEp;
  cp -= keepEp * 50;
  out.gp = Math.floor(cp / 100);
  cp -= out.gp * 100;
  out.sp = Math.floor(cp / 10);
  out.cp = cp - out.sp * 10;
  return out;
}

export function adjustedXp(c: Character, earned: number): number {
  const bonus = RACE_BY_ID[c.race].xpBonus;
  return Math.floor(earned * (1 + bonus / 100));
}

// ------------------------------------------------------------------ persistence
export async function listCharacters(): Promise<Character[]> {
  const all = await dbAll<Character>('characters');
  return all.sort((a, b) => b.updated - a.updated);
}

export function getCharacter(id: string) {
  return dbGet<Character>('characters', id);
}

export function saveCharacter(c: Character) {
  const copy = { ...c, updated: Date.now() };
  return dbPut('characters', c.id, copy).then(() => copy);
}

export function deleteCharacter(id: string) {
  return dbDelete('characters', id);
}
