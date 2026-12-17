// Basic Fantasy RPG rules data (Core Rules 4th Edition, release 142, plus the
// class supplements). Tables were checked against the .odt books in
// reference/odt. Basic Fantasy text is CC BY-SA 4.0 — see ATTRIBUTION.md.

export type Ability = 'str' | 'int' | 'wis' | 'dex' | 'con' | 'cha';
export const ABILITIES: { id: Ability; name: string; short: string }[] = [
  { id: 'str', name: 'Strength', short: 'STR' },
  { id: 'int', name: 'Intelligence', short: 'INT' },
  { id: 'wis', name: 'Wisdom', short: 'WIS' },
  { id: 'dex', name: 'Dexterity', short: 'DEX' },
  { id: 'con', name: 'Constitution', short: 'CON' },
  { id: 'cha', name: 'Charisma', short: 'CHA' },
];

export const ABILITY_USES: Record<Ability, string> = {
  str: 'Melee attack and damage rolls (damage never below 1).',
  int: 'Extra languages (bonus); a penalty means barely literate.',
  wis: 'Saves vs. charm and mind control.',
  dex: 'Missile attack rolls, Armor Class, and Initiative.',
  con: 'Added to every hit die rolled (minimum 1 per die); poison saves.',
  cha: 'Reaction rolls, number and loyalty of retainers.',
};

export function abilityMod(score: number): number {
  if (score <= 3) return -3;
  if (score <= 5) return -2;
  if (score <= 8) return -1;
  if (score <= 12) return 0;
  if (score <= 15) return 1;
  if (score <= 17) return 2;
  return 3;
}

export type SaveId = 'death' | 'wands' | 'paralysis' | 'breath' | 'spells';
export const SAVES: { id: SaveId; name: string }[] = [
  { id: 'death', name: 'Death Ray or Poison' },
  { id: 'wands', name: 'Magic Wands' },
  { id: 'paralysis', name: 'Paralysis or Petrify' },
  { id: 'breath', name: 'Dragon Breath' },
  { id: 'spells', name: 'Spells' },
];

type SaveRow = [number, number, number, number, number];
type BaseClass = 'cleric' | 'fighter' | 'magic-user' | 'thief';

// Index = character level (0 = Normal Man for fighters, otherwise unused).
function expandSaves(rows: [number, number, SaveRow][], nm?: SaveRow): SaveRow[] {
  const out: SaveRow[] = [];
  out[0] = nm ?? rows[0][2];
  for (const [from, to, vals] of rows) for (let l = from; l <= to; l++) out[l] = vals;
  return out;
}

export const SAVE_TABLES: Record<BaseClass, SaveRow[]> = {
  cleric: expandSaves([
    [1, 1, [11, 12, 14, 16, 15]],
    [2, 3, [10, 11, 13, 15, 14]],
    [4, 5, [9, 10, 13, 15, 14]],
    [6, 7, [9, 10, 12, 14, 13]],
    [8, 9, [8, 9, 12, 14, 13]],
    [10, 11, [8, 9, 11, 13, 12]],
    [12, 13, [7, 8, 11, 13, 12]],
    [14, 15, [7, 8, 10, 12, 11]],
    [16, 17, [6, 7, 10, 12, 11]],
    [18, 19, [6, 7, 9, 11, 10]],
    [20, 20, [5, 6, 9, 11, 10]],
  ]),
  fighter: expandSaves(
    [
      [1, 1, [12, 13, 14, 15, 17]],
      [2, 3, [11, 12, 14, 15, 16]],
      [4, 5, [11, 11, 13, 14, 15]],
      [6, 7, [10, 11, 12, 14, 15]],
      [8, 9, [9, 10, 12, 13, 14]],
      [10, 11, [9, 9, 11, 12, 13]],
      [12, 13, [8, 9, 10, 12, 13]],
      [14, 15, [7, 8, 10, 11, 12]],
      [16, 17, [7, 7, 9, 10, 11]],
      [18, 19, [6, 7, 8, 10, 11]],
      [20, 20, [5, 6, 8, 9, 10]],
    ],
    [13, 14, 15, 16, 18],
  ),
  'magic-user': expandSaves([
    [1, 1, [13, 14, 13, 16, 15]],
    [2, 3, [13, 14, 13, 15, 14]],
    [4, 5, [12, 13, 12, 15, 13]],
    [6, 7, [12, 12, 11, 14, 13]],
    [8, 9, [11, 11, 10, 14, 12]],
    [10, 11, [11, 10, 9, 13, 11]],
    [12, 13, [10, 10, 9, 13, 11]],
    [14, 15, [10, 9, 8, 12, 10]],
    [16, 17, [9, 8, 7, 12, 9]],
    [18, 19, [9, 7, 6, 11, 9]],
    [20, 20, [8, 6, 5, 11, 8]],
  ]),
  thief: expandSaves([
    [1, 1, [13, 14, 13, 16, 15]],
    [2, 3, [12, 14, 12, 15, 14]],
    [4, 5, [11, 13, 12, 14, 13]],
    [6, 7, [11, 13, 11, 13, 13]],
    [8, 9, [10, 12, 11, 12, 12]],
    [10, 11, [9, 12, 10, 11, 11]],
    [12, 13, [9, 10, 10, 10, 11]],
    [14, 15, [8, 10, 9, 9, 10]],
    [16, 17, [7, 9, 9, 8, 9]],
    [18, 19, [7, 9, 8, 7, 9]],
    [20, 20, [6, 8, 8, 6, 8]],
  ]),
};

