import { uid } from '../../lib/db';
import { createStore } from '../../lib/store';

export interface Combatant {
  id: string;
  name: string;
  kind: 'pc' | 'npc';
  /** Initiative modifier (DEX + racial). */
  bonus: number;
  init: number | null;
  hp?: number;
  hpMax?: number;
  ac?: string;
  /** Character id or monster id this came from. */
  refId?: string;
  /** Token id on the battle map, if linked. */
  tokenId?: string;
  notes?: string;
  down?: boolean;
}

export interface InitiativeState {
  combatants: Combatant[];
  round: number;
  /** Index into the sorted list of whose turn it is. */
  turn: number;
  /** BFRPG rolls fresh initiative every round by default. */
  rerollEachRound: boolean;
}

export const initiativeStore = createStore<InitiativeState>('initiative', {
  combatants: [],
  round: 0,
  turn: 0,
  rerollEachRound: true,
});

export function sortCombatants(list: Combatant[]): Combatant[] {
  return [...list].sort((a, b) => {
    const ai = a.init ?? -99;
    const bi = b.init ?? -99;
    if (bi !== ai) return bi - ai;
    if (b.bonus !== a.bonus) return b.bonus - a.bonus;
    return a.name.localeCompare(b.name);
  });
}

export function addCombatants(items: Omit<Combatant, 'id' | 'init'>[]) {
  initiativeStore.set((s) => ({
    ...s,
    combatants: [...s.combatants, ...items.map((c) => ({ ...c, id: uid(), init: null }))],
  }));
}
