import { useEffect, useState } from 'react';
import { CLASS_BY_ID, RACE_BY_ID } from '../../data/rules';
import { pickFile, uid } from '../../lib/db';
import { go } from '../../lib/router';
import { useRolls } from '../../lib/rolls';
import { listCharacters, newCharacter, saveCharacter, type Character } from './model';

export default function CharacterList() {
  const [list, setList] = useState<Character[] | null>(null);
  const { notify } = useRolls();
  useEffect(() => {
    listCharacters().then(setList);
  }, []);

  async function importJson() {
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data.abilities || !data.classId) throw new Error('That file is not a character export.');
      const c: Character = { ...newCharacter(), ...data, id: uid() };
      await saveCharacter(c);
      notify(`Imported ${c.name}.`, 'success');
      setList(await listCharacters());
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  }

  return (
    <div className="page">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Characters</h1>
        <button className="primary right" onClick={() => go('characters', 'new')}>+ New character</button>
        <button onClick={importJson}>Import</button>
      </div>
      {list === null && <p className="muted">Loading…</p>}
      {list?.length === 0 && (
        <div className="panel center" style={{ padding: 40 }}>
          <h2>No characters yet</h2>
          <p className="muted">The builder walks you through the Core Rules character creation steps.</p>
          <button className="primary" onClick={() => go('characters', 'new')}>Create your first character</button>
        </div>
      )}
      <div className="cards">
        {list?.map((c) => (
          <button key={c.id} className="card" onClick={() => go('characters', c.id)}>
            <div className="row">
              {c.portrait ? <img src={c.portrait} alt="" className="token-thumb" style={{ width: 44, height: 44 }} /> : <span style={{ fontSize: 30 }}>🧝</span>}
              <div className="col" style={{ gap: 0 }}>
                <span className="title">{c.name || 'Unnamed'}</span>
                <span className="small muted">
                  Level {c.level} {RACE_BY_ID[c.race]?.name} {CLASS_BY_ID[c.classId]?.name}
                </span>
              </div>
            </div>
            <div className="small muted">
              HP {c.hp}/{c.hpMax} · XP {c.xp.toLocaleString()}
              {c.player ? ` · ${c.player}` : ''}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