// Attack Bonus table (Encounter section). Index = level 1..20.
function expandAB(rows: [number, number, number][]): number[] {
  const out: number[] = [0];
  for (const [from, to, ab] of rows) for (let l = from; l <= to; l++) out[l] = ab;
  return out;
}
export const ATTACK_BONUS: Record<'fighter' | 'cleric' | 'thief' | 'magic-user', number[]> = {
  fighter: expandAB([[1, 1, 1], [2, 3, 2], [4, 4, 3], [5, 6, 4], [7, 7, 5], [8, 10, 6], [11, 12, 7], [13, 15, 8], [16, 17, 9], [18, 20, 10]]),
  cleric: expandAB([[1, 2, 1], [3, 4, 2], [5, 6, 3], [7, 8, 4], [9, 11, 5], [12, 14, 6], [15, 17, 7], [18, 20, 8]]),
  thief: expandAB([[1, 2, 1], [3, 4, 2], [5, 6, 3], [7, 8, 4], [9, 11, 5], [12, 14, 6], [15, 17, 7], [18, 20, 8]]),
  'magic-user': expandAB([[1, 3, 1], [4, 5, 2], [6, 8, 3], [9, 12, 4], [13, 15, 5], [16, 18, 6], [19, 20, 7]]),
};

/** Monster attack bonus by hit dice (ignore +/- on HD; 1-1 or less = +0). */
export function monsterAttackBonus(hd: number, lessThanOne = false): number {
  if (lessThanOne || hd < 1) return 0;
  const table: [number, number][] = [
    [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [9, 8], [11, 9], [13, 10], [15, 11],
    [19, 12], [23, 13], [27, 14], [31, 15],
  ];
  for (const [maxHd, ab] of table) if (hd <= maxHd) return ab;
  return 16;
}

// ------------------------------------------------------------------ races
export type RaceId = 'dwarf' | 'elf' | 'halfling' | 'human';
export interface RaceDef {
  id: RaceId;
  name: string;
  min: Partial<Record<Ability, number>>;
  max: Partial<Record<Ability, number>>;
  maxHitDie?: number;
  saveBonus: Partial<Record<SaveId, number>>;
  languages: string[];
  xpBonus: number;
  initiativeBonus: number;
  missileBonus: number;
  halflingCarry?: boolean;
  weaponNote?: string;
  abilities: string[];
  summary: string;
}

export const RACES: RaceDef[] = [
  {
    id: 'dwarf',
    name: 'Dwarf',
    min: { con: 9 },
    max: { cha: 17 },
    saveBonus: { death: 4, wands: 4, paralysis: 4, breath: 3, spells: 4 },
    languages: ['Common', 'Dwarvish'],
    xpBonus: 0,
    initiativeBonus: 0,
    missileBonus: 0,
    weaponNote: 'No Large weapons over 4 feet long (two-handed swords, pole arms, longbows).',
    abilities: [
      "Darkvision 60'.",
      'Detect slanting passages, stonework traps, shifting walls and new construction on 1-2 on 1d6 (when searching).',
    ],
    summary: 'Short, stocky and stubborn. Tough saving throws.',
  },
  {
    id: 'elf',
    name: 'Elf',
    min: { int: 9 },
    max: { con: 17 },
    maxHitDie: 6,
    saveBonus: { paralysis: 1, wands: 2, spells: 2 },
    languages: ['Common', 'Elvish'],
    xpBonus: 0,
    initiativeBonus: 0,
    missileBonus: 0,
    abilities: [
      "Darkvision 60'.",
      'Find secret doors on 1-2 on 1d6 when searching (1 on 1d6 with a cursory look).',
      'Immune to ghoul paralysis.',
      'Chance of being surprised reduced by 1 in 1d6.',
      'Never rolls larger than d6 for hit points.',
    ],
    summary: 'Slender and graceful. May combine Fighter/Magic-User or Magic-User/Thief.',
  },
  {
    id: 'halfling',
    name: 'Halfling',
    min: { dex: 9 },
    max: { str: 17 },
    maxHitDie: 6,
    saveBonus: { death: 4, wands: 4, paralysis: 4, breath: 3, spells: 4 },
    languages: ['Common', 'Halfling'],
    xpBonus: 0,
    initiativeBonus: 1,
    missileBonus: 1,
    halflingCarry: true,
    weaponNote: 'No Large weapons; Medium weapons must be used two-handed.',
    abilities: [
      '+1 attack bonus with all ranged weapons.',
      '+2 AC when attacked in melee by creatures larger than man-sized.',
      '+1 to Initiative rolls.',
      'Hide: only 10% chance of detection in forest/preferred terrain, 30% elsewhere (must stay still).',
      'Never rolls larger than d6 for hit points.',
    ],
    summary: 'Small, nimble and quick-witted. Great saves and accurate with missiles.',
  },
  {
    id: 'human',
    name: 'Human',
    min: {},
    max: {},
    saveBonus: {},
    languages: ['Common'],
    xpBonus: 10,
    initiativeBonus: 0,
    missileBonus: 0,
    abilities: ['+10% to all experience points earned.'],
    summary: 'Adaptable; may be any single class. Learns quickly (+10% XP).',
  },
];

export const RACE_BY_ID = Object.fromEntries(RACES.map((r) => [r.id, r])) as Record<RaceId, RaceDef>;

// ------------------------------------------------------------------ classes
export type SpellClass = 'cleric' | 'magic-user' | 'druid' | 'illusionist' | 'necromancer' | 'spellcrafter';

export interface SkillTable {
  names: string[];
  /** rows[level-1] = percentages in the same order as names */
  rows: number[][];
}

export interface ClassDef {
  id: string;
  name: string;
  source: string;
  requirements: Partial<Record<Ability, number>>;
  races: RaceId[];
  hitDie: number;
  hpAfter9: number;
  xp: number[];
  attackAs: 'fighter' | 'cleric' | 'thief' | 'magic-user';
  savesAs: BaseClass[];
  spellList?: SpellClass;
  /** slots[level] = spells per day by spell level (index 0 = 1st level spells) */
  slots?: number[][];
  armor: 'any' | 'leather' | 'none' | 'nonmetal';
  shields: boolean;
  /** Equipment ids allowed; undefined = any weapon. */
  weapons?: string[];
  weaponText: string;
  armorText: string;
  turnUndead?: 'cleric' | 'half';
  skills?: SkillTable;
  startsWithReadMagic?: boolean;
  specials: string[];
  summary: string;
}

const xpDoubling = (base: number[], tail: number): number[] => {
  const out = [...base];
  while (out.length < 20) out.push(out[out.length - 1] + tail);
  return out;
};

const CLERIC_XP = xpDoubling([0, 1500, 3000, 6000, 12000, 24000, 48000, 90000, 180000], 90000);
const FIGHTER_XP = xpDoubling([0, 2000, 4000, 8000, 16000, 32000, 64000, 120000, 240000], 120000);
const MU_XP = xpDoubling([0, 2500, 5000, 10000, 20000, 40000, 80000, 150000, 300000], 150000);
const THIEF_XP = xpDoubling([0, 1250, 2500, 5000, 10000, 20000, 40000, 75000, 150000], 75000);
const sumXp = (a: number[], b: number[]) => a.map((x, i) => x + b[i]);

const CLERIC_SLOTS: number[][] = [
  [], [], [1], [2], [2, 1], [2, 2], [2, 2, 1], [3, 2, 2], [3, 2, 2, 1], [3, 3, 2, 2], [3, 3, 2, 2, 1],
  [4, 3, 3, 2, 2], [4, 4, 3, 2, 2, 1], [4, 4, 3, 3, 2, 2], [4, 4, 4, 3, 2, 2], [4, 4, 4, 3, 3, 2],
  [5, 4, 4, 3, 3, 2], [5, 5, 4, 3, 3, 2], [5, 5, 4, 4, 3, 3], [6, 5, 4, 4, 3, 3], [6, 5, 5, 4, 3, 3],
];
const MU_SLOTS: number[][] = [
  [], [1], [2], [2, 1], [2, 2], [2, 2, 1], [3, 2, 2], [3, 2, 2, 1], [3, 3, 2, 2], [3, 3, 2, 2, 1],
  [4, 3, 3, 2, 2], [4, 4, 3, 2, 2, 1], [4, 4, 3, 3, 2, 2], [4, 4, 4, 3, 2, 2], [4, 4, 4, 3, 3, 2],
  [5, 4, 4, 3, 3, 2], [5, 5, 4, 3, 3, 2], [5, 5, 4, 4, 3, 3], [6, 5, 4, 4, 3, 3], [6, 5, 5, 4, 3, 3],
  [6, 5, 5, 4, 4, 3],
];
const PALADIN_SLOTS: number[][] = [
  [], [], [], [], [], [], [], [], [], [], [1], [2], [2, 1], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4], [5, 5], [6, 5],
];

