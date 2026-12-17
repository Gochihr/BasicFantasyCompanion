// Core Rules equipment lists (prices in gp, weights in pounds).
// "*" items in the book weigh 1/10 lb each; "**" items weigh nothing.

export type ItemKind = 'weapon' | 'armor' | 'shield' | 'gear' | 'ammo';
export type WeaponMode = 'melee' | 'missile' | 'thrown';

export interface EquipmentDef {
  id: string;
  name: string;
  kind: ItemKind;
  cost: number;
  weight: number;
  category: string;
  damage?: string;
  /** Damage when wielded two-handed (spear). */
  damage2h?: string;
  size?: 'S' | 'M' | 'L';
  mode?: WeaponMode;
  /** Ranges in feet: short (+1), medium, long (-2) */
  range?: [number, number, number];
  ammo?: string;
  ac?: number;
  armorType?: 'leather' | 'metal';
  qty?: number;
  source?: string;
}

const w = (
  id: string, name: string, cost: number, size: 'S' | 'M' | 'L', weight: number, damage: string, category: string,
  extra: Partial<EquipmentDef> = {},
): EquipmentDef => ({ id, name, kind: 'weapon', cost, size, weight, damage, category, mode: 'melee', ...extra });

export const EQUIPMENT: EquipmentDef[] = [
  // Weapons
  w('hand-axe', 'Hand Axe', 4, 'S', 5, '1d6', 'Axes', { mode: 'thrown', range: [10, 20, 30] }),
  w('battle-axe', 'Battle Axe', 7, 'M', 7, '1d8', 'Axes'),
  w('great-axe', 'Great Axe', 14, 'L', 15, '1d10', 'Axes'),
  w('shortbow', 'Shortbow', 25, 'M', 2, '1d6', 'Bows', { mode: 'missile', range: [50, 100, 150], ammo: 'Shortbow Arrow' }),
  w('longbow', 'Longbow', 60, 'L', 3, '1d8', 'Bows', { mode: 'missile', range: [70, 140, 210], ammo: 'Longbow Arrow' }),
  w('light-crossbow', 'Light Crossbow', 30, 'M', 7, '1d6', 'Bows', { mode: 'missile', range: [60, 120, 180], ammo: 'Light Quarrel' }),
  w('heavy-crossbow', 'Heavy Crossbow', 50, 'L', 14, '1d8', 'Bows', { mode: 'missile', range: [80, 160, 240], ammo: 'Heavy Quarrel' }),
  w('dagger', 'Dagger', 2, 'S', 1, '1d4', 'Daggers', { mode: 'thrown', range: [10, 20, 30] }),
  w('silver-dagger', 'Silver Dagger', 25, 'S', 1, '1d4', 'Daggers', { mode: 'thrown', range: [10, 20, 30] }),
  w('shortsword', 'Shortsword', 6, 'S', 3, '1d6', 'Swords'),
  w('longsword', 'Longsword/Scimitar', 10, 'M', 4, '1d8', 'Swords'),
  w('two-handed-sword', 'Two-Handed Sword', 18, 'L', 10, '1d10', 'Swords'),
  w('warhammer', 'Warhammer', 4, 'S', 6, '1d6', 'Hammers and Maces', { mode: 'thrown', range: [10, 20, 30] }),
  w('mace', 'Mace', 6, 'M', 10, '1d8', 'Hammers and Maces'),
  w('maul', 'Maul', 10, 'L', 16, '1d10', 'Hammers and Maces'),
  w('club', 'Club/Cudgel/Walking Staff', 0.2, 'M', 1, '1d4', 'Other Weapons'),
  w('quarterstaff', 'Quarterstaff', 2, 'L', 4, '1d6', 'Other Weapons'),
  w('pole-arm', 'Pole Arm', 9, 'L', 15, '1d10', 'Other Weapons'),
  w('sling', 'Sling', 1, 'S', 0.1, '1d4', 'Other Weapons', { mode: 'missile', range: [30, 60, 90], ammo: 'Sling Bullet' }),
  w('spear', 'Spear', 5, 'M', 5, '1d6', 'Other Weapons', { mode: 'thrown', range: [10, 20, 30], damage2h: '1d8' }),
  // Supplement weapons (Necromancer / Druid supplements)
  w('sickle', 'Sickle', 2, 'S', 2, '1d6', 'Supplement Weapons', { source: 'Necromancer Supplement' }),
  w('spade', 'Spade', 2, 'M', 4, '1d6', 'Supplement Weapons', { source: 'Necromancer Supplement' }),
  w('scythe', 'Scythe', 7, 'L', 10, '1d8', 'Supplement Weapons', { source: 'Necromancer Supplement' }),
  // Ammunition
  { id: 'shortbow-arrow', name: 'Shortbow Arrow', kind: 'ammo', cost: 0.1, weight: 0.1, damage: '1d6', category: 'Ammunition' },
  { id: 'silver-shortbow-arrow', name: 'Silver Shortbow Arrow', kind: 'ammo', cost: 2, weight: 0.1, damage: '1d6', category: 'Ammunition' },
  { id: 'longbow-arrow', name: 'Longbow Arrow', kind: 'ammo', cost: 0.2, weight: 0.1, damage: '1d8', category: 'Ammunition' },
  { id: 'silver-longbow-arrow', name: 'Silver Longbow Arrow', kind: 'ammo', cost: 4, weight: 0.1, damage: '1d8', category: 'Ammunition' },
  { id: 'light-quarrel', name: 'Light Quarrel', kind: 'ammo', cost: 0.2, weight: 0.1, damage: '1d6', category: 'Ammunition' },
  { id: 'silver-light-quarrel', name: 'Silver Light Quarrel', kind: 'ammo', cost: 5, weight: 0.1, damage: '1d6', category: 'Ammunition' },
  { id: 'heavy-quarrel', name: 'Heavy Quarrel', kind: 'ammo', cost: 0.4, weight: 0.1, damage: '1d8', category: 'Ammunition' },
  { id: 'silver-heavy-quarrel', name: 'Silver Heavy Quarrel', kind: 'ammo', cost: 10, weight: 0.1, damage: '1d8', category: 'Ammunition' },
  { id: 'sling-bullet', name: 'Sling Bullet', kind: 'ammo', cost: 0.1, weight: 0.1, damage: '1d4', category: 'Ammunition' },
  // Armor
  { id: 'leather-armor', name: 'Leather Armor', kind: 'armor', cost: 20, weight: 15, ac: 13, armorType: 'leather', category: 'Armor' },
  { id: 'chain-mail', name: 'Chain Mail', kind: 'armor', cost: 60, weight: 40, ac: 15, armorType: 'metal', category: 'Armor' },
  { id: 'plate-mail', name: 'Plate Mail', kind: 'armor', cost: 300, weight: 50, ac: 17, armorType: 'metal', category: 'Armor' },
  { id: 'shield', name: 'Shield', kind: 'shield', cost: 7, weight: 5, ac: 1, category: 'Armor' },
  // Gear
  ...(
    [
      ['backpack', 'Backpack', 4, 0.1],
      ['belt-pouch', 'Belt Pouch', 1, 0.1],
      ['bit-and-bridle', 'Bit and bridle', 1.5, 3],
      ['candles', 'Candles, 12', 1, 0.1],
      ['chalk', 'Chalk, small bag of pieces', 2, 0.1],
      ['cloak', 'Cloak', 2, 1],
      ['clothing', 'Clothing, common outfit', 4, 1],
      ['glass-bottle', 'Glass bottle or vial', 1, 0.1],
      ['grappling-hook', 'Grappling Hook', 2, 4],
      ['holy-symbol', 'Holy Symbol', 25, 0.1],
      ['holy-water', 'Holy Water, per vial', 10, 0.1],
      ['horseshoes', 'Horseshoes & shoeing', 1, 10],
      ['ink', 'Ink, per jar', 8, 0.5],
      ['iron-spikes', 'Iron Spikes, 12', 1, 1],
      ['ladder', 'Ladder, 10 ft.', 1, 20],
      ['lantern', 'Lantern', 5, 2],
      ['lantern-bullseye', 'Lantern, Bullseye', 14, 3],
      ['lantern-hooded', 'Lantern, Hooded', 8, 2],
      ['manacles', 'Manacles (without padlock)', 6, 4],
      ['scroll-case', 'Map or scroll case', 1, 0.5],
      ['mirror', 'Mirror, small metal', 7, 0.1],
      ['oil', 'Oil (per flask)', 1, 1],
      ['padlock', 'Padlock (with 2 keys)', 12, 1],
      ['paper', 'Paper (per sheet)', 1, 0],
      ['pole', "Pole, 10' wooden", 1, 10],
      ['quill', 'Quill', 0.1, 0],
      ['quill-knife', 'Quill Knife', 1, 0.1],
      ['quiver', 'Quiver or Bolt case', 1, 1],
      ['rations', 'Rations, Dry, one week', 10, 14],
      ['rope-hemp', 'Rope, Hemp (per 50 ft.)', 1, 5],
      ['rope-silk', 'Rope, Silk (per 50 ft.)', 10, 2],
      ['sack-large', 'Sack, Large', 1, 0.1],
      ['sack-small', 'Sack, Small', 0.5, 0.1],
      ['saddle-pack', 'Saddle, Pack', 5, 15],
      ['saddle-riding', 'Saddle, Riding', 10, 35],
      ['saddlebags', 'Saddlebags, pair', 4, 7],
      ['spellbook', 'Spellbook (128 pages)', 25, 1],
      ['tent-large', 'Tent, Large (ten men)', 25, 20],
      ['tent-small', 'Tent, Small (one man)', 5, 10],
      ['thieves-tools', "Thieves' picks and tools", 25, 1],
      ['tinderbox', 'Tinderbox, flint and steel', 3, 1],
      ['torches', 'Torches, 6', 1, 1],
      ['whetstone', 'Whetstone', 1, 1],
      ['whistle', 'Whistle', 1, 0],
      ['waterskin', 'Wineskin/Waterskin', 1, 2],
      ['winter-blanket', 'Winter blanket', 1, 3],
    ] as [string, string, number, number][]
  ).map(([id, name, cost, weight]): EquipmentDef => ({ id, name, kind: 'gear', cost, weight, category: 'Adventuring Gear' })),
];

export const EQUIPMENT_BY_ID = Object.fromEntries(EQUIPMENT.map((e) => [e.id, e])) as Record<string, EquipmentDef>;

export const LARGE_FORBIDDEN_FOR_DWARVES = ['two-handed-sword', 'pole-arm', 'longbow'];

/** Format a gp price as "4 gp" / "2 sp" / "5 cp". */
export function formatPrice(gp: number): string {
  if (gp >= 1 && Number.isInteger(gp)) return `${gp} gp`;
  const cp = Math.round(gp * 100);
  if (cp % 10 === 0) return `${cp / 10} sp`;
  return `${cp} cp`;
}
