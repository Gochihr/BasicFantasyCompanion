import { useEffect, useMemo, useState } from 'react';
import {
  ABILITIES, ABILITY_USES, CLASSES, LANGUAGE_SUGGESTIONS, RACES, RACE_BY_ID, abilityMod, isCoreClass,
  type Ability, type ClassDef, type RaceDef,
} from '../../data/rules';
import { EQUIPMENT, EQUIPMENT_BY_ID, formatPrice, type EquipmentDef } from '../../data/equipment';
import { loadSpells, type Spell } from '../../data/content';
import { roll as rollDice, signed } from '../../lib/dice';
import { fileToDataUrl, pickFile, uid } from '../../lib/db';
import { createStore } from '../../lib/store';
import { go } from '../../lib/router';
import { useRolls } from '../../lib/rolls';
import { Blocks, Modal, NumberInput } from '../../components/common';
import { derive, hitDieFor, itemFromEquipment, newCharacter, saveCharacter, spend, totalGp, type Character } from './model';

type Method = 'in-order' | '3d6-arrange' | '4d6-arrange' | 'manual';
interface Draft {
  step: number;
  method: Method;
  pool: number[];
  poolDetail: string[];
  assigned: Partial<Record<Ability, number>>; // ability -> pool index
  rolledDetail: Partial<Record<Ability, string>>;
  showSupplements: boolean;
  maxHpAtFirst: boolean;
  hpRoll: number | null;
  goldRolled: boolean;
  cart: { id: string; qty: number }[];
  char: Character;
}

function freshDraft(): Draft {
  return {
    step: 0,
    method: 'in-order',
    pool: [],
    poolDetail: [],
    assigned: {},
    rolledDetail: {},
    showSupplements: false,
    maxHpAtFirst: false,
    hpRoll: null,
    goldRolled: false,
    cart: [],
    char: newCharacter(),
  };
}

const draftStore = createStore<Draft | null>('builderDraft', null);

const STEPS = ['Abilities', 'Race', 'Class', 'Hit Points', 'Spells', 'Equipment', 'Details', 'Review'];

function meetsRace(r: RaceDef, a: Record<Ability, number>): string[] {
  const problems: string[] = [];
  for (const [k, v] of Object.entries(r.min)) if (a[k as Ability] < v!) problems.push(`needs ${k.toUpperCase()} ${v}+`);
  for (const [k, v] of Object.entries(r.max)) if (a[k as Ability] > v!) problems.push(`${k.toUpperCase()} max ${v}`);
  return problems;
}

function meetsClass(c: ClassDef, race: RaceDef, a: Record<Ability, number>): string[] {
  const problems: string[] = [];
  if (!c.races.includes(race.id)) problems.push(`not open to ${race.name}s`);
  for (const [k, v] of Object.entries(c.requirements)) if (a[k as Ability] < v!) problems.push(`needs ${k.toUpperCase()} ${v}+`);
  return problems;
}

function weaponAllowed(def: EquipmentDef, cls: ClassDef, race: RaceDef): string | null {
  if (def.kind === 'weapon') {
    if (cls.weapons && !cls.weapons.includes(def.id)) return `Not a ${cls.name} weapon`;
    if (race.id === 'halfling' && def.size === 'L') return 'Too large for Halflings';
    if (race.id === 'dwarf' && ['two-handed-sword', 'pole-arm', 'longbow'].includes(def.id)) return 'Too long for Dwarves';
  }
  if (def.kind === 'armor') {
    if (cls.armor === 'none') return `${cls.name}s can't wear armor`;
    if (cls.armor === 'leather' && def.armorType !== 'leather') return 'Leather only';
    if (cls.armor === 'nonmetal' && def.armorType === 'metal') return 'No metal armor';
  }
  if (def.kind === 'shield' && !cls.shields) return `${cls.name}s can't use shields`;
  return null;
}