const THIEF_SKILLS: SkillTable = {
  names: ['Open Locks', 'Remove Traps', 'Pick Pockets', 'Move Silently', 'Climb Walls', 'Hide', 'Listen'],
  rows: [
    [25, 20, 30, 25, 80, 10, 30], [30, 25, 35, 30, 81, 15, 34], [35, 30, 40, 35, 82, 20, 38],
    [40, 35, 45, 40, 83, 25, 42], [45, 40, 50, 45, 84, 30, 46], [50, 45, 55, 50, 85, 35, 50],
    [55, 50, 60, 55, 86, 40, 54], [60, 55, 65, 60, 87, 45, 58], [65, 60, 70, 65, 88, 50, 62],
    [68, 63, 74, 68, 89, 53, 65], [71, 66, 78, 71, 90, 56, 68], [74, 69, 82, 74, 91, 59, 71],
    [77, 72, 86, 77, 92, 62, 74], [80, 75, 90, 80, 93, 65, 77], [83, 78, 94, 83, 94, 68, 80],
    [84, 79, 95, 85, 95, 69, 83], [85, 80, 96, 87, 96, 70, 86], [86, 81, 97, 89, 97, 71, 89],
    [87, 82, 98, 91, 98, 72, 92], [88, 83, 99, 93, 99, 73, 95],
  ],
};

