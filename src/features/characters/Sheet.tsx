import { useEffect, useMemo, useRef, useState } from 'react';
import { ABILITIES, CLASS_BY_ID, SAVES, TURN_TABLE, UNDEAD_COLUMNS, UNDEAD_HD, abilityMod, type Ability } from '../../data/rules';
import { EQUIPMENT, formatPrice } from '../../data/equipment';
import { loadSpells, type Spell } from '../../data/content';
import { expr, roll as rollDice, signed } from '../../lib/dice';
import { downloadFile, fileToDataUrl, pickFile, uid } from '../../lib/db';
import { go } from '../../lib/router';
import { useRolls } from '../../lib/rolls';
import { postToDiscord } from '../../lib/discord';
import { characterMessage } from '../../lib/formatters';
import { ConfirmButton, DiscordButton, Modal, NumberInput } from '../../components/common';
import { SpellModal, SpellPicker } from './Builder';
import { addCombatants } from '../initiative/store';
import {
  adjustedXp, deleteCharacter, derive, getCharacter, itemFromEquipment, saveCharacter, spend, totalGp,
  type Character, type InventoryItem, type KnownSpell,
} from './model';

type Tab = 'inventory' | 'spells' | 'abilities' | 'notes';

export default function Sheet({ id }: { id: string }) {
  const [c, setC] = useState<Character | null>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>('inventory');
  const [editing, setEditing] = useState(false);
  const [spellInfo, setSpellInfo] = useState<Spell | null>(null);
  const [levelUp, setLevelUp] = useState(false);
  const saveTimer = useRef<number>();
  const { roll, notify } = useRolls();

  useEffect(() => {
    getCharacter(id).then((ch) => (ch ? setC(ch) : setMissing(true)));
  }, [id]);

  // Auto-save shortly after each change.
  function update(patch: Partial<Character> | ((c: Character) => Partial<Character>)) {
    setC((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => saveCharacter(next), 300);
      return next;
    });
  }

  const d = useMemo(() => (c ? derive(c) : null), [c]);

  if (missing) return <div className="page"><p>Character not found.</p><button onClick={() => go('characters')}>Back to characters</button></div>;
  if (!c || !d) return <div className="page muted">Loading…</div>;

  const who = c.name;
  const avatar = undefined;
  const r = (e: string, label: string, opts = {}) => roll(e, label, { who, avatar, ...opts });

  function setAbility(ab: Ability, n: number) {
    update((p) => ({ abilities: { ...p.abilities, [ab]: n } }));
  }

  function updateItem(itemId: string, patch: Partial<InventoryItem>) {
    update((p) => ({ inventory: p.inventory.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }));
  }

  function equip(item: InventoryItem, on: boolean) {
    update((p) => ({
      inventory: p.inventory.map((i) => {
        if (i.id === item.id) return { ...i, equipped: on };
        // only one suit of armor / one shield at a time
        if (on && (item.kind === 'armor' || item.kind === 'shield') && i.kind === item.kind) return { ...i, equipped: false };
        return i;
      }),
    }));
  }

  const weapons = c.inventory.filter((i) => i.kind === 'weapon' && i.equipped);
  const isThiefLike = ['thief', 'magic-user-thief'].includes(c.classId);

  return (
    <div className="page">
      <div className="sheet-header panel">
        <div
          className="portrait"
          title="Click to change portrait"
          onClick={async () => {
            const f = await pickFile('image/*');
            if (f) update({ portrait: await fileToDataUrl(f, 256) });
          }}
        >
          {c.portrait ? <img src={c.portrait} alt="" className="portrait" /> : '🧝'}
        </div>
        <div className="col grow" style={{ gap: 4 }}>
          <div className="row">
            {editing ? (
              <input value={c.name} onChange={(e) => update({ name: e.target.value })} style={{ fontSize: '1.4rem' }} aria-label="Name" />
            ) : (
              <h1 style={{ margin: 0 }}>{c.name}</h1>
            )}
            <span className="tag accent">Level {c.level}</span>
          </div>
          <div className="muted">
            {d.race.name} {d.cls.name}
            {c.player ? ` · Player: ${c.player}` : ''}
            {d.cls.source !== 'Core Rules' ? ` · ${d.cls.source}` : ''}
          </div>
          <XpBar c={c} d={d} onAdd={(n) => update({ xp: Math.max(0, c.xp + adjustedXp(c, n)) })} onSet={(n) => update({ xp: n })} onLevelUp={() => setLevelUp(true)} />
        </div>
        <div className="col" style={{ alignItems: 'flex-end' }}>
          <div className="row">
            <button onClick={() => setEditing((e) => !e)} className={editing ? 'primary' : ''}>{editing ? 'Done editing' : '✎ Edit'}</button>
            <DiscordButton channel="characters" label="Post sheet" send={() => postToDiscord('characters', characterMessage(c))} />
          </div>
          <div className="row">
            <button
              onClick={() => {
                addCombatants([{ name: c.name, kind: 'pc', bonus: d.initiativeBonus, hp: c.hp, hpMax: c.hpMax, ac: String(d.ac), refId: c.id }]);
                notify(`${c.name} added to initiative.`, 'success');
              }}
            >
              ⚔ Add to initiative
            </button>
            <button onClick={() => downloadFile(`${c.name || 'character'}.json`, JSON.stringify(c, null, 2))}>Export</button>
          </div>
        </div>
      </div>

      {d.warnings.length > 0 && (
        <div className="panel" style={{ borderColor: 'var(--danger)' }}>
          {d.warnings.map((w) => <div key={w} className="warn small">⚠ {w}</div>)}
        </div>
      )}

      <div className="panel">
        <div className="stat-boxes">
          <div className="stat">
            <div className="label">Hit Points</div>
            <div className="value">{c.hp}<span className="muted" style={{ fontSize: '1rem' }}>/{c.hpMax}</span></div>
            <div className="row" style={{ justifyContent: 'center', gap: 4 }}>
              <button className="small" onClick={() => update({ hp: Math.max(-10, c.hp - 1) })} aria-label="Lose 1 HP">−</button>
              <button className="small" onClick={() => update({ hp: Math.min(c.hpMax, c.hp + 1) })} aria-label="Heal 1 HP">+</button>
              <HpAdjust onApply={(n) => update({ hp: Math.max(-10, Math.min(c.hpMax, c.hp + n)) })} />
            </div>
            <div className="hp-bar" style={{ marginTop: 4 }}><div style={{ width: `${Math.max(0, Math.min(100, (c.hp / c.hpMax) * 100))}%`, background: c.hp <= c.hpMax / 4 ? 'var(--danger)' : undefined }} /></div>
          </div>
          <div className="stat" title={d.acParts.join(', ')}>
            <div className="label">Armor Class</div>
            <div className="value">{d.ac}</div>
            <div className="sub">{d.acParts.join(' · ')}</div>
          </div>
          <div className="stat">
            <div className="label">Attack Bonus</div>
            <div className="value">{signed(d.attackBonus)}</div>
            <div className="sub">Melee {signed(d.meleeBonus)} · Missile {signed(d.missileBonus)}</div>
          </div>
          <button className="stat rollable" onClick={() => r(expr('1d6', d.initiativeBonus), 'Initiative')}>
            <div className="label">Initiative 🎲</div>
            <div className="value">1d6{d.initiativeBonus ? signed(d.initiativeBonus) : ''}</div>
            <div className="sub">click to roll</div>
          </button>
          <div className="stat">
            <div className="label">Movement</div>
            <div className="value">{d.movement}'</div>
            <div className="sub">{d.encumbrance === 'over' ? 'Overloaded!' : `${d.encumbrance} load`}</div>
          </div>
          <div className="stat">
            <div className="label">Load</div>
            <div className="value" style={{ fontSize: '1.2rem' }}>{d.load} lb</div>
            <div className="sub">light ≤{d.capacity[0]} · heavy ≤{d.capacity[1]}</div>
          </div>
        </div>
        {editing && (
          <div className="row" style={{ marginTop: 12 }}>
            <label>Max HP<NumberInput value={c.hpMax} min={1} onChange={(n) => update({ hpMax: n, hp: Math.min(c.hp, n) })} /></label>
            <label>Level<NumberInput value={c.level} min={1} max={20} onChange={(n) => update({ level: n })} /></label>
            <label>AC misc<NumberInput value={c.acMisc} onChange={(n) => update({ acMisc: n })} /></label>
            <label>Attack misc<NumberInput value={c.attackMisc} onChange={(n) => update({ attackMisc: n })} /></label>
            <label>Player<input value={c.player} onChange={(e) => update({ player: e.target.value })} /></label>
            <label>
              Class
              <select value={c.classId} onChange={(e) => update({ classId: e.target.value })}>
                {Object.values(CLASS_BY_ID).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </label>
          </div>
        )}
      </div>

      <div className="grid two" style={{ marginTop: 12 }}>
        <div className="panel">
          <h3>Abilities <span className="muted small">click to roll a check (d20 + mod)</span></h3>
          <div className="abilities">
            {ABILITIES.map((ab) => (
              <div key={ab.id} className="stat roll-btn" onClick={() => !editing && r(expr('1d20', d.mods[ab.id]), `${ab.name} check`)} title={editing ? '' : `Roll ${ab.name}`}>
                <div className="label">{ab.short}</div>
                {editing ? (
                  <NumberInput value={c.abilities[ab.id]} min={3} max={18} width={56} label={ab.name} onChange={(n) => setAbility(ab.id, n)} />
                ) : (
                  <div className="value">{c.abilities[ab.id]}</div>
                )}
                <div className="sub">{signed(abilityMod(c.abilities[ab.id]))}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <h3>Saving throws <span className="muted small">click to roll d20 (+ racial bonus)</span></h3>
          <table>
            <tbody>
              {SAVES.map((s) => {
                const bonus = d.saveBonus[s.id] ?? 0;
                return (
                  <tr key={s.id} className="clickable" onClick={() => r(expr('1d20', bonus), `Save vs. ${s.name}`, { target: { value: d.saves[s.id], mode: 'gte', naturals: true } })}>
                    <td>{s.name}</td>
                    <td className="num"><strong>{d.saves[s.id]}</strong>+</td>
                    <td className="num muted small">{bonus ? `+${bonus} ${d.race.name}` : ''}</td>
                    <td>🎲</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted" style={{ marginTop: 6 }}>
            Poison saves add CON ({signed(d.mods.con)}); illusions add INT ({signed(d.mods.int)}); charm adds WIS ({signed(d.mods.wis)}). Natural 20 always saves, natural 1 always fails.
          </p>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 12 }}>
        <h3>Attacks</h3>
        {!weapons.length && <p className="muted small">No weapons equipped. Add or equip one in the inventory below.</p>}
        <table>
          <thead>
            <tr><th>Weapon</th><th className="num">To hit</th><th className="num">Damage</th><th>Notes</th></tr>
          </thead>
          <tbody>
            {weapons.flatMap((w) => {
              const rows = [];
              const magic = w.bonus ?? 0;
              const meleeHit = d.meleeBonus + magic;
              const missileHit = d.missileBonus + magic;
              const meleeDmg = expr(w.damage || '1d4', d.mods.str + magic);
              const missileDmg = expr(w.damage || '1d4', magic);
              if (w.mode !== 'missile') {
                rows.push(
                  <tr key={w.id + 'm'}>
                    <td>{w.name} {w.mode === 'thrown' && <span className="muted small">(melee)</span>}</td>
                    <td className="num"><button onClick={() => r(expr('1d20', meleeHit), `${w.name} attack`)}>{signed(meleeHit)}</button></td>
                    <td className="num"><button onClick={() => r(meleeDmg, `${w.name} damage`, { note: 'Minimum 1 damage' })}>{meleeDmg}</button></td>
                    <td className="small muted">
                      {isThiefLike && (
                        <button className="small" onClick={() => r(expr('1d20', meleeHit + 4), `${w.name} sneak attack`, { note: 'Double damage if it hits' })}>Sneak attack {signed(meleeHit + 4)}</button>
                      )}
                    </td>
                  </tr>,
                );
              }
              if (w.mode === 'missile' || w.mode === 'thrown') {
                const def = EQUIPMENT.find((e) => e.id === w.ref);
                rows.push(
                  <tr key={w.id + 'r'}>
                    <td>{w.name} <span className="muted small">({w.mode === 'thrown' ? 'thrown' : 'missile'})</span></td>
                    <td className="num"><button onClick={() => r(expr('1d20', missileHit), `${w.name} ranged attack`)}>{signed(missileHit)}</button></td>
                    <td className="num"><button onClick={() => r(missileDmg, `${w.name} damage`)}>{missileDmg}</button></td>
                    <td className="small muted">{def?.range ? `Range ${def.range.join('/')}' (+1 short, −2 long)` : ''}</td>
                  </tr>,
                );
              }
              return rows;
            })}
            <tr>
              <td>Unarmed <span className="muted small">(subduing)</span></td>
              <td className="num"><button onClick={() => r(expr('1d20', d.meleeBonus), 'Punch')}>{signed(d.meleeBonus)}</button></td>
              <td className="num"><button onClick={() => r(expr('1d3', d.mods.str), 'Punch damage', { note: 'Subduing damage' })}>{expr('1d3', d.mods.str)}</button></td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="panel" style={{ marginTop: 12 }}>
        <div className="tabs">
          {(['inventory', 'spells', 'abilities', 'notes'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t === 'inventory' ? 'Inventory & Money' : t === 'spells' ? 'Spells' : t === 'abilities' ? 'Class & Race Abilities' : 'Notes'}
            </button>
          ))}
        </div>
        {tab === 'inventory' && <Inventory c={c} update={update} updateItem={updateItem} equip={equip} />}
        {tab === 'spells' && <Spells c={c} d={d} update={update} onInfo={setSpellInfo} />}
        {tab === 'abilities' && <Abilities c={c} d={d} r={r} />}
        {tab === 'notes' && (
          <div className="col">
            <label>Conditions / effects<input value={c.conditions} onChange={(e) => update({ conditions: e.target.value })} placeholder="e.g. poisoned, blessed (+1)" /></label>
            <label>Languages<input value={c.languages.join(', ')} onChange={(e) => update({ languages: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></label>
            <label>Appearance & background<textarea value={c.appearance} onChange={(e) => update({ appearance: e.target.value })} /></label>
            <label>Notes<textarea value={c.notes} onChange={(e) => update({ notes: e.target.value })} style={{ minHeight: 160 }} /></label>
          </div>
        )}
      </div>

      <div className="row" style={{ marginTop: 16 }}>
        <button onClick={() => go('characters')}>← All characters</button>
        <span className="right" />
        <ConfirmButton onConfirm={async () => { await deleteCharacter(c.id); go('characters'); }}>Delete character</ConfirmButton>
      </div>

      {spellInfo && <SpellModal spell={spellInfo} onClose={() => setSpellInfo(null)} />}
      {levelUp && <LevelUpModal c={c} d={d} onClose={() => setLevelUp(false)} onApply={(patch) => { update(patch); setLevelUp(false); notify(`${c.name} reached level ${patch.level}!`, 'success'); }} />}
    </div>
  );
}

type D = ReturnType<typeof derive>;

function XpBar({ c, d, onAdd, onSet, onLevelUp }: { c: Character; d: D; onAdd: (n: number) => void; onSet: (n: number) => void; onLevelUp: () => void }) {
  const [gain, setGain] = useState(0);
  const prev = d.cls.xp[c.level - 1] ?? 0;
  const pct = d.nextLevelXp ? Math.min(100, ((c.xp - prev) / (d.nextLevelXp - prev)) * 100) : 100;
  return (
    <div className="row" style={{ marginTop: 4 }}>
      <span className="small">XP</span>
      <input type="number" value={c.xp} onChange={(e) => onSet(Math.max(0, parseInt(e.target.value, 10) || 0))} style={{ width: 100 }} aria-label="Experience points" />
      <span className="small muted">/ {d.nextLevelXp?.toLocaleString() ?? 'max'}</span>
      <div className="hp-bar" style={{ maxWidth: 160 }}><div style={{ width: `${Math.max(0, pct)}%`, background: 'var(--accent)' }} /></div>
      <input type="number" value={gain || ''} placeholder="+XP" onChange={(e) => setGain(parseInt(e.target.value, 10) || 0)} style={{ width: 80 }} aria-label="XP to add" />
      <button className="small" disabled={!gain} onClick={() => { onAdd(gain); setGain(0); }} title={d.race.xpBonus ? `${d.race.name}s get +${d.race.xpBonus}% XP` : ''}>
        Add{d.race.xpBonus ? ` (+${d.race.xpBonus}%)` : ''}
      </button>
      {d.canLevelUp && <button className="small primary" onClick={onLevelUp}>⬆ Level up!</button>}
    </div>
  );
}

function HpAdjust({ onApply }: { onApply: (n: number) => void }) {
  const [v, setV] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = parseInt(v, 10);
        if (!Number.isNaN(n)) onApply(n);
        setV('');
      }}
    >
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="±" style={{ width: 44, padding: '2px 4px' }} aria-label="Adjust HP (negative for damage)" title="Type -5 for damage or 3 to heal, then Enter" />
    </form>
  );
}

function LevelUpModal({ c, d, onClose, onApply }: { c: Character; d: D; onClose: () => void; onApply: (p: Partial<Character>) => void }) {
  const newLevel = c.level + 1;
  const fixed = newLevel > 9;
  const [rolled, setRolled] = useState<number | null>(fixed ? d.cls.hpAfter9 : null);
  const con = d.mods.con;
  const gain = fixed ? d.cls.hpAfter9 : rolled === null ? null : Math.max(1, rolled + con);
  return (
    <Modal title={`Level ${newLevel}!`} onClose={onClose}>
      {fixed ? (
        <p>After 9th level a {d.cls.name} gains a fixed <strong>+{d.cls.hpAfter9} HP</strong> per level (no Constitution bonus).</p>
      ) : (
        <div className="row">
          <button className="primary" onClick={() => setRolled(rollDice(`1d${d.hitDie}`).total)}>🎲 Roll 1d{d.hitDie} {con ? signed(con) : ''}</button>
          {rolled !== null && <span>Rolled {rolled} {con ? signed(con) : ''} → <strong>+{gain} HP</strong> (minimum 1)</span>}
        </div>
      )}
      {d.cls.slots && <p className="small muted" style={{ marginTop: 8 }}>New spell slots: {(d.cls.slots[newLevel] ?? []).map((n, i) => `${n}×L${i + 1}`).join(', ') || 'none'}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={onClose}>Cancel</button>
        <button
          className="primary right"
          disabled={gain === null}
          onClick={() => onApply({ level: newLevel, hpMax: c.hpMax + gain!, hp: c.hp + gain!, hpRolls: [...c.hpRolls, gain!] })}
        >
          Apply level up
        </button>
      </div>
    </Modal>
  );
}

function Inventory({ c, update, updateItem, equip }: { c: Character; update: (p: Partial<Character> | ((c: Character) => Partial<Character>)) => void; updateItem: (id: string, p: Partial<InventoryItem>) => void; equip: (i: InventoryItem, on: boolean) => void }) {
  const [adding, setAdding] = useState(false);
  const coins: (keyof Character['money'])[] = ['pp', 'gp', 'ep', 'sp', 'cp'];
  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        {coins.map((k) => (
          <label key={k}>
            {k.toUpperCase()}
            <NumberInput value={c.money[k]} min={0} width={80} label={k} onChange={(n) => update((p) => ({ money: { ...p.money, [k]: n } }))} />
          </label>
        ))}
        <span className="muted small" style={{ alignSelf: 'flex-end' }}>= {Math.round(totalGp(c.money) * 100) / 100} gp</span>
        <button className="primary right" onClick={() => setAdding(true)}>+ Add item</button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Eq.</th><th>Item</th><th className="num">Qty</th><th className="num">Wt.</th><th>Damage / AC</th><th className="num">Magic +</th><th>Notes</th><th />
          </tr>
        </thead>
        <tbody>
          {c.inventory.map((i) => (
            <tr key={i.id}>
              <td>
                {(i.kind === 'weapon' || i.kind === 'armor' || i.kind === 'shield') && (
                  <input type="checkbox" checked={i.equipped} onChange={(e) => equip(i, e.target.checked)} aria-label={`Equip ${i.name}`} />
                )}
              </td>
              <td><input value={i.name} onChange={(e) => updateItem(i.id, { name: e.target.value })} style={{ width: '100%', minWidth: 140 }} aria-label="Item name" /></td>
              <td className="num"><NumberInput value={i.qty} min={0} width={60} label="Quantity" onChange={(n) => updateItem(i.id, { qty: n })} /></td>
              <td className="num small">{Math.round(i.weight * i.qty * 10) / 10}</td>
              <td className="small">
                {i.kind === 'weapon' || i.kind === 'ammo' ? (
                  <input value={i.damage ?? ''} onChange={(e) => updateItem(i.id, { damage: e.target.value })} style={{ width: 70 }} aria-label="Damage" />
                ) : i.kind === 'armor' ? (
                  `AC ${i.ac}`
                ) : i.kind === 'shield' ? (
                  `+${i.ac ?? 1} AC`
                ) : (
                  ''
                )}
              </td>
              <td className="num">
                {i.kind !== 'gear' && <NumberInput value={i.bonus ?? 0} width={52} label="Magic bonus" onChange={(n) => updateItem(i.id, { bonus: n })} />}
              </td>
              <td><input value={i.notes ?? ''} onChange={(e) => updateItem(i.id, { notes: e.target.value })} aria-label="Notes" /></td>
              <td><button className="small ghost danger" onClick={() => update((p) => ({ inventory: p.inventory.filter((x) => x.id !== i.id) }))} aria-label={`Remove ${i.name}`}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!c.inventory.length && <p className="muted small">Empty. Add items from the equipment list or create your own.</p>}
      {adding && <AddItemModal c={c} update={update} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddItemModal({ c, update, onClose }: { c: Character; update: (p: Partial<Character> | ((c: Character) => Partial<Character>)) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [buy, setBuy] = useState(true);
  const [custom, setCustom] = useState<InventoryItem>({ id: '', name: '', kind: 'gear', qty: 1, weight: 0, equipped: false });
  const { notify } = useRolls();
  const list = EQUIPMENT.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Add item" onClose={onClose} wide>
      <div className="grid two">
        <div>
          <div className="row" style={{ marginBottom: 8 }}>
            <input className="grow" placeholder="Search the equipment list" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            <label className="inline"><input type="checkbox" checked={buy} onChange={(e) => setBuy(e.target.checked)} /> Pay for it</label>
          </div>
          <div style={{ maxHeight: 400, overflow: 'auto' }}>
            <table>
              <tbody>
                {list.map((e) => (
                  <tr
                    key={e.id}
                    className="clickable"
                    onClick={() => {
                      if (buy) {
                        const money = spend(c.money, e.cost);
                        if (!money) {
                          notify(`Not enough money for ${e.name}.`, 'error');
                          return;
                        }
                        update((p) => ({ money, inventory: [...p.inventory, { ...itemFromEquipment(e), equipped: false }] }));
                      } else update((p) => ({ inventory: [...p.inventory, { ...itemFromEquipment(e), equipped: false }] }));
                      notify(`Added ${e.name}.`, 'success');
                    }}
                  >
                    <td>{e.name}</td>
                    <td className="muted small">{e.category}</td>
                    <td className="num">{formatPrice(e.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="col">
          <h3>Custom item</h3>
          <label>Name<input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} /></label>
          <div className="row">
            <label>
              Type
              <select value={custom.kind} onChange={(e) => setCustom({ ...custom, kind: e.target.value as InventoryItem['kind'] })}>
                <option value="gear">Gear / treasure</option>
                <option value="weapon">Weapon</option>
                <option value="armor">Armor</option>
                <option value="shield">Shield</option>
                <option value="ammo">Ammunition</option>
              </select>
            </label>
            <label>Qty<NumberInput value={custom.qty} min={1} onChange={(n) => setCustom({ ...custom, qty: n })} /></label>
            <label>Weight<input type="number" step="0.1" value={custom.weight} onChange={(e) => setCustom({ ...custom, weight: parseFloat(e.target.value) || 0 })} style={{ width: 70 }} /></label>
          </div>
          {custom.kind === 'weapon' && (
            <div className="row">
              <label>Damage<input value={custom.damage ?? ''} onChange={(e) => setCustom({ ...custom, damage: e.target.value })} placeholder="1d8" style={{ width: 80 }} /></label>
              <label>
                Use
                <select value={custom.mode ?? 'melee'} onChange={(e) => setCustom({ ...custom, mode: e.target.value as InventoryItem['mode'] })}>
                  <option value="melee">Melee</option>
                  <option value="missile">Missile</option>
                  <option value="thrown">Melee or thrown</option>
                </select>
              </label>
              <label>Magic +<NumberInput value={custom.bonus ?? 0} onChange={(n) => setCustom({ ...custom, bonus: n })} /></label>
            </div>
          )}
          {(custom.kind === 'armor' || custom.kind === 'shield') && (
            <div className="row">
              <label>{custom.kind === 'armor' ? 'Armor AC' : 'AC bonus'}<NumberInput value={custom.ac ?? (custom.kind === 'armor' ? 13 : 1)} onChange={(n) => setCustom({ ...custom, ac: n })} /></label>
              {custom.kind === 'armor' && (
                <label>
                  Type
                  <select value={custom.armorType ?? 'leather'} onChange={(e) => setCustom({ ...custom, armorType: e.target.value as 'leather' | 'metal' })}>
                    <option value="leather">Leather</option>
                    <option value="metal">Metal</option>
                  </select>
                </label>
              )}
              <label>Magic +<NumberInput value={custom.bonus ?? 0} onChange={(n) => setCustom({ ...custom, bonus: n })} /></label>
            </div>
          )}
          <label>Notes<input value={custom.notes ?? ''} onChange={(e) => setCustom({ ...custom, notes: e.target.value })} /></label>
          <button
            className="primary"
            disabled={!custom.name.trim()}
            onClick={() => {
              const item: InventoryItem = { ...custom, id: uid(), ac: custom.kind === 'armor' ? custom.ac ?? 13 : custom.kind === 'shield' ? custom.ac ?? 1 : undefined, mode: custom.kind === 'weapon' ? custom.mode ?? 'melee' : undefined };
              update((p) => ({ inventory: [...p.inventory, item] }));
              notify(`Added ${item.name}.`, 'success');
              setCustom({ id: '', name: '', kind: 'gear', qty: 1, weight: 0, equipped: false });
            }}
          >
            Add custom item
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Spells({ c, d, update, onInfo }: { c: Character; d: D; update: (p: Partial<Character> | ((c: Character) => Partial<Character>)) => void; onInfo: (s: Spell) => void }) {
  const [all, setAll] = useState<Spell[]>([]);
  const [adding, setAdding] = useState(false);
  const { notify } = useRolls();
  useEffect(() => {
    loadSpells().then(setAll);
  }, []);
  const list = d.cls.spellList;
  if (!list) return <p className="muted">{d.cls.name}s don't cast spells.</p>;
  const byName = new Map(all.map((s) => [s.name, s]));
  const maxLevel = d.slots.length;
  const prepared = (lvl: number) => c.spells.filter((s) => s.level === lvl).reduce((n, s) => n + s.prepared, 0);
  const setSpell = (id: string, patch: Partial<KnownSpell>) => update((p) => ({ spells: p.spells.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const levels = [...new Set(c.spells.map((s) => s.level))].sort((a, b) => a - b);
  const divine = list === 'cleric' || list === 'druid';

  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <strong>Spells per day:</strong>
        {d.slots.length ? d.slots.map((n, i) => <span key={i} className="tag">L{i + 1}: {prepared(i + 1)}/{n} prepared</span>) : <span className="muted">none at this level</span>}
        {d.zeroLevelPerDay > 0 && (
          <span className="tag">
            0-level: {c.options.cantripsUsed ?? 0}/{d.zeroLevelPerDay} used{' '}
            <button className="small ghost" style={{ padding: 0 }} onClick={() => update((p) => ({ options: { ...p.options, cantripsUsed: Math.min(d.zeroLevelPerDay, (p.options.cantripsUsed ?? 0) + 1) } }))}>+1</button>
          </span>
        )}
        <button className="right" onClick={() => { update((p) => ({ spells: p.spells.map((s) => ({ ...s, used: 0 })), options: { ...p.options, cantripsUsed: 0 } })); notify('Rested: spells refreshed.', 'success'); }}>☾ Rest (new day)</button>
        <button className="primary" onClick={() => setAdding(true)}>{divine ? '+ Add spell to list' : '+ Add to spellbook'}</button>
      </div>
      <p className="small muted">
        {divine
          ? `${d.cls.name}s pray each morning and may prepare any spell on their list. Set how many times each spell is prepared, then tick off castings as you use them.`
          : `Magic-Users prepare spells from their spellbook after resting. Set how many times each spell is prepared, then tick off castings as you use them.`}
      </p>
      <label className="inline small" style={{ marginBottom: 8 }}>
        <input type="checkbox" checked={!!c.options.seventhLevelSpells} onChange={(e) => update((p) => ({ options: { ...p.options, seventhLevelSpells: e.target.checked } }))} />
        Use 7th level spells (New Spells Supplement)
      </label>
      <label className="inline small" style={{ marginBottom: 8, marginLeft: 12 }}>
        <input type="checkbox" checked={!!c.options.zeroLevelSpells} onChange={(e) => update((p) => ({ options: { ...p.options, zeroLevelSpells: e.target.checked } }))} />
        Use 0 level spells
      </label>
      {!c.spells.length && <p className="muted">No spells known yet.</p>}
      {levels.map((lvl) => {
        const over = lvl > 0 && prepared(lvl) > (d.slots[lvl - 1] ?? 0);
        return (
          <div key={lvl} style={{ marginBottom: 8 }}>
            <h4 style={{ margin: '8px 0 4px' }}>
              {lvl === 0 ? (divine ? 'Orisons (0 level)' : 'Cantrips (0 level)') : `Level ${lvl}`}{' '}
              {lvl > 0 && <span className={`small ${over ? 'warn' : 'muted'}`}>{prepared(lvl)}/{d.slots[lvl - 1] ?? 0} prepared{lvl > maxLevel ? ' — too high to cast yet' : ''}</span>}
            </h4>
            <table>
              <tbody>
                {c.spells.filter((s) => s.level === lvl).sort((a, b) => a.name.localeCompare(b.name)).map((s) => {
                  const info = byName.get(s.name);
                  return (
                    <tr key={s.id}>
                      <td>
                        <button className="ghost" style={{ padding: 0 }} onClick={() => info && onInfo(info)} disabled={!info}>{s.name}</button>
                        {info && <span className="muted small"> · {info.range} · {info.duration}</span>}
                      </td>
                      {lvl > 0 ? (
                        <>
                          <td className="small">Prepared <NumberInput value={s.prepared} min={0} width={50} label={`Prepared ${s.name}`} onChange={(n) => setSpell(s.id, { prepared: n, used: Math.min(s.used, n) })} /></td>
                          <td>
                            {Array.from({ length: s.prepared }, (_, i) => (
                              <span key={i} className={`slot ${i < s.used ? 'used' : ''}`} title={i < s.used ? 'Cast (click to undo)' : 'Ready (click to cast)'} onClick={() => setSpell(s.id, { used: i < s.used ? i : i + 1 })} />
                            ))}
                          </td>
                          <td>
                            <button className="small" disabled={s.used >= s.prepared} onClick={() => { setSpell(s.id, { used: s.used + 1 }); notify(`${c.name} casts ${s.name}.`, 'info'); }}>Cast</button>
                          </td>
                        </>
                      ) : (
                        <td colSpan={3} />
                      )}
                      <td><button className="small ghost danger" onClick={() => update((p) => ({ spells: p.spells.filter((x) => x.id !== s.id) }))} aria-label={`Forget ${s.name}`}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      {adding && (
        <Modal title={divine ? 'Add spells to your list' : 'Add spells to your spellbook'} onClose={() => setAdding(false)} wide>
          {[...(c.options.zeroLevelSpells ? [0] : []), ...Array.from({ length: Math.max(1, c.options.seventhLevelSpells ? 7 : 6) }, (_, i) => i + 1)].map((lvl) => {
            const options = all.filter((s) => s.levels[list] === lvl);
            if (!options.length) return null;
            return (
              <details key={lvl} open={lvl <= Math.max(1, maxLevel)}>
                <summary style={{ cursor: 'pointer', margin: '8px 0' }}>
                  <strong>{lvl === 0 ? '0 level' : `Level ${lvl}`}</strong> <span className="muted small">({options.length}){lvl > maxLevel && lvl > 0 ? ' — not castable yet' : ''}</span>
                </summary>
                <SpellPicker
                  spells={options}
                  listClass={list}
                  known={c.spells.map((s) => s.name)}
                  onInfo={onInfo}
                  onToggle={(s) => {
                    const has = c.spells.find((x) => x.name === s.name);
                    update((p) => ({ spells: has ? p.spells.filter((x) => x.name !== s.name) : [...p.spells, { id: uid(), name: s.name, level: lvl, prepared: 0, used: 0 }] }));
                  }}
                />
              </details>
            );
          })}
        </Modal>
      )}
    </div>
  );
}

function Abilities({ c, d, r }: { c: Character; d: D; r: (e: string, label: string, opts?: object) => unknown }) {
  const turnLevel = d.cls.turnUndead === 'half' ? Math.floor(c.level / 2) : d.cls.turnUndead ? c.level : 0;
  const turnRow = turnLevel > 0 ? TURN_TABLE[Math.min(20, turnLevel)] : null;
  return (
    <div className="grid two">
      <div className="col">
        {d.skills.length > 0 && (
          <div>
            <h3>{d.cls.name} abilities <span className="muted small">click to roll d%</span></h3>
            <table>
              <tbody>
                {d.skills.map((s) => (
                  <tr key={s.name} className="clickable" onClick={() => r('1d100', s.name, { target: { value: s.value, mode: 'lte' } })}>
                    <td>{s.name}</td>
                    <td className="num"><strong>{s.value}%</strong></td>
                    <td>🎲</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small muted">The GM rolls some of these in secret (Remove Traps, Move Silently, Hide, Listen).</p>
          </div>
        )}
        {turnRow && (
          <div>
            <h3>Turn Undead {d.cls.turnUndead === 'half' && <span className="muted small">(as Cleric level {turnLevel})</span>}</h3>
            <div className="row" style={{ marginBottom: 6 }}>
              <button className="primary" onClick={() => r('1d20', 'Turn Undead', { note: 'Compare with the table; on success roll 2d6 hit dice turned.' })}>🎲 Roll 1d20 to turn</button>
              <button onClick={() => r('2d6', 'Hit dice of undead turned')}>🎲 2d6 HD turned</button>
              {turnRow.includes('D') && <button onClick={() => r(`${turnLevel}d8`, 'Damage to undead (D result)')}>🎲 {turnLevel}d8 damage</button>}
            </div>
            <table>
              <thead><tr>{UNDEAD_COLUMNS.map((u, i) => <th key={u} className="num" title={UNDEAD_HD[i]}>{u}</th>)}</tr></thead>
              <tbody><tr>{turnRow.map((v, i) => <td key={i} className="num">{v}</td>)}</tr></tbody>
            </table>
            <p className="small muted">Number = minimum d20 roll. T = automatically turned, D = damaged (1d8 per level). No = can't affect.</p>
          </div>
        )}
        <div>
          <h3>{d.cls.name}</h3>
          <ul style={{ marginTop: 0 }}>{d.cls.specials.map((s) => <li key={s}>{s}</li>)}</ul>
          <p className="small muted">{d.cls.armorText} {d.cls.weaponText}</p>
        </div>
      </div>
      <div className="col">
        <div>
          <h3>{d.race.name}</h3>
          <ul style={{ marginTop: 0 }}>
            {d.race.abilities.map((s) => <li key={s}>{s}</li>)}
            {d.race.weaponNote && <li>{d.race.weaponNote}</li>}
          </ul>
          {d.race.id === 'halfling' && <button onClick={() => r('1d100', 'Halfling hide (outdoors)', { target: { value: 90, mode: 'lte' } })}>🎲 Hide outdoors (90%)</button>}
          {d.race.id === 'dwarf' && <button onClick={() => r('1d6', 'Detect stonework', { target: { value: 2, mode: 'lte' } })}>🎲 Detect stonework (1-2 on d6)</button>}
          {d.race.id === 'elf' && <button onClick={() => r('1d6', 'Find secret door', { target: { value: 2, mode: 'lte' } })}>🎲 Search for secret doors (1-2 on d6)</button>}
        </div>
        <div>
          <h3>Charisma & retainers</h3>
          <p className="small">Reaction roll modifier {signed(d.mods.cha)}. <button className="small" onClick={() => r(expr('2d6', d.mods.cha), 'Reaction roll')}>🎲 Reaction 2d6{signed(d.mods.cha)}</button></p>
        </div>
        <div>
          <h3>Languages</h3>
          <p>{c.languages.join(', ')}</p>
        </div>
      </div>
    </div>
  );
}
