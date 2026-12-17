// Builds Discord messages for characters, monsters and initiative.
import { ABILITIES, SAVES } from '../data/rules';
import { blocksToText, monsterSaves, parseHitDice, type Monster } from '../data/content';
import { signed } from './dice';
import { COLORS, type DiscordMessage } from './discord';
import { derive, totalGp, type Character } from '../features/characters/model';
import { sortCombatants, type InitiativeState } from '../features/initiative/store';

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',');
  const mime = head.match(/data:([^;]+)/)?.[1] ?? 'image/png';
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function characterMessage(c: Character): DiscordMessage {
  const d = derive(c);
  const weapons = c.inventory.filter((i) => i.kind === 'weapon' && i.equipped);
  const fields = [
    {
      name: 'Combat',
      value: [
        `**HP** ${c.hp}/${c.hpMax}`,
        `**AC** ${d.ac}`,
        `**Attack bonus** ${signed(d.attackBonus)} (melee ${signed(d.meleeBonus)}, missile ${signed(d.missileBonus)})`,
        `**Initiative** 1d6${d.initiativeBonus ? signed(d.initiativeBonus) : ''}`,
        `**Move** ${d.movement}'`,
      ].join('\n'),
      inline: true,
    },
    {
      name: 'Abilities',
      value: ABILITIES.map((a) => `**${a.short}** ${c.abilities[a.id]} (${signed(d.mods[a.id])})`).join('\n'),
      inline: true,
    },
    {
      name: 'Saving Throws',
      value: SAVES.map((s) => `${s.name}: **${d.saves[s.id]}**${d.saveBonus[s.id] ? ` (+${d.saveBonus[s.id]} racial)` : ''}`).join('\n'),
      inline: true,
    },
  ];
  if (weapons.length) {
    fields.push({
      name: 'Weapons',
      value: weapons
        .map((w) => {
          const bonus = (w.mode === 'missile' ? d.missileBonus : d.meleeBonus) + (w.bonus ?? 0);
          return `${w.name}: ${signed(bonus)} to hit, ${w.damage ?? '—'}${w.mode !== 'missile' && d.mods.str ? signed(d.mods.str) : ''}${w.bonus ? signed(w.bonus) : ''} dmg`;
        })
        .join('\n'),
      inline: false,
    });
  }
  if (d.skills.length) fields.push({ name: 'Skills', value: d.skills.map((s) => `${s.name} ${s.value}%`).join(' · '), inline: false });
  if (c.spells.length) {
    fields.push({
      name: 'Spells',
      value: [...c.spells].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map((s) => `${s.name} (${s.level})${s.prepared ? ` ×${s.prepared}` : ''}`).join(', '),
      inline: false,
    });
  }
  const gear = c.inventory.filter((i) => i.kind !== 'weapon').map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ''}`);
  if (gear.length) fields.push({ name: 'Equipment', value: gear.join(', '), inline: false });
  fields.push({ name: 'Money', value: `${Math.round(totalGp(c.money) * 100) / 100} gp total (${c.money.pp}pp ${c.money.gp}gp ${c.money.ep}ep ${c.money.sp}sp ${c.money.cp}cp)`, inline: false });

  const msg: DiscordMessage = {
    username: c.name,
    embeds: [
      {
        title: c.name,
        description: `Level ${c.level} ${d.race.name} ${d.cls.name}${c.player ? ` · played by ${c.player}` : ''}\nXP ${c.xp.toLocaleString()}${d.nextLevelXp ? ` / ${d.nextLevelXp.toLocaleString()}` : ''}`,
        color: COLORS.gold,
        fields,
        footer: { text: 'Basic Fantasy RPG' },
      },
    ],
  };
  if (c.portrait?.startsWith('data:')) {
    msg.files = [{ name: 'portrait.png', blob: dataUrlToBlob(c.portrait) }];
    msg.embeds![0].thumbnail = { url: 'attachment://portrait.png' };
  }
  return msg;
}

export function monsterMessage(m: Monster, includeDescription = true): DiscordMessage {
  const hd = parseHitDice(m.hd);
  const saves = monsterSaves(m.saveAs);
  const statLines = [
    `**Armor Class:** ${m.ac}`,
    `**Hit Dice:** ${m.hd}  (attack bonus ${signed(hd.attackBonus)})`,
    `**No. of Attacks:** ${m.attacks}`,
    `**Damage:** ${m.damage}`,
    `**Movement:** ${m.movement}`,
    `**No. Appearing:** ${m.appearing}`,
    `**Save As:** ${m.saveAs}`,
    `**Morale:** ${m.morale}`,
    `**Treasure Type:** ${m.treasure}`,
    `**XP:** ${m.xp}`,
  ];
  const fields = [];
  if (saves) {
    fields.push({ name: `Saving throws (${saves.label})`, value: SAVES.map((s) => `${s.name} ${saves.saves[s.id]}`).join(' · '), inline: false });
  }
  if (includeDescription) {
    const text = blocksToText(m.description, 1000);
    if (text) fields.push({ name: 'Description', value: text, inline: false });
  }
  return {
    embeds: [
      {
        title: m.name,
        description: statLines.join('\n'),
        color: COLORS.red,
        fields,
        footer: { text: `${m.source}${m.custom ? '' : ' · Basic Fantasy RPG (CC BY-SA 4.0)'}` },
      },
    ],
  };
}

export function initiativeMessage(s: InitiativeState): DiscordMessage {
  const sorted = sortCombatants(s.combatants);
  const lines = sorted.map((c, i) => {
    const arrow = i === s.turn && s.round > 0 ? '▶ ' : '　';
    const hp = c.hpMax ? ` — ${c.hp ?? c.hpMax}/${c.hpMax} HP` : '';
    const name = c.down ? `~~${c.name}~~` : c.kind === 'pc' ? `**${c.name}**` : c.name;
    return `${arrow}\`${c.init ?? '–'}\` ${name}${c.kind === 'npc' ? hp : ''}`;
  });
  return {
    embeds: [
      {
        title: s.round ? `Initiative — Round ${s.round}` : 'Initiative',
        description: lines.join('\n') || 'No combatants.',
        color: COLORS.blue,
        footer: { text: 'Higher numbers act first; ties act simultaneously.' },
      },
    ],
  };
}