const ASSASSIN_SKILLS: SkillTable = {
  names: ['Open Locks', 'Pick Pockets', 'Move Silently', 'Climb Walls', 'Hide', 'Listen', 'Poison'],
  rows: [
    [15, 20, 20, 70, 5, 25, 25], [19, 25, 25, 72, 10, 29, 30], [23, 30, 30, 74, 15, 33, 35],
    [27, 35, 35, 76, 20, 37, 40], [31, 40, 40, 78, 25, 41, 45], [35, 45, 45, 80, 30, 45, 50],
    [39, 50, 50, 82, 35, 49, 55], [43, 55, 55, 84, 40, 53, 60], [47, 60, 60, 86, 45, 57, 65],
    [50, 63, 63, 87, 48, 60, 69], [53, 66, 66, 88, 51, 63, 73], [56, 69, 69, 89, 54, 66, 77],
    [59, 72, 72, 90, 57, 69, 81], [62, 75, 75, 91, 60, 72, 85], [65, 78, 78, 92, 63, 75, 89],
    [66, 79, 80, 93, 64, 77, 91], [67, 80, 82, 94, 65, 79, 93], [68, 81, 84, 95, 66, 81, 95],
    [69, 82, 86, 96, 67, 83, 97], [70, 83, 88, 97, 68, 85, 99],
  ],
};

const SCOUT_SKILLS: SkillTable = {
  names: ['Open Locks', 'Detect Traps', 'Move Silently', 'Climb Walls', 'Hide', 'Listen', 'Tracking'],
  rows: [
    [10, 10, 25, 50, 10, 30, 40], [15, 15, 30, 52, 15, 34, 44], [20, 20, 35, 54, 20, 38, 48],
    [25, 25, 40, 56, 25, 42, 52], [30, 30, 45, 58, 30, 46, 56], [35, 35, 50, 60, 35, 50, 60],
    [40, 40, 55, 62, 40, 54, 64], [45, 45, 60, 64, 45, 58, 68], [50, 50, 65, 66, 50, 62, 72],
    [53, 53, 68, 68, 53, 65, 75], [56, 56, 71, 70, 56, 68, 78], [59, 59, 74, 72, 59, 71, 81],
    [62, 62, 77, 74, 62, 74, 84], [65, 65, 80, 76, 65, 77, 87], [68, 68, 83, 78, 68, 80, 90],
    [69, 69, 85, 79, 69, 83, 91], [70, 70, 87, 80, 70, 86, 92], [71, 71, 89, 81, 71, 89, 93],
    [72, 72, 91, 82, 72, 92, 94], [73, 73, 93, 83, 73, 95, 95],
  ],
};

