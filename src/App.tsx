import { useState } from 'react';
import { useRoute } from './lib/router';
import { RollLog, Toasts } from './components/common';
import CharacterList from './features/characters/CharacterList';
import Builder from './features/characters/Builder';
import Sheet from './features/characters/Sheet';
import Bestiary from './features/npcs/Bestiary';
import BattleMap from './features/map/BattleMap';
import Initiative from './features/initiative/Initiative';
import Settings from './features/settings/Settings';
import { initiativeStore } from './features/initiative/store';

const NAV = [
  ['characters', 'Characters'],
  ['bestiary', 'Bestiary'],
  ['map', 'Battle Map'],
  ['initiative', 'Initiative'],
  ['settings', 'Settings'],
] as const;

export default function App() {
  const route = useRoute();
  const section = route[0] ?? 'characters';
  const [logOpen, setLogOpen] = useState(() => window.innerWidth > 1100);
  const [init] = initiativeStore.useValue();

  let page;
  if (section === 'characters' && route[1] === 'new') page = <Builder />;
  else if (section === 'characters' && route[1]) page = <Sheet key={route[1]} id={route[1]} />;
  else if (section === 'bestiary') page = <Bestiary selectedId={route[1]} />;
  else if (section === 'map') page = <BattleMap />;
  else if (section === 'initiative') page = <Initiative />;
  else if (section === 'settings') page = <Settings />;
  else page = <CharacterList />;

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">⚔ Basic Fantasy Companion</span>
        <nav className="nav">
          {NAV.map(([id, label]) => (
            <a key={id} href={`#/${id}`} className={section === id ? 'active' : ''}>
              {label}
              {id === 'initiative' && init.round > 0 ? ` · R${init.round}` : ''}
            </a>
          ))}
        </nav>
        <span className="spacer" />
        <button className={logOpen ? 'primary' : ''} onClick={() => setLogOpen((o) => !o)} title="Dice roller and roll history">
          🎲 Dice & log
        </button>
      </header>
      <div className="body">
        <main className={`main ${section === 'map' ? 'full' : ''}`}>{page}</main>
        {logOpen && <RollLog onClose={() => setLogOpen(false)} />}
      </div>
      <Toasts />
    </div>
  );
}
