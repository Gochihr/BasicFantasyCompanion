import { useEffect, useMemo, useState } from 'react';
import {
  blocksToText, deleteCustomMonster, loadMonsters, monsterSaves, parseAppearing, parseDamage, parseHitDice, parseMorale,
  parseStatBlocks, saveCustomMonster, type Monster,
} from '../../data/content';
import { SAVES } from '../../data/rules';
import { expr, roll as rollDice, signed } from '../../lib/dice';
import { downloadFile, pickFile } from '../../lib/db';
import { go } from '../../lib/router';
import { useRolls } from '../../lib/rolls';
import { postToDiscord } from '../../lib/discord';
import { monsterMessage } from '../../lib/formatters';
import { Blocks, ConfirmButton, DiscordButton, Modal, NumberInput } from '../../components/common';
import { addCombatants } from '../initiative/store';
import { TOKEN_COLORS, addTokensToCurrentMap } from '../map/model';

type SourceFilter = 'all' | 'Core Rules' | 'Field Guide Omnibus' | 'custom';

export default function Bestiary({ selectedId }: { selectedId?: string }) {
  const [all, setAll] = useState<Monster[] | null>(null);
  const [q, setQ] = useState('');
  const [source, setSource] = useState<SourceFilter>('all');
  const [editing, setEditing] = useState<Monster | null>(null);
  const [pasting, setPasting] = useState(false);
  const { notify } = useRolls();

  const reload = () => loadMonsters().then(setAll);
  useEffect(() => {
    reload();
  }, []);

  const filtered = useMemo(() => {
    if (!all) return [];
    const needle = q.trim().toLowerCase();
    return all.filter((m) => {
      if (source === 'custom' ? !m.custom : source !== 'all' && m.source !== source) return false;
      if (!needle) return true;
      return m.name.toLowerCase().includes(needle) || m.group.toLowerCase().includes(needle);
    }).sort((a, b) => Number(!!b.custom) - Number(!!a.custom) || a.name.localeCompare(b.name));
  }, [all, q, source]);

  const selected = all?.find((m) => m.id === selectedId) ?? null;

  async function importJson() {
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const list: Monster[] = Array.isArray(data) ? data : [data];
      for (const m of list) {
        if (!m.name || !m.id) throw new Error('Not a monster export file.');
        await saveCustomMonster(m);
      }
      notify(`Imported ${list.length} monster(s).`, 'success');
      reload();
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  }

  return (
    <div className="page" style={{ maxWidth: 1400, height: '100%' }}>
      <div className="split" style={{ height: 'calc(100vh - 110px)' }}>
        <div className="col" style={{ minHeight: 0 }}>
          <div className="row">
            <h1 style={{ margin: 0 }}>Bestiary</h1>
            <span className="muted small right">{all ? `${filtered.length} of ${all.length}` : ''}</span>
          </div>
          <input placeholder="Search monsters…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Search monsters" />
          <div className="row" style={{ gap: 4 }}>
            <select value={source} onChange={(e) => setSource(e.target.value as SourceFilter)} aria-label="Source">
              <option value="all">All sources</option>
              <option value="Core Rules">Core Rules</option>
              <option value="Field Guide Omnibus">Field Guide Omnibus</option>
              <option value="custom">My monsters</option>
            </select>
            <button className="small" onClick={() => setPasting(true)} title="Paste a stat block from a PDF or document">Paste</button>
            <button className="small" onClick={() => setEditing(blankMonster())}>+ New</button>
            <button className="small" onClick={importJson}>Import</button>
          </div>
          <div className="list" style={{ flex: 1 }}>
            {!all && <p className="muted" style={{ padding: 10 }}>Loading the books…</p>}
            {filtered.map((m) => (
              <div key={m.id} className={`list-item ${m.id === selectedId ? 'active' : ''}`} onClick={() => go('bestiary', m.id)}>
                <span className="grow">{m.name}</span>
                <span className="muted small">HD {m.hd.split(/\s/)[0]}</span>
                <span className="tag" title={m.source}>{m.custom ? 'Mine' : m.source === 'Core Rules' ? 'Core' : 'FGO'}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ overflow: 'auto' }}>
          {selected ? (
            <StatBlock
              m={selected}
              onEdit={() => setEditing({ ...selected, ...(selected.custom ? {} : { id: `custom-${Date.now().toString(36)}`, name: `${selected.name} (copy)`, source: 'Custom' }) })}
              onDelete={async () => {
                await deleteCustomMonster(selected.id);
                go('bestiary');
                reload();
              }}
            />
          ) : (
            <div className="panel muted">
              <h2>Monster & NPC stat blocks</h2>
              <p>
                Pick a creature on the left. Stat blocks come from the Basic Fantasy Core Rules and the Field Guide Omnibus. Click any number to roll it,
                add creatures to initiative or the battle map, or post them to Discord.
              </p>
              <p>Use <strong>Paste</strong> to turn a stat block copied from any Basic Fantasy PDF into a monster, or <strong>+ New</strong> to make your own NPC.</p>
            </div>
          )}
        </div>
      </div>
      {editing && (
        <MonsterEditor
          m={editing}
          onClose={() => setEditing(null)}
          onSave={async (m) => {
            await saveCustomMonster(m);
            setEditing(null);
            await reload();
            go('bestiary', m.id);
            notify(`Saved ${m.name}.`, 'success');
          }}
        />
      )}
      {pasting && (
        <PasteModal
          onClose={() => setPasting(false)}
          onImport={async (list) => {
            for (const m of list) await saveCustomMonster(m);
            setPasting(false);
            await reload();
            if (list[0]) go('bestiary', list[0].id);
            notify(`Added ${list.length} monster(s).`, 'success');
          }}
        />
      )}
    </div>
  );
}

function blankMonster(): Monster {
  return {
    id: `custom-${Date.now().toString(36)}`,
    name: '',
    source: 'Custom',
    group: '',
    ac: '11',
    hd: '1',
    attacks: '1 weapon',
    damage: '1d6 or by weapon',
    movement: "40'",
    appearing: '1',
    saveAs: 'Fighter: 1',
    morale: '7',
    treasure: 'None',
    xp: '25',
    description: [],
    custom: true,
  };
}

export function StatBlock({ m, onEdit, onDelete }: { m: Monster; onEdit?: () => void; onDelete?: () => void }) {
  const { roll, notify } = useRolls();
  const hd = parseHitDice(m.hd);
  const dmg = parseDamage(m.damage);
  const appearing = parseAppearing(m.appearing);
  const morale = parseMorale(m.morale);
  const saves = monsterSaves(m.saveAs);
  const [count, setCount] = useState(1);
  const [withDesc, setWithDesc] = useState(true);
  const r = (e: string, label: string, opts = {}) => roll(e, `${m.name}: ${label}`, { who: m.name, ...opts });
  const acNum = parseInt(m.ac, 10);

  function makeGroup() {
    return Array.from({ length: count }, (_, i) => {
      const hp = Math.max(1, rollDice(hd.hp).total);
      return { name: count > 1 ? `${m.name} ${i + 1}` : m.name, hp };
    });
  }

  return (
    <div className="panel statblock">
      <div className="row">
        <h2 className="name">{m.name}</h2>
        <span className="tag">{m.source}</span>
        <div className="right row">
          {onEdit && <button className="small" onClick={onEdit}>{m.custom ? '✎ Edit' : 'Copy & edit'}</button>}
          {m.custom && onDelete && <ConfirmButton onConfirm={onDelete} className="small danger">Delete</ConfirmButton>}
          <button className="small" onClick={() => downloadFile(`${m.name}.json`, JSON.stringify(m, null, 2))}>Export</button>
        </div>
      </div>
      <dl>
        <dt>Armor Class</dt><dd>{m.ac}</dd>
        <dt>Hit Dice</dt>
        <dd>
          {m.hd}{' '}
          <button className="small" onClick={() => r(hd.hp, 'hit points', { note: 'Minimum 1' })}>🎲 HP {hd.hp}</button>
        </dd>
        <dt>No. of Attacks</dt><dd>{m.attacks}</dd>
        <dt>Damage</dt>
        <dd>
          {m.damage}{' '}
          {dmg.map((x, i) => (
            <button key={i} className="small" style={{ marginRight: 4 }} onClick={() => r(x.expr, `${x.label} damage`)}>
              🎲 {x.expr} {x.label !== 'damage' ? x.label : ''}
            </button>
          ))}
        </dd>
        <dt>Movement</dt><dd>{m.movement}</dd>
        <dt>No. Appearing</dt>
        <dd>
          {m.appearing}{' '}
          {appearing.map((x, i) => (
            <button key={i} className="small" style={{ marginRight: 4 }} onClick={() => r(x.expr, `number appearing (${x.label})`)}>
              🎲 {x.label}
            </button>
          ))}
        </dd>
        <dt>Save As</dt><dd>{m.saveAs}</dd>
        <dt>Morale</dt>
        <dd>
          {m.morale}{' '}
          {morale !== null && (
            <button className="small" onClick={() => r('2d6', 'morale check', { target: { value: morale, mode: 'lte' } })}>🎲 Morale check</button>
          )}
        </dd>
        <dt>Treasure Type</dt><dd>{m.treasure}</dd>
        <dt>XP</dt><dd>{m.xp}</dd>
      </dl>

      <div className="row" style={{ marginBottom: 10 }}>
        <button className="primary" onClick={() => r(expr('1d20', hd.attackBonus), 'attack')}>🎲 Attack {signed(hd.attackBonus)}</button>
        {!Number.isNaN(acNum) && <span className="muted small">PCs hit it with d20 + attack bonus ≥ {acNum}</span>}
        <button className="small" onClick={() => r('1d6', 'initiative')}>🎲 Initiative 1d6</button>
      </div>

      {saves && (
        <div style={{ marginBottom: 10 }}>
          <div className="small muted">Saving throws ({saves.label}) — click to roll</div>
          <div className="row" style={{ gap: 4 }}>
            {SAVES.map((s) => (
              <button key={s.id} className="small" onClick={() => r('1d20', `save vs. ${s.name}`, { target: { value: saves.saves[s.id], mode: 'gte', naturals: true } })}>
                {s.name} {saves.saves[s.id]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="row panel" style={{ background: 'var(--panel-2)' }}>
        <label className="inline">How many <NumberInput value={count} min={1} max={50} width={56} onChange={setCount} label="How many" /></label>
        <button
          onClick={() => {
            const group = makeGroup();
            addCombatants(group.map((g) => ({ name: g.name, kind: 'npc' as const, bonus: 0, hp: g.hp, hpMax: g.hp, ac: m.ac, refId: m.id })));
            notify(`Added ${count} ${m.name} to initiative (HP rolled).`, 'success');
          }}
        >
          ⚔ Add to initiative
        </button>
        <button
          onClick={async () => {
            const group = makeGroup();
            const color = TOKEN_COLORS[0];
            const map = await addTokensToCurrentMap(group.map((g) => ({ name: g.name, size: sizeGuess(m), color, showName: true, hp: g.hp, hpMax: g.hp, refId: m.id, kind: 'npc' as const })));
            notify(`Added ${count} token(s) to “${map.name}”.`, 'success');
          }}
        >
          ⬤ Add to battle map
        </button>
        <span className="right" />
        <label className="inline small"><input type="checkbox" checked={withDesc} onChange={(e) => setWithDesc(e.target.checked)} /> include description</label>
        <DiscordButton channel="npcs" label="Post stat block" send={() => postToDiscord('npcs', monsterMessage(m, withDesc))} />
      </div>

      {m.familyText && <div style={{ marginTop: 12 }}><Blocks blocks={m.familyText} /></div>}
      <div style={{ marginTop: 12 }}><Blocks blocks={m.description} /></div>
      {!m.custom && <p className="small muted">From the Basic Fantasy RPG {m.source}, © Chris Gonnerman and contributors, CC BY-SA 4.0.</p>}
    </div>
  );
}

/** Token size guess from the description (Large creatures → 2 squares, Huge → 3). */
function sizeGuess(m: Monster): number {
  const text = blocksToText(m.description, 600).toLowerCase();
  const hd = parseHitDice(m.hd).count;
  if (/\b(dragon|giant|elephant|titan|colossal)\b/.test(m.name.toLowerCase()) || hd >= 10) return 2;
  if (/\bhuge\b/.test(text)) return 3;
  return 1;
}

const FIELDS: [keyof Monster, string][] = [
  ['ac', 'Armor Class'],
  ['hd', 'Hit Dice'],
  ['attacks', 'No. of Attacks'],
  ['damage', 'Damage'],
  ['movement', 'Movement'],
  ['appearing', 'No. Appearing'],
  ['saveAs', 'Save As'],
  ['morale', 'Morale'],
  ['treasure', 'Treasure Type'],
  ['xp', 'XP'],
];

function MonsterEditor({ m, onClose, onSave }: { m: Monster; onClose: () => void; onSave: (m: Monster) => void }) {
  const [draft, setDraft] = useState<Monster>(m);
  const [desc, setDesc] = useState(blocksToText(m.description, 100000));
  return (
    <Modal title={m.name ? `Edit ${m.name}` : 'New monster / NPC'} onClose={onClose} wide>
      <div className="grid two">
        <div className="col">
          <label>Name<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value, group: e.target.value })} autoFocus /></label>
          {FIELDS.map(([k, label]) => (
            <label key={k}>
              {label}
              <input value={String(draft[k] ?? '')} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="col">
          <label style={{ flex: 1 }}>
            Description
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} style={{ minHeight: 380 }} />
          </label>
          <p className="small muted">Hit Dice like “3+1”, “1-1”, “½ (1d4 hp)” or “11** (+9)” all work; damage like “1d4 claw, 1d6 bite” gets a roll button per attack.</p>
        </div>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={onClose}>Cancel</button>
        <button
          className="primary right"
          disabled={!draft.name.trim()}
          onClick={() => onSave({ ...draft, custom: true, description: desc.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).map((text) => ({ type: 'p' as const, text })) })}
        >
          Save monster
        </button>
      </div>
    </Modal>
  );
}

function PasteModal({ onClose, onImport }: { onClose: () => void; onImport: (list: Monster[]) => void }) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseStatBlocks(text), [text]);
  return (
    <Modal title="Paste stat blocks" onClose={onClose} wide>
      <p className="small muted">
        Copy one or more stat blocks from a Basic Fantasy PDF or document and paste them below. The line above “Armor Class” is used as the name and any text
        after “XP” becomes the description.
      </p>
      <div className="grid two">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ minHeight: 320, fontFamily: 'monospace', fontSize: 12 }}
          placeholder={'Goblin\nArmor Class: 14 (11)\nHit Dice: 1-1\nNo. of Attacks: 1 weapon\nDamage: 1d6 or by weapon\nMovement: 20\' Unarmored 30\'\nNo. Appearing: 2d4, Wild 6d10, Lair 6d10\nSave As: Fighter: 1\nMorale: 7\nTreasure Type: R each; C in lair\nXP: 10\nGoblins are small, wicked humanoids…'}
          autoFocus
        />
        <div style={{ maxHeight: 360, overflow: 'auto' }}>
          {!parsed.length && <p className="muted">Nothing recognized yet.</p>}
          {parsed.map((m) => (
            <div key={m.id} className="panel" style={{ marginBottom: 8 }}>
              <strong>{m.name}</strong>
              <div className="small muted">AC {m.ac || '?'} · HD {m.hd || '?'} · {m.attacks} · {m.damage} · XP {m.xp}</div>
              <div className="small">{blocksToText(m.description, 140)}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={onClose}>Cancel</button>
        <button className="primary right" disabled={!parsed.length} onClick={() => onImport(parsed)}>
          Add {parsed.length || ''} monster{parsed.length === 1 ? '' : 's'}
        </button>
      </div>
    </Modal>
  );
}