const RANGER_SKILLS: SkillTable = {
  names: ['Move Silently', 'Hide', 'Tracking'],
  rows: [
    [25, 10, 40], [30, 15, 44], [35, 20, 48], [40, 25, 52], [45, 30, 56], [50, 35, 60], [55, 40, 64],
    [60, 45, 68], [65, 50, 72], [68, 53, 75], [71, 56, 78], [74, 59, 81], [77, 62, 84], [80, 65, 87],
    [83, 68, 90], [85, 69, 91], [87, 70, 92], [89, 71, 93], [91, 72, 94], [93, 73, 95],
  ],
};

const BLUNT = ['warhammer', 'mace', 'maul', 'club', 'quarterstaff', 'sling'];
const MU_WEAPONS = ['dagger', 'silver-dagger', 'club'];

export const CLASSES: ClassDef[] = [
  {
    id: 'cleric',
    name: 'Cleric',
    source: 'Core Rules',
    requirements: { wis: 9 },
    races: ['dwarf', 'elf', 'halfling', 'human'],
    hitDie: 6,
    hpAfter9: 1,
    xp: CLERIC_XP,
    attackAs: 'cleric',
    savesAs: ['cleric'],
    spellList: 'cleric',
    slots: CLERIC_SLOTS,
    armor: 'any',
    shields: true,
    weapons: BLUNT,
    weaponText: 'Blunt weapons only: warhammer, mace, maul, club, quarterstaff, sling.',
    armorText: 'Any armor and shields.',
    turnUndead: 'cleric',
    specials: ['Turn Undead (1d20 vs. the Clerics vs. Undead table).', 'Casts divine spells starting at 2nd level.'],
    summary: 'Devoted servant of a deity who turns undead and casts divine spells.',
  },
  {
    id: 'fighter',
    name: 'Fighter',
    source: 'Core Rules',
    requirements: { str: 9 },
    races: ['dwarf', 'elf', 'halfling', 'human'],
    hitDie: 8,
    hpAfter9: 2,
    xp: FIGHTER_XP,
    attackAs: 'fighter',
    savesAs: ['fighter'],
    armor: 'any',
    shields: true,
    weaponText: 'Any weapon.',
    armorText: 'Any armor and shields.',
    specials: ['Best attack bonus and hit points of all classes.'],
    summary: 'The best at fighting and the hardiest of all classes.',
  },
  {
    id: 'magic-user',
    name: 'Magic-User',
    source: 'Core Rules',
    requirements: { int: 9 },
    races: ['elf', 'human'],
    hitDie: 4,
    hpAfter9: 1,
    xp: MU_XP,
    attackAs: 'magic-user',
    savesAs: ['magic-user'],
    spellList: 'magic-user',
    slots: MU_SLOTS,
    armor: 'none',
    shields: false,
    weapons: MU_WEAPONS,
    weaponText: 'Dagger and walking staff (cudgel) only.',
    armorText: 'No armor or shields.',
    startsWithReadMagic: true,
    specials: ['Casts arcane spells from a spellbook.', 'Starts knowing read magic and one other 1st level spell.'],
    summary: 'Scholar of the arcane; fragile but wields powerful spells.',
  },
  {
    id: 'thief',
    name: 'Thief',
    source: 'Core Rules',
    requirements: { dex: 9 },
    races: ['dwarf', 'elf', 'halfling', 'human'],
    hitDie: 4,
    hpAfter9: 2,
    xp: THIEF_XP,
    attackAs: 'thief',
    savesAs: ['thief'],
    armor: 'leather',
    shields: false,
    weaponText: 'Any weapon.',
    armorText: 'Leather armor only; no shields.',
    skills: THIEF_SKILLS,
    specials: [
      'Thief abilities (percentile).',
      'Sneak Attack: from behind and unnoticed, +4 to hit and double damage (melee only).',
    ],
    summary: 'Stealthy expert at locks, traps and sneak attacks.',
  },
  {
    id: 'fighter-magic-user',
    name: 'Fighter/Magic-User',
    source: 'Core Rules',
    requirements: { str: 9, int: 9 },
    races: ['elf'],
    hitDie: 6,
    hpAfter9: 2,
    xp: sumXp(FIGHTER_XP, MU_XP),
    attackAs: 'fighter',
    savesAs: ['fighter', 'magic-user'],
    spellList: 'magic-user',
    slots: MU_SLOTS,
    armor: 'any',
    shields: true,
    weaponText: 'Any weapon.',
    armorText: 'Any armor and shields; may cast spells in armor.',
    startsWithReadMagic: true,
    specials: ['Uses the better attack bonus and saving throws of both classes.', 'May cast spells while wearing armor.'],
    summary: 'Elf only. Fights and casts spells, even in armor; levels slowly.',
  },
  {
    id: 'magic-user-thief',
    name: 'Magic-User/Thief',
    source: 'Core Rules',
    requirements: { int: 9, dex: 9 },
    races: ['elf'],
    hitDie: 4,
    hpAfter9: 2,
    xp: sumXp(MU_XP, THIEF_XP),
    attackAs: 'thief',
    savesAs: ['magic-user', 'thief'],
    spellList: 'magic-user',
    slots: MU_SLOTS,
    armor: 'leather',
    shields: false,
    weaponText: 'Any weapon.',
    armorText: 'Leather armor only; may cast spells in leather.',
    skills: THIEF_SKILLS,
    startsWithReadMagic: true,
    specials: [
      'Uses the better attack bonus and saving throws of both classes.',
      'Thief abilities and Sneak Attack.',
      'May cast spells while wearing leather armor.',
    ],
    summary: 'Elf only. Spellcasting thief; levels slowly.',
  },
  // ---------------- supplements
  {
    id: 'barbarian',
    name: 'Barbarian',
    source: 'Barbarian Supplement',
    requirements: { str: 9, dex: 9, con: 9 },
    races: ['dwarf', 'human'],
    hitDie: 10,
    hpAfter9: 2,
    xp: xpDoubling([0, 2500, 5000, 10000, 20000, 40000, 80000, 150000, 300000], 150000),
    attackAs: 'fighter',
    savesAs: ['fighter'],
    armor: 'any',
    shields: true,
    weaponText: 'Any weapon.',
    armorText: 'Any armor and shields (some abilities need leather or no armor).',
    specials: [
      'In leather or no armor: Alertness, Animal Reflexes (surprised only on 1), Hunter (surprise on 1-3 outdoors), Runner (+5\' movement).',
      'Rage 1/day (2/day at 6th, 3/day at 12th): +2 attack and damage, +2 saves vs. mind effects, -2 AC for 10 rounds; then fatigued for an hour.',
    ],
    summary: 'Fighter subclass from savage lands; d10 hit dice and battle rage.',
  },
  {
    id: 'assassin',
    name: 'Assassin',
    source: 'Assassins Supplement',
    requirements: { dex: 9, int: 9 },
    races: ['human'],
    hitDie: 4,
    hpAfter9: 2,
    xp: xpDoubling([0, 1375, 2750, 5500, 11000, 22000, 44000, 82500, 165000], 82500),
    attackAs: 'thief',
    savesAs: ['thief'],
    armor: 'leather',
    shields: false,
    weaponText: 'Any weapon.',
    armorText: 'Leather armor only; no shields.',
    skills: ASSASSIN_SKILLS,
    specials: [
      'Assassinate: from behind with a one-handed piercing weapon, +4 to hit; victim saves vs. Death Ray or dies.',
      'Waylay: with a subduing weapon, +4 to hit; victim saves vs. Death Ray or is knocked out.',
      'Poison crafting.',
    ],
    summary: 'Human only. Killer from the shadows.',
  },
  {
    id: 'scout',
    name: 'Scout',
    source: 'Scouts Supplement',
    requirements: { wis: 9, dex: 9 },
    races: ['human', 'elf', 'halfling'],
    hitDie: 6,
    hpAfter9: 2,
    xp: CLERIC_XP,
    attackAs: 'thief',
    savesAs: ['thief'],
    armor: 'leather',
    shields: false,
    weaponText: 'Any weapon.',
    armorText: 'No metal armor; no shields.',
    skills: SCOUT_SKILLS,
    specials: [
      '+1 to hit with bows (not crossbows); double damage vs. unaware targets with bows at 5th; no long range penalty at 9th.',
      'Surprises on 1-3 when alone or 30\'+ from the party.',
      'Moves through wilderness as if one terrain category faster.',
    ],
    summary: 'Thief subclass specializing in wilderness stealth and archery.',
  },
  {
    id: 'ranger',
    name: 'Ranger',
    source: 'Rangers and Paladins',
    requirements: { str: 9, wis: 11, dex: 11 },
    races: ['human', 'elf', 'halfling'],
    hitDie: 8,
    hpAfter9: 2,
    xp: xpDoubling([0, 2200, 4400, 8800, 17600, 35200, 70400, 132000, 264000], 132000),
    attackAs: 'fighter',
    savesAs: ['fighter'],
    armor: 'any',
    shields: true,
    weaponText: 'Any weapon.',
    armorText: 'Any armor (stealth only in leather or lighter).',
    skills: RANGER_SKILLS,
    specials: [
      'Chosen enemy: +3 damage against it.',
      '+2 to hit with bows (not crossbows); 3/2 rate of fire at 5th, 2/1 at 9th.',
      'Move Silently / Hide / Track in the wilderness (-20% in towns).',
    ],
    summary: 'Fighter subclass guarding the borderlands; tracker and bowman.',
  },
  {
    id: 'paladin',
    name: 'Paladin',
    source: 'Rangers and Paladins',
    requirements: { str: 9, wis: 11, cha: 11 },
    races: ['dwarf', 'elf', 'halfling', 'human'],
    hitDie: 8,
    hpAfter9: 2,
    xp: xpDoubling([0, 2500, 5000, 10000, 20000, 40000, 80000, 150000, 300000], 150000),
    attackAs: 'fighter',
    savesAs: ['fighter'],
    spellList: 'cleric',
    slots: PALADIN_SLOTS,
    armor: 'any',
    shields: true,
    weaponText: 'Any weapon.',
    armorText: 'Any armor and shields.',
    turnUndead: 'half',
    specials: [
      "Aura of protection from evil (10' radius); detect evil at will.",
      'Lay on Hands: heal 2 + CHA bonus, once per day (+1 use at each odd level).',
      'Make a weapon count as magic for a turn, once per day per level.',
      'Turns undead as a Cleric of half level (from 2nd); cleric spells from 10th.',
    ],
    summary: 'Holy warrior bound by a code of honor.',
  },
  {
    id: 'druid',
    name: 'Druid',
    source: 'Druid Supplement',
    requirements: { wis: 9, cha: 9 },
    races: ['human'],
    hitDie: 6,
    hpAfter9: 1,
    xp: CLERIC_XP,
    attackAs: 'cleric',
    savesAs: ['cleric'],
    spellList: 'druid',
    slots: CLERIC_SLOTS,
    armor: 'nonmetal',
    shields: true,
    weapons: ['club', 'dagger', 'spear', 'longsword', 'sling', 'quarterstaff', 'shortbow', 'sickle', 'dart'],
    weaponText: 'Club, sickle, dart, spear, dagger, scimitar, sling, staff, shortbow.',
    armorText: 'No metal armor or metal shields.',
    specials: [
      'Knows Druidic.',
      'From 2nd: druid spells and Control Animals (like Turn Undead, but for animals).',
      'From 3rd: identify plants, animals and clean water; pass through overgrowth without trace.',
    ],
    summary: 'Human only. Nature priest (Cleric subclass).',
  },
  {
    id: 'illusionist',
    name: 'Illusionist',
    source: 'Illusionist Supplement',
    requirements: { int: 13 },
    races: ['elf', 'human'],
    hitDie: 4,
    hpAfter9: 1,
    xp: MU_XP,
    attackAs: 'magic-user',
    savesAs: ['magic-user'],
    spellList: 'illusionist',
    slots: MU_SLOTS,
    armor: 'none',
    shields: false,
    weapons: MU_WEAPONS,
    weaponText: 'As Magic-User: dagger and walking staff.',
    armorText: 'No armor or shields.',
    startsWithReadMagic: true,
    specials: ['+2 on saves vs. illusions and phantasms.', 'Casts illusionist spells from a spellbook.'],
    summary: 'Magic-User specialist in illusion and shadow.',
  },
  {
    id: 'necromancer',
    name: 'Necromancer',
    source: 'Necromancer Supplement',
    requirements: { int: 11, wis: 9 },
    races: ['elf', 'human'],
    hitDie: 4,
    hpAfter9: 1,
    xp: MU_XP,
    attackAs: 'magic-user',
    savesAs: ['magic-user'],
    spellList: 'necromancer',
    slots: MU_SLOTS,
    armor: 'none',
    shields: false,
    weapons: [...MU_WEAPONS, 'sickle', 'spade', 'longsword', 'scythe'],
    weaponText: 'Dagger, staff, sickle, spade, scimitar, scythe.',
    armorText: 'No armor or shields.',
    startsWithReadMagic: true,
    specials: ['Casts necromancer spells from a spellbook.'],
    summary: 'Magic-User who studies death and undeath.',
  },
  {
    id: 'spellcrafter',
    name: 'Spellcrafter',
    source: 'Spellcrafter Supplement',
    requirements: { int: 12 },
    races: ['elf', 'human'],
    hitDie: 4,
    hpAfter9: 1,
    xp: MU_XP,
    attackAs: 'magic-user',
    savesAs: ['magic-user'],
    spellList: 'spellcrafter',
    slots: MU_SLOTS,
    armor: 'none',
    shields: false,
    weapons: MU_WEAPONS,
    weaponText: 'As Magic-User: dagger and walking staff.',
    armorText: 'No armor or shields.',
    startsWithReadMagic: true,
    specials: [
      '+1 on saves vs. magic item effects; -1 to saves against items they operate.',
      'Scrolls from 1st, potions at 3rd, other items at 7th; faster (6th) and cheaper (9th) crafting.',
    ],
    summary: 'Magic-User master of magic items and constructs.',
  },
];

