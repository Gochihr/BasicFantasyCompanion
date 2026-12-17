import { describe, expect, it } from 'vitest';
import { isDiceExpression, roll, setRandom } from './lib/dice';
import { parseAppearing, parseDamage, parseHitDice, parseStatBlocks, monsterSaves } from './data/content';
import { abilityMod, ATTACK_BONUS, CLASS_BY_ID, monsterAttackBonus } from './data/rules';
import { derive, itemFromEquipment, newCharacter, spend } from './features/characters/model';
import { EQUIPMENT_BY_ID } from './data/equipment';
import monsters from './data/generated/monsters.json';
import spells from './data/generated/spells.json';

describe('dice', () => {
  it('rolls with modifiers and multipliers', () => {
    setRandom(() => 0.999);
    expect(roll('1d20+3').total).toBe(23);
    expect(roll('3d6x10').total).toBe(180);
    expect(roll('2d6-1').total).toBe(11);
    setRandom(() => 0);
    expect(roll('4d6kh3').total).toBe(3);
    expect(roll('1d8+1d6').total).toBe(2);
    setRandom(Math.random);
  });
  it('validates expressions', () => {
    expect(isDiceExpression('d%')).toBe(true);
    expect(isDiceExpression('2d6 + 1')).toBe(true);
    expect(isDiceExpression('hello')).toBe(false);
    expect(() => roll('nope')).toThrow();
  });
});

describe('rules', () => {
  it('ability modifiers', () => {
    expect([3, 4, 6, 9, 13, 16, 18].map(abilityMod)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
  });
  it('attack bonus table', () => {
    expect(ATTACK_BONUS.fighter[1]).toBe(1);
    expect(ATTACK_BONUS.fighter[10]).toBe(6);
    expect(ATTACK_BONUS.fighter[20]).toBe(10);
    expect(ATTACK_BONUS.thief[9]).toBe(5);
    expect(ATTACK_BONUS['magic-user'][20]).toBe(7);
    expect(monsterAttackBonus(9)).toBe(8);
    expect(monsterAttackBonus(32)).toBe(16);
    expect(monsterAttackBonus(1, true)).toBe(0);
  });
  it('xp tables are 20 levels', () => {
    for (const c of Object.values(CLASS_BY_ID)) expect(c.xp).toHaveLength(20);
    expect(CLASS_BY_ID.fighter.xp[19]).toBe(1560000);
    expect(CLASS_BY_ID.thief.xp[19]).toBe(975000);
  });
});

describe('characters', () => {
  it('derives AC, saves and encumbrance', () => {
    const c = newCharacter();
    c.race = 'halfling';
    c.classId = 'fighter';
    c.abilities = { str: 12, int: 10, wis: 10, dex: 16, con: 12, cha: 10 };
    c.inventory = [itemFromEquipment(EQUIPMENT_BY_ID['chain-mail']), itemFromEquipment(EQUIPMENT_BY_ID.shield), itemFromEquipment(EQUIPMENT_BY_ID.shortsword)];
    const d = derive(c);
    expect(d.ac).toBe(15 + 1 + 2);
    expect(d.saves.death).toBe(12);
    expect(d.saveBonus.death).toBe(4);
    expect(d.initiativeBonus).toBe(3);
    expect(d.missileBonus).toBe(1 + 2 + 1);
    expect(d.hitDie).toBe(6);
    expect(d.capacity).toEqual([50, 100]);
    expect(d.load).toBe(48);
    expect(d.encumbrance).toBe('light');
    expect(d.movement).toBe(20); // metal armor, lightly loaded
  });
  it('combination classes use the best saves', () => {
    const c = newCharacter();
    c.race = 'elf';
    c.classId = 'fighter-magic-user';
    const d = derive(c);
    expect(d.saves.spells).toBe(15);
    expect(d.saves.death).toBe(12);
  });
  it('spends money with change', () => {
    expect(spend({ pp: 0, gp: 10, ep: 0, sp: 0, cp: 0 }, 2.5)).toEqual({ pp: 0, gp: 7, ep: 0, sp: 5, cp: 0 });
    expect(spend({ pp: 0, gp: 1, ep: 0, sp: 0, cp: 0 }, 2)).toBeNull();
  });
});

describe('monster parsing', () => {
  it('hit dice', () => {
    expect(parseHitDice('1-1')).toMatchObject({ hp: '1d8-1', attackBonus: 0 });
    expect(parseHitDice('3+1*')).toMatchObject({ hp: '3d8+1', attackBonus: 3, specials: 1 });
    expect(parseHitDice('11** (+9)')).toMatchObject({ hp: '11d8', attackBonus: 9, specials: 2 });
    expect(parseHitDice('½ (1d4 hit points)')).toMatchObject({ hp: '1d4', attackBonus: 0 });
    expect(parseHitDice('1 hp')).toMatchObject({ hp: '1' });
  });
  it('damage and appearing', () => {
    expect(parseDamage('1d4 claw, 1d6 bite, 2d6 hug')).toEqual([
      { expr: '1d4', label: 'claw' },
      { expr: '1d6', label: 'bite' },
      { expr: '2d6', label: 'hug' },
    ]);
    expect(parseDamage('1d4/1d4/1d6')).toHaveLength(3);
    expect(parseAppearing('2d4,Wild 6d10, Lair 6d10').map((x) => x.label)).toEqual(['Dungeon', 'Wild', 'Lair']);
  });
  it('saves', () => {
    expect(monsterSaves('Fighter: 4')?.saves.death).toBe(11);
    expect(monsterSaves('Normal Man')?.saves.spells).toBe(18);
  });
  it('parses pasted stat blocks', () => {
    const list = parseStatBlocks(`Goblin
Armor Class: 14 (11)
Hit Dice: 1-1
No. of Attacks: 1 weapon
Damage: 1d6 or by weapon
Movement: 20' Unarmored 30'
No. Appearing: 2d4, Wild 6d10
Save As: Fighter: 1
Morale: 7
Treasure Type: R each
XP: 10
Goblins are small, wicked humanoids.

Orc
Armor Class: 14 (11)
Hit Dice: 1
XP: 25
Orcs are big.`);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ name: 'Goblin', hd: '1-1', xp: '10' });
    expect(list[0].description[0]).toMatchObject({ text: 'Goblins are small, wicked humanoids.' });
    expect(list[1]).toMatchObject({ name: 'Orc', ac: '14 (11)' });
  });
});

describe('generated book data', () => {
  it('has monsters from both books with stats', () => {
    expect(monsters.length).toBeGreaterThan(900);
    const goblin = monsters.find((m) => m.name === 'Goblin')!;
    expect(goblin).toMatchObject({ ac: '14 (11)', hd: '1-1', xp: '10', source: 'Core Rules' });
    expect(monsters.filter((m) => !m.hd || !m.ac)).toHaveLength(0);
    expect(monsters.some((m) => m.source === 'Field Guide Omnibus')).toBe(true);
  });
  it('has spells for every caster class', () => {
    const fireball = spells.find((s) => s.name === 'Fireball')!;
    expect(fireball.levels).toEqual({ 'magic-user': 3 });
    expect(fireball.range).toBe("100'+10'/level");
    for (const cls of ['cleric', 'magic-user', 'druid', 'illusionist', 'necromancer', 'spellcrafter']) {
      expect(spells.filter((s) => (s.levels as Record<string, number>)[cls] === 1).length).toBeGreaterThan(5);
    }
  });
});
