import { useState } from 'react';
import { roll as rollDice, signed } from '../../lib/dice';
import { useRolls } from '../../lib/rolls';
import { postToDiscord } from '../../lib/discord';
import { initiativeMessage } from '../../lib/formatters';
import { ConfirmButton, DiscordButton, NumberInput, useWebhook } from '../../components/common';
import { derive, listCharacters } from '../characters/model';
import { addCombatants, initiativeStore, sortCombatants, type Combatant, type InitiativeState } from './store';
import { createStore } from '../../lib/store';

const prefs = createStore('initiativePrefs', { autoPostRounds: false });

export default function Initiative() {
  const [state, setState] = initiativeStore.useValue();
  const [pref, setPref] = prefs.useValue();
  const hook = useWebhook('initiative');
  const { notify } = useRolls();
  const [name, setName] = useState('');
  const [bonus, setBonus] = useState(0);
  const [hp, setHp] = useState(0);

  const sorted = sortCombatants(state.combatants);
  const set = (fn: (s: InitiativeState) => InitiativeState) => setState(fn);
  const patch = (id: string, p: Partial<Combatant>) => set((s) => ({ ...s, combatants: s.combatants.map((c) => (c.id === id ? { ...c, ...p } : c)) }));

  function rollAll(s: InitiativeState): InitiativeState {
    return { ...s, combatants: s.combatants.map((c) => ({ ...c, init: rollDice('1d6').total + c.bonus })) };
  }

  async function post(s: InitiativeState) {
    try {
      await postToDiscord('initiative', initiativeMessage(s));
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  }

  function startCombat() {
    const next = { ...rollAll(state), round: 1, turn: 0 };
    setState(next);
    if (pref.autoPostRounds && hook) post(next);
  }

  function nextTurn() {
    const living = sorted;
    let turn = state.turn + 1;
    // skip combatants that are down
    while (turn < living.length && living[turn].down) turn++;
    if (turn >= living.length) {
      let next: InitiativeState = { ...state, round: state.round + 1, turn: 0 };
      if (state.rerollEachRound) next = rollAll(next);
      const first = sortCombatants(next.combatants).findIndex((c) => !c.down);
      next.turn = Math.max(0, first);
      setState(next);
      notify(`Round ${next.round}${state.rerollEachRound ? ' — initiative rerolled' : ''}.`, 'info');
      if (pref.autoPostRounds && hook) post(next);
    } else setState({ ...state, turn });
  }

  async function addParty() {
    const chars = await listCharacters();
    const existing = new Set(state.combatants.map((c) => c.refId));
    const toAdd = chars.filter((c) => !existing.has(c.id));
    addCombatants(toAdd.map((c) => ({ name: c.name, kind: 'pc' as const, bonus: derive(c).initiativeBonus, hp: c.hp, hpMax: c.hpMax, ac: String(derive(c).ac), refId: c.id })));
    notify(toAdd.length ? `Added ${toAdd.length} character(s).` : 'Everyone is already here.', 'info');
  }

  const current = state.round > 0 ? sorted[state.turn] : null;

  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Initiative</h1>
        {state.round > 0 && <span className="tag accent">Round {state.round}</span>}
        <span className="right" />
        <DiscordButton channel="initiative" label="Post order" send={() => postToDiscord('initiative', initiativeMessage(state))} />
      </div>
      <p className="muted small">
        Basic Fantasy: each combatant rolls 1d6 + DEX bonus (Halflings +1) every round; highest goes first and ties act at the same time.
      </p>

      <div className="panel">
        <div className="row" style={{ marginBottom: 8 }}>
          {state.round === 0 ? (
            <button className="primary" disabled={!state.combatants.length} onClick={startCombat}>⚔ Roll & start combat</button>
          ) : (
            <>
              <button className="primary" onClick={nextTurn}>Next turn ▶</button>
              <button onClick={() => setState(rollAll(state))}>🎲 Reroll all</button>
              <button onClick={() => setState({ ...state, round: 0, turn: 0, combatants: state.combatants.map((c) => ({ ...c, init: null })) })}>End combat</button>
            </>
          )}
          <span className="right" />
          <label className="inline small"><input type="checkbox" checked={state.rerollEachRound} onChange={(e) => setState({ ...state, rerollEachRound: e.target.checked })} /> Reroll each round</label>
          <label className="inline small" title={hook ? '' : 'Set an initiative webhook in Settings'}>
            <input type="checkbox" disabled={!hook} checked={pref.autoPostRounds && hook} onChange={(e) => setPref({ autoPostRounds: e.target.checked })} /> Post each round to Discord
          </label>
        </div>
        {current && <p>Acting now: <strong>{current.name}</strong> (initiative {current.init})</p>}

        {!sorted.length && <p className="muted">No combatants. Add the party, add monsters from the Bestiary, or send tokens from the Battle Map.</p>}
        {sorted.map((c, i) => (
          <div key={c.id} className={`init-row ${state.round > 0 && i === state.turn ? 'current' : ''} ${c.down ? 'down' : ''}`}>
            <div className="score">{c.init ?? '–'}</div>
            <div>
              <div><strong>{c.name}</strong> <span className="tag">{c.kind === 'pc' ? 'PC' : 'NPC'}</span> {c.ac && <span className="muted small">AC {c.ac}</span>}</div>
              <div className="muted small">1d6{c.bonus ? signed(c.bonus) : ''}</div>
            </div>
            <NumberInput value={c.init ?? 0} width={60} label={`Initiative for ${c.name}`} onChange={(n) => patch(c.id, { init: n })} />
            <div className="row" style={{ gap: 4 }}>
              {c.hpMax ? (
                <>
                  <NumberInput value={c.hp ?? c.hpMax} width={56} label={`HP for ${c.name}`} onChange={(n) => patch(c.id, { hp: n, down: n <= 0 ? true : c.down && n > 0 ? false : c.down })} />
                  <span className="small muted">/{c.hpMax}</span>
                </>
              ) : (
                <span className="muted small">—</span>
              )}
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button className="small" onClick={() => patch(c.id, { init: rollDice('1d6').total + c.bonus })} title="Reroll">🎲</button>
              <button className="small" onClick={() => patch(c.id, { down: !c.down })} title={c.down ? 'Mark as up' : 'Mark as down / dead'}>{c.down ? '↺' : '☠'}</button>
              <button className="small ghost danger" onClick={() => set((s) => ({ ...s, combatants: s.combatants.filter((x) => x.id !== c.id) }))} aria-label={`Remove ${c.name}`}>✕</button>
            </div>
          </div>
        ))}
      </div>

      <div className="panel">
        <h3>Add combatants</h3>
        <div className="row">
          <button onClick={addParty}>+ All characters</button>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              addCombatants([{ name: name.trim(), kind: 'npc', bonus, hp: hp || undefined, hpMax: hp || undefined }]);
              setName('');
            }}
          >
            <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Combatant name" />
            <label className="inline small">Init bonus <NumberInput value={bonus} width={50} onChange={setBonus} /></label>
            <label className="inline small">HP <NumberInput value={hp} width={56} min={0} onChange={setHp} /></label>
            <button type="submit" disabled={!name.trim()}>Add</button>
          </form>
          <span className="right" />
          {state.combatants.length > 0 && <ConfirmButton onConfirm={() => setState({ ...state, combatants: [], round: 0, turn: 0 })}>Clear all</ConfirmButton>}
        </div>
      </div>
    </div>
  );
}