export const CLASS_BY_ID = Object.fromEntries(CLASSES.map((c) => [c.id, c])) as Record<string, ClassDef>;

export function isCoreClass(c: ClassDef) {
  return c.source === 'Core Rules';
}

// ------------------------------------------------------------------ turning
export const UNDEAD_COLUMNS = ['Skeleton', 'Zombie', 'Ghoul', 'Wight', 'Wraith', 'Mummy', 'Spectre', 'Vampire', 'Ghost'];
export const UNDEAD_HD = ['1 HD', '2 HD', '3 HD', '4 HD', '5 HD', '6 HD', '7 HD', '8 HD', '9+ HD'];
const N = 'No';
export const TURN_TABLE: (number | 'T' | 'D' | 'No')[][] = [
  [],
  [13, 17, 19, N, N, N, N, N, N],
  [11, 15, 18, 20, N, N, N, N, N],
  [9, 13, 17, 19, N, N, N, N, N],
  [7, 11, 15, 18, 20, N, N, N, N],
  [5, 9, 13, 17, 19, N, N, N, N],
  [3, 7, 11, 15, 18, 20, N, N, N],
  [2, 5, 9, 13, 17, 19, N, N, N],
  ['T', 3, 7, 11, 15, 18, 20, N, N],
  ['T', 2, 5, 9, 13, 17, 19, N, N],
  ['T', 'T', 3, 7, 11, 15, 18, 20, N],
  ['D', 'T', 2, 5, 9, 13, 17, 19, N],
  ['D', 'T', 'T', 3, 7, 11, 15, 18, 20],
  ['D', 'D', 'T', 2, 5, 9, 13, 17, 19],
  ['D', 'D', 'T', 'T', 3, 7, 11, 15, 18],
  ['D', 'D', 'D', 'T', 2, 5, 9, 13, 17],
  ['D', 'D', 'D', 'T', 'T', 3, 7, 11, 15],
  ['D', 'D', 'D', 'D', 'T', 2, 5, 9, 13],
  ['D', 'D', 'D', 'D', 'T', 'T', 3, 7, 11],
  ['D', 'D', 'D', 'D', 'D', 'T', 2, 5, 9],
  ['D', 'D', 'D', 'D', 'D', 'T', 'T', 3, 7],
];