export default function Builder() {
  const [stored, setStored, loaded] = draftStore.useValue();
  const draft = stored ?? freshDraft();
  const [spells, setSpells] = useState<Spell[]>([]);
  const [spellInfo, setSpellInfo] = useState<Spell | null>(null);
  const { notify } = useRolls();

  useEffect(() => {
    loadSpells().then(setSpells);
  }, []);

  const update = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) =>
    setStored((prev) => {
      const base = prev ?? freshDraft();
      return { ...base, ...(typeof patch === 'function' ? patch(base) : patch) };
    });
  const updateChar = (patch: Partial<Character>) => update((d) => ({ char: { ...d.char, ...patch } }));

  const c = draft.char;
  const race = RACE_BY_ID[c.race];
  const cls = CLASSES.find((x) => x.id === c.classId)!;
  const a = c.abilities;

  // ---------- validity per step
  const abilitiesDone =
    draft.method === 'manual' || (draft.method === 'in-order' ? draft.pool.length === 6 : Object.keys(draft.assigned).length === 6);
  const raceOk = meetsRace(race, a).length === 0;
  const classOk = meetsClass(cls, race, a).length === 0;
  const hpDone = draft.hpRoll !== null;
  const cartCost = draft.cart.reduce((s, it) => s + EQUIPMENT_BY_ID[it.id].cost * it.qty, 0);
  const remaining = totalGp(c.money) - cartCost;
  const knownSpells = c.spells;
  const needsSpell = !!cls.startsWithReadMagic && knownSpells.filter((s) => s.level === 1 && s.name !== 'Read Magic').length < 1;
  const canFinish = abilitiesDone && raceOk && classOk && hpDone && remaining >= 0 && !!c.name.trim();
  const stepOk = [abilitiesDone, raceOk, classOk, hpDone, true, remaining >= 0, !!c.name.trim(), canFinish];

  // ---------- abilities
  function setAbilities(next: Record<Ability, number>) {
    updateChar({ abilities: next });
  }

  function rollAbilities() {
    if (draft.method === 'in-order') {
      const next = { ...a };
      const detail: Partial<Record<Ability, string>> = {};
      const pool: number[] = [];
      for (const ab of ABILITIES) {
        const r = rollDice('3d6');
        next[ab.id] = r.total;
        detail[ab.id] = r.groups[0].rolls.join(', ');
        pool.push(r.total);
      }
      update((d) => ({ pool, rolledDetail: detail, assigned: {}, hpRoll: null, char: { ...d.char, abilities: next } }));
    } else {
      const expr = draft.method === '4d6-arrange' ? '4d6kh3' : '3d6';
      const results = ABILITIES.map(() => rollDice(expr));
      update({
        pool: results.map((r) => r.total),
        poolDetail: results.map((r) => r.groups[0].rolls.join(', ') + (draft.method === '4d6-arrange' ? ` (kept ${r.groups[0].kept.join(', ')})` : '')),
        assigned: {},
        hpRoll: null,
      });
    }
  }

  function assign(ab: Ability, poolIndex: number | null) {
    update((d) => {
      const assigned = { ...d.assigned };
      for (const k of Object.keys(assigned) as Ability[]) if (assigned[k] === poolIndex) delete assigned[k];
      if (poolIndex === null) delete assigned[ab];
      else assigned[ab] = poolIndex;
      const abilities = { ...d.char.abilities };
      for (const k of Object.keys(assigned) as Ability[]) abilities[k] = d.pool[assigned[k]!];
      return { assigned, char: { ...d.char, abilities } };
    });
  }

  // ---------- hit points
  function rollHp() {
    const die = hitDieFor(cls, race);
    const con = abilityMod(a.con);
    const raw = draft.maxHpAtFirst ? die : rollDice(`1d${die}`).total;
    const hp = Math.max(1, raw + con);
    update((d) => ({ hpRoll: raw, char: { ...d.char, hpMax: hp, hp, hpRolls: [hp] } }));
  }

  // ---------- money
  function rollGold() {
    const r = rollDice('3d6x10');
    update((d) => ({ goldRolled: true, char: { ...d.char, money: { pp: 0, gp: r.total, ep: 0, sp: 0, cp: 0 } } }));
    notify(`Starting gold: ${r.total} gp (${r.detail})`, 'success');
  }

  function addToCart(id: string, qty = 1) {
    update((d) => {
      const existing = d.cart.find((x) => x.id === id);
      const cart = existing ? d.cart.map((x) => (x.id === id ? { ...x, qty: x.qty + qty } : x)) : [...d.cart, { id, qty }];
      return { cart: cart.filter((x) => x.qty > 0) };
    });
  }

  // ---------- spells
  const classSpells = useMemo(
    () => (cls.spellList ? spells.filter((s) => s.levels[cls.spellList!] !== undefined) : []),
    [spells, cls.spellList],
  );

  function toggleSpell(s: Spell, level: number) {
    const has = c.spells.find((x) => x.name === s.name);
    if (has) updateChar({ spells: c.spells.filter((x) => x.name !== s.name) });
    else updateChar({ spells: [...c.spells, { id: uid(), name: s.name, level, prepared: 0, used: 0 }] });
  }

  // When class changes, reset class-dependent bits.
  function chooseClass(id: string) {
    const next = CLASSES.find((x) => x.id === id)!;
    const spellsList: Character['spells'] = next.startsWithReadMagic
      ? [{ id: uid(), name: 'Read Magic', level: 1, prepared: 0, used: 0 }]
      : [];
    update((d) => ({ hpRoll: null, char: { ...d.char, classId: id, spells: spellsList } }));
  }

  function chooseRace(r: RaceDef) {
    update((d) => {
      const langs = [...new Set([...r.languages, ...d.char.languages.filter((l) => !RACES.some((x) => x.languages.includes(l)))])];
      return { hpRoll: null, char: { ...d.char, race: r.id, languages: langs } };
    });
  }

  async function finish() {
    const inv = draft.cart.flatMap((it) => {
      const def = EQUIPMENT_BY_ID[it.id];
      return [itemFromEquipment(def, it.qty)];
    });
    // Equip only one armor + shield
    let armorSeen = false;
    for (const i of inv) {
      if (i.kind === 'armor') {
        i.equipped = !armorSeen;
        armorSeen = true;
      }
    }
    const money = spend(c.money, cartCost) ?? c.money;
    const finalChar: Character = { ...c, inventory: [...c.inventory, ...inv], money, created: Date.now() };
    const saved = await saveCharacter(finalChar);
    setStored(null);
    notify(`${saved.name} is ready for adventure!`, 'success');
    go('characters', saved.id);
  }

  if (!loaded) return <div className="page muted">Loading…</div>;

  const d = derive({ ...c, inventory: draft.cart.map((it) => itemFromEquipment(EQUIPMENT_BY_ID[it.id], it.qty)) });

  return (
    <div className="page">
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>New Character</h1>
        <span className="muted">Basic Fantasy RPG · Core Rules 4th Edition</span>
        <button className="ghost right" onClick={() => setStored(freshDraft())}>Start over</button>
        <button className="ghost" onClick={() => go('characters')}>Cancel</button>
      </div>
      <div className="steps">
        {STEPS.map((s, i) => (
          <button
            key={s}
            className={i === draft.step ? 'current' : stepOk[i] && i < draft.step ? 'done' : ''}
            onClick={() => update({ step: i })}
          >
            {i + 1}. {s} {stepOk[i] && i < draft.step ? '✓' : ''}
          </button>
        ))}
      </div>

      {draft.step === 0 && (
        <div className="panel">
          <h2>1. Roll ability scores</h2>
          <p className="muted">
            The Core Rules roll 3d6 for each ability, in order. Your GM may allow another method; pick one below.
          </p>
          <div className="row" style={{ marginBottom: 12 }}>
            <label>
              Method
              <select value={draft.method} onChange={(e) => update({ method: e.target.value as Method, pool: [], assigned: {}, rolledDetail: {} })}>
                <option value="in-order">3d6 in order (Core Rules)</option>
                <option value="3d6-arrange">3d6, arrange to taste</option>
                <option value="4d6-arrange">4d6 drop lowest, arrange</option>
                <option value="manual">Enter scores manually</option>
              </select>
            </label>
            {draft.method !== 'manual' && (
              <button className="primary" onClick={rollAbilities} style={{ alignSelf: 'flex-end' }}>
                🎲 {draft.pool.length ? 'Reroll' : 'Roll'} abilities
              </button>
            )}
          </div>

          {(draft.method === '3d6-arrange' || draft.method === '4d6-arrange') && draft.pool.length > 0 && (
            <p className="small">
              Rolled:{' '}
              {draft.pool.map((v, i) => (
                <span key={i} className="tag" style={{ marginRight: 4, opacity: Object.values(draft.assigned).includes(i) ? 0.4 : 1 }} title={draft.poolDetail[i]}>
                  {v}
                </span>
              ))}{' '}
              — assign each score to an ability.
            </p>
          )}

          <table>
            <thead>
              <tr>
                <th>Ability</th>
                <th className="num">Score</th>
                <th className="num">Modifier</th>
                <th>Used for</th>
              </tr>
            </thead>
            <tbody>
              {ABILITIES.map((ab) => (
                <tr key={ab.id}>
                  <td><strong>{ab.name}</strong></td>
                  <td className="num">
                    {draft.method === 'manual' ? (
                      <NumberInput value={a[ab.id]} min={3} max={18} label={ab.name} onChange={(n) => setAbilities({ ...a, [ab.id]: n })} />
                    ) : draft.method === 'in-order' ? (
                      draft.pool.length ? (
                        <span title={draft.rolledDetail[ab.id]} style={{ fontSize: '1.2rem' }}>{a[ab.id]}</span>
                      ) : (
                        <span className="muted">—</span>
                      )
                    ) : (
                      <select
                        value={draft.assigned[ab.id] ?? ''}
                        disabled={!draft.pool.length}
                        onChange={(e) => assign(ab.id, e.target.value === '' ? null : parseInt(e.target.value, 10))}
                        aria-label={`Score for ${ab.name}`}
                      >
                        <option value="">—</option>
                        {draft.pool.map((v, i) => (
                          <option key={i} value={i} disabled={Object.entries(draft.assigned).some(([k, idx]) => idx === i && k !== ab.id)}>
                            {v}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="num">{(draft.method === 'manual' || draft.pool.length) && (draft.method !== 'in-order' || draft.pool.length) ? signed(abilityMod(a[ab.id])) : ''}</td>
                  <td className="muted small">{ABILITY_USES[ab.id]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {draft.method === 'in-order' && draft.pool.length > 0 && (
            <p className="small muted" style={{ marginTop: 8 }}>Hover a score to see the dice.</p>
          )}
          <NavButtons draft={draft} update={update} ok={abilitiesDone} />
        </div>
      )}

      {draft.step === 1 && (
        <div className="panel">
          <h2>2. Choose a race</h2>
          <p className="muted">Races other than Human have minimum and maximum ability scores.</p>
          <div className="cards">
            {RACES.map((r) => {
              const problems = meetsRace(r, a);
              return (
                <button
                  key={r.id}
                  className={`card ${c.race === r.id ? 'selected' : ''} ${problems.length ? 'disabled' : ''}`}
                  onClick={() => !problems.length && chooseRace(r)}
                  aria-pressed={c.race === r.id}
                >
                  <span className="title">{r.name}</span>
                  <span className="small">{r.summary}</span>
                  {problems.length > 0 && <span className="small warn">Can't: {problems.join(', ')}</span>}
                  <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                    {r.abilities.map((x) => <li key={x}>{x}</li>)}
                    {r.weaponNote && <li>{r.weaponNote}</li>}
                  </ul>
                  {Object.keys(r.saveBonus).length > 0 && (
                    <span className="small">
                      Saves: {Object.entries(r.saveBonus).map(([k, v]) => `${k} +${v}`).join(', ')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!raceOk && <p className="warn">Your scores don't qualify for {race.name}. Pick another race.</p>}
          <NavButtons draft={draft} update={update} ok={raceOk} />
        </div>
      )}

      {draft.step === 2 && (
        <div className="panel">
          <div className="row">
            <h2 style={{ margin: 0 }}>3. Choose a class</h2>
            <label className="inline right">
              <input type="checkbox" checked={draft.showSupplements} onChange={(e) => update({ showSupplements: e.target.checked })} />
              Show supplement classes
            </label>
          </div>
          <p className="muted">Each class needs its Prime Requisite at 9 or more (some supplement classes need more).</p>
          <div className="cards">
            {CLASSES.filter((x) => isCoreClass(x) || draft.showSupplements).map((k) => {
              const problems = meetsClass(k, race, a);
              return (
                <button
                  key={k.id}
                  className={`card ${c.classId === k.id ? 'selected' : ''} ${problems.length ? 'disabled' : ''}`}
                  onClick={() => !problems.length && chooseClass(k.id)}
                  aria-pressed={c.classId === k.id}
                >
                  <span className="row" style={{ gap: 6 }}>
                    <span className="title">{k.name}</span>
                    <span className="tag right">d{hitDieFor(k, race)}</span>
                  </span>
                  {!isCoreClass(k) && <span className="small muted">{k.source}</span>}
                  <span className="small">{k.summary}</span>
                  <span className="small muted">
                    Requires {Object.entries(k.requirements).map(([ab, v]) => `${ab.toUpperCase()} ${v}+`).join(', ')}
                  </span>
                  {problems.length > 0 && <span className="small warn">Can't: {problems.join(', ')}</span>}
                  <span className="small muted">{k.armorText} {k.weaponText}</span>
                </button>
              );
            })}
          </div>
          {!classOk && <p className="warn">{race.name}s with these scores can't be a {cls.name}. Pick another class.</p>}
          {classOk && (
            <div className="panel" style={{ marginTop: 12 }}>
              <h3>{cls.name} abilities</h3>
              <ul style={{ margin: 0 }}>
                {cls.specials.map((s) => <li key={s}>{s}</li>)}
              </ul>
            </div>
          )}
          <NavButtons draft={draft} update={update} ok={classOk} />
        </div>
      )}

      {draft.step === 3 && (
        <div className="panel">
          <h2>4. Hit points</h2>
          <p>
            {/^[AEIOU]/.test(race.name) ? 'An' : 'A'} {race.name} {cls.name} rolls <strong>1d{hitDieFor(cls, race)}</strong>
            {hitDieFor(cls, race) !== cls.hitDie && <span className="muted"> (racial limit; the class uses d{cls.hitDie})</span>} and adds the
            Constitution modifier (<strong>{signed(abilityMod(a.con))}</strong>), for a minimum of 1 hit point.
          </p>
          <label className="inline" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={draft.maxHpAtFirst} onChange={(e) => update({ maxHpAtFirst: e.target.checked, hpRoll: null })} />
            House rule: maximum hit points at 1st level
          </label>
          <div className="row">
            <button className="primary" onClick={rollHp}>🎲 {hpDone ? 'Reroll' : 'Roll'} hit points</button>
            {hpDone && (
              <span style={{ fontSize: '1.2rem' }}>
                Rolled {draft.hpRoll} {signed(abilityMod(a.con))} = <strong>{c.hpMax} HP</strong>
              </span>
            )}
          </div>
          <NavButtons draft={draft} update={update} ok={hpDone} />
        </div>
      )}

      {draft.step === 4 && (
        <div className="panel">
          <h2>5. Spells</h2>
          {!cls.spellList && <p className="muted">{cls.name}s don't cast spells. Skip ahead.</p>}
          {cls.spellList && !cls.startsWithReadMagic && (
            <p className="muted">
              {cls.name}s gain spells later ({cls.id === 'paladin' ? 'at 10th level' : 'at 2nd level'}) and can pray for any spell on their list,
              so there's nothing to pick now. You can browse the list on the character sheet.
            </p>
          )}
          {cls.startsWithReadMagic && (
            <>
              <p>
                A first level {cls.name} knows <strong>read magic</strong> and <strong>one other 1st level spell</strong>. Your GM may assign it or let you
                choose.{' '}
                <button
                  className="small"
                  onClick={() => {
                    const firsts = classSpells.filter((s) => s.levels[cls.spellList!] === 1 && s.name !== 'Read Magic');
                    if (!firsts.length) return;
                    const pick = firsts[Math.floor(Math.random() * firsts.length)];
                    updateChar({ spells: [{ id: uid(), name: 'Read Magic', level: 1, prepared: 0, used: 0 }, { id: uid(), name: pick.name, level: 1, prepared: 0, used: 0 }] });
                  }}
                >
                  🎲 Pick one at random
                </button>
              </p>
              <SpellPicker
                spells={classSpells.filter((s) => s.levels[cls.spellList!] === 1)}
                listClass={cls.spellList!}
                known={c.spells.map((s) => s.name)}
                lockName="Read Magic"
                onToggle={(s) => {
                  const others = c.spells.filter((x) => x.level === 1 && x.name !== 'Read Magic');
                  const has = c.spells.some((x) => x.name === s.name);
                  if (!has && others.length >= 1) {
                    // swap the one choice
                    updateChar({ spells: [...c.spells.filter((x) => x.name === 'Read Magic' || x.level !== 1), { id: uid(), name: s.name, level: 1, prepared: 0, used: 0 }] });
                  } else toggleSpell(s, 1);
                }}
                onInfo={setSpellInfo}
              />
              {needsSpell && <p className="warn">Pick one 1st level spell (or leave it for your GM to assign).</p>}
            </>
          )}
          {cls.spellList && (
            <div className="panel" style={{ marginTop: 12 }}>
              <label className="inline">
                <input type="checkbox" checked={!!c.options.zeroLevelSpells} onChange={(e) => updateChar({ options: { ...c.options, zeroLevelSpells: e.target.checked } })} />
                Use the 0 Level Spells supplement (cantrips / orisons)
              </label>
              {c.options.zeroLevelSpells && (
                <>
                  <p className="small muted">
                    A caster learns 1d4 + {cls.spellList === 'cleric' || cls.spellList === 'druid' ? 'WIS' : 'INT'} bonus 0 level spells in training and can
                    cast level + bonus of them per day without preparing.
                  </p>
                  <SpellPicker
                    spells={classSpells.filter((s) => s.levels[cls.spellList!] === 0)}
                    listClass={cls.spellList!}
                    known={c.spells.map((s) => s.name)}
                    onToggle={(s) => toggleSpell(s, 0)}
                    onInfo={setSpellInfo}
                  />
                </>
              )}
            </div>
          )}
          <NavButtons draft={draft} update={update} ok />
        </div>
      )}

      {draft.step === 5 && (
        <div className="grid two">
          <div className="panel">
            <h2>6. Buy equipment</h2>
            <div className="row" style={{ marginBottom: 8 }}>
              <button className="primary" onClick={rollGold}>🎲 Roll 3d6 × 10 gp</button>
              <label>
                Starting gold
                <NumberInput value={c.money.gp} min={0} width={90} onChange={(n) => updateChar({ money: { ...c.money, gp: n } })} />
              </label>
            </div>
            <ShopList cls={cls} race={race} onAdd={addToCart} />
          </div>
          <div className="panel" style={{ alignSelf: 'start', position: 'sticky', top: 0 }}>
            <h3>Purchases</h3>
            {!draft.cart.length && <p className="muted small">Nothing yet. Click items to add them.</p>}
            <table>
              <tbody>
                {draft.cart.map((it) => {
                  const def = EQUIPMENT_BY_ID[it.id];
                  return (
                    <tr key={it.id}>
                      <td>{def.name}</td>
                      <td className="num">
                        <NumberInput value={it.qty} min={0} width={56} label={`Quantity of ${def.name}`} onChange={(n) => addToCart(it.id, n - it.qty)} />
                      </td>
                      <td className="num">{formatPrice(def.cost * it.qty)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <hr />
            <div className="row"><span>Spent</span><strong className="right">{formatPrice(cartCost)}</strong></div>
            <div className={`row ${remaining < 0 ? 'warn' : ''}`}><span>Remaining</span><strong className="right">{remaining.toFixed(2).replace(/\.00$/, '')} gp</strong></div>
            <div className="row"><span>Armor Class</span><strong className="right">{d.ac}</strong></div>
            <div className="row"><span>Load</span><strong className="right">{d.load} lb ({d.encumbrance})</strong></div>
            <div className="row"><span>Movement</span><strong className="right">{d.movement}'</strong></div>
            {d.warnings.map((w) => <p key={w} className="warn small">{w}</p>)}
            {remaining < 0 && <p className="warn small">You've spent more gold than you have.</p>}
            <NavButtons draft={draft} update={update} ok={remaining >= 0} />
          </div>
        </div>
      )}

      {draft.step === 6 && (
        <div className="panel">
          <h2>7. Details</h2>
          <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
            <div
              className="portrait"
              title="Click to choose a portrait"
              onClick={async () => {
                const f = await pickFile('image/*');
                if (f) updateChar({ portrait: await fileToDataUrl(f, 256) });
              }}
            >
              {c.portrait ? <img src={c.portrait} alt="" className="portrait" /> : '🧝'}
            </div>
            <div className="col grow">
              <div className="row">
                <label className="grow">
                  Character name
                  <input value={c.name} onChange={(e) => updateChar({ name: e.target.value })} placeholder="Name your hero" autoFocus />
                </label>
                <label className="grow">
                  Player
                  <input value={c.player} onChange={(e) => updateChar({ player: e.target.value })} />
                </label>
              </div>
              <LanguagePicker c={c} max={d.maxLanguages} onChange={(languages) => updateChar({ languages })} />
              <label>
                Appearance & background
                <textarea value={c.appearance} onChange={(e) => updateChar({ appearance: e.target.value })} />
              </label>
            </div>
          </div>
          <NavButtons draft={draft} update={update} ok={!!c.name.trim()} />
        </div>
      )}

      {draft.step === 7 && (
        <div className="panel">
          <h2>8. Review</h2>
          <div className="grid two">
            <div>
              <h3>{c.name || <span className="warn">Unnamed</span>}</h3>
              <p>
                {race.name} {cls.name}, level 1 · {c.hpMax} HP · AC {d.ac} · Attack bonus {signed(d.attackBonus)}
              </p>
              <p className="small">
                {ABILITIES.map((ab) => `${ab.short} ${a[ab.id]} (${signed(abilityMod(a[ab.id]))})`).join(' · ')}
              </p>
              <p className="small">Languages: {c.languages.join(', ')}</p>
              {c.spells.length > 0 && <p className="small">Spells: {c.spells.map((s) => s.name).join(', ')}</p>}
              <p className="small">
                Equipment: {draft.cart.map((it) => `${EQUIPMENT_BY_ID[it.id].name}${it.qty > 1 ? ` ×${it.qty}` : ''}`).join(', ') || 'none'}
              </p>
              <p className="small">Gold left: {remaining.toFixed(2).replace(/\.00$/, '')} gp</p>
            </div>
            <div>
              <h3>Checklist</h3>
              <ul className="small">
                {STEPS.slice(0, 7).map((s, i) => (
                  <li key={s} className={stepOk[i] ? 'ok' : 'warn'}>
                    {stepOk[i] ? '✓' : '✗'} {s}
                  </li>
                ))}
              </ul>
              {d.warnings.map((w) => <p key={w} className="warn small">{w}</p>)}
            </div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={() => update({ step: 6 })}>Back</button>
            <button className="primary right" disabled={!canFinish} onClick={finish}>
              Create character & open sheet
            </button>
          </div>
        </div>
      )}

      {spellInfo && <SpellModal spell={spellInfo} onClose={() => setSpellInfo(null)} />}
    </div>
  );
}

function NavButtons({ draft, update, ok }: { draft: Draft; update: (p: Partial<Draft>) => void; ok: boolean }) {
  return (
    <div className="row" style={{ marginTop: 16 }}>
      {draft.step > 0 && <button onClick={() => update({ step: draft.step - 1 })}>Back</button>}
      <button className="primary right" disabled={!ok} onClick={() => update({ step: draft.step + 1 })}>
        Next: {STEPS[draft.step + 1]}
      </button>
    </div>
  );
}

function ShopList({ cls, race, onAdd }: { cls: ClassDef; race: RaceDef; onAdd: (id: string) => void }) {
  const [filter, setFilter] = useState('');
  const [onlyAllowed, setOnlyAllowed] = useState(true);
  const groups = useMemo(() => {
    const out = new Map<string, EquipmentDef[]>();
    for (const e of EQUIPMENT) {
      if (filter && !e.name.toLowerCase().includes(filter.toLowerCase())) continue;
      if (onlyAllowed && weaponAllowed(e, cls, race)) continue;
      if (!out.has(e.category)) out.set(e.category, []);
      out.get(e.category)!.push(e);
    }
    return [...out.entries()];
  }, [filter, onlyAllowed, cls, race]);
  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <input className="grow" placeholder="Search equipment" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="inline">
          <input type="checkbox" checked={onlyAllowed} onChange={(e) => setOnlyAllowed(e.target.checked)} /> Usable only
        </label>
      </div>
      <div style={{ maxHeight: 520, overflow: 'auto' }}>
        {groups.map(([cat, items]) => (
          <div key={cat}>
            <h4 className="muted" style={{ margin: '10px 0 4px' }}>{cat}</h4>
            <table>
              <tbody>
                {items.map((e) => {
                  const why = weaponAllowed(e, cls, race);
                  return (
                    <tr key={e.id} className="clickable" onClick={() => onAdd(e.id)} title={why ?? 'Add'}>
                      <td>
                        {e.name} {why && <span className="warn small">({why})</span>}
                      </td>
                      <td className="muted small">
                        {e.damage ? `${e.damage}${e.damage2h ? ` / ${e.damage2h} 2h` : ''}` : e.ac ? (e.kind === 'shield' ? '+1 AC' : `AC ${e.ac}`) : ''}
                        {e.size ? ` · ${e.size}` : ''}
                      </td>
                      <td className="num">{formatPrice(e.cost)}</td>
                      <td className="num muted small">{e.weight >= 1 ? `${e.weight} lb` : e.weight > 0 ? '·' : ''}</td>
                      <td><button className="small">+</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </>
  );
}

export function SpellPicker({
  spells, listClass, known, onToggle, onInfo, lockName,
}: {
  spells: Spell[];
  listClass: string;
  known: string[];
  onToggle: (s: Spell) => void;
  onInfo: (s: Spell) => void;
  lockName?: string;
}) {
  return (
    <table>
      <tbody>
        {spells.map((s) => {
          const has = known.includes(s.name);
          return (
            <tr key={s.name}>
              <td style={{ width: 30 }}>
                <input type="checkbox" checked={has} disabled={s.name === lockName} onChange={() => onToggle(s)} aria-label={`Know ${s.name}`} />
              </td>
              <td>
                <button className="ghost" style={{ padding: 0 }} onClick={() => onInfo(s)}>
                  {s.name}
                  {s.reversible ? '*' : ''}
                </button>
              </td>
              <td className="muted small">{s.range}</td>
              <td className="muted small">{s.duration}</td>
              <td className="muted small">{s.source !== 'Core Rules' ? s.source : ''}</td>
              <td className="muted small" style={{ display: 'none' }}>{listClass}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function SpellModal({ spell, onClose }: { spell: Spell; onClose: () => void }) {
  return (
    <Modal title={spell.name + (spell.reversible ? '*' : '')} onClose={onClose}>
      <p className="small muted">
        {Object.entries(spell.levels)
          .map(([k, v]) => `${k.replace(/(^|-)\w/g, (m) => m.toUpperCase())} ${v}`)
          .join(', ')}{' '}
        · Range: {spell.range || '—'} · Duration: {spell.duration || '—'} · {spell.source}
      </p>
      {spell.reversible && <p className="small muted">* Reversible</p>}
      <Blocks blocks={spell.description} />
      {!spell.description.length && <p className="muted">No description in the loaded books.</p>}
    </Modal>
  );
}

function LanguagePicker({ c, max, onChange }: { c: Character; max: number; onChange: (l: string[]) => void }) {
  const [custom, setCustom] = useState('');
  const extra = Math.max(0, c.languages.length - RACE_BY_ID[c.race].languages.length);
  const allowed = max - RACE_BY_ID[c.race].languages.length;
  return (
    <div>
      <div className="small muted" style={{ marginBottom: 4 }}>
        Languages — {RACE_BY_ID[c.race].languages.join(' and ')} known; {allowed > 0 ? `${allowed} bonus language${allowed > 1 ? 's' : ''} from Intelligence (${extra} chosen).` : 'no bonus languages.'}
      </div>
      <div className="row" style={{ gap: 4 }}>
        {c.languages.map((l) => (
          <span key={l} className="tag">
            {l}{' '}
            {!RACE_BY_ID[c.race].languages.includes(l) && (
              <button className="ghost small" style={{ padding: 0 }} onClick={() => onChange(c.languages.filter((x) => x !== l))} aria-label={`Remove ${l}`}>
                ✕
              </button>
            )}
          </span>
        ))}
        {extra < allowed && (
          <>
            <select
              value=""
              onChange={(e) => e.target.value && onChange([...c.languages, e.target.value])}
              aria-label="Add a language"
            >
              <option value="">+ Add language</option>
              {LANGUAGE_SUGGESTIONS.filter((l) => !c.languages.includes(l)).map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <input placeholder="Other…" value={custom} onChange={(e) => setCustom(e.target.value)} style={{ width: 110 }} />
            <button className="small" disabled={!custom.trim()} onClick={() => { onChange([...c.languages, custom.trim()]); setCustom(''); }}>Add</button>
          </>
        )}
      </div>
    </div>
  );
}