// ------------------------------------------------------------------ encumbrance
/** [light, heavy] load in pounds by STR bonus, for normal and halfling characters. */
export function carryingCapacity(str: number, halfling: boolean): [number, number] {
  const mod = abilityMod(str);
  const normal: Record<number, [number, number]> = { [-3]: [25, 60], [-2]: [35, 90], [-1]: [50, 120], 0: [60, 150], 1: [65, 165], 2: [70, 180], 3: [80, 195] };
  const small: Record<number, [number, number]> = { [-3]: [20, 40], [-2]: [30, 60], [-1]: [40, 80], 0: [50, 100], 1: [55, 110], 2: [60, 120], 3: [65, 130] };
  return (halfling ? small : normal)[mod];
}

export function movementRate(armor: 'none' | 'leather' | 'metal', heavy: boolean): number {
  const table = { none: [40, 30], leather: [30, 20], metal: [20, 10] };
  return table[armor][heavy ? 1 : 0];
}

export const LANGUAGE_SUGGESTIONS = [
  'Common', 'Dwarvish', 'Elvish', 'Halfling', 'Gnomish', 'Goblin', 'Hobgoblin', 'Kobold', 'Orcish',
  'Gnoll', 'Bugbear', 'Ogre', 'Giant', 'Lizard Man', 'Dragon', 'Druidic',
];
