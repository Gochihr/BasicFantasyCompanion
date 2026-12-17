import { dbAll, dbDelete, dbGet, dbPut, uid } from '../../lib/db';

export interface MapToken {
  id: string;
  name: string;
  /** Top-left cell (may be fractional for half-size tokens). */
  x: number;
  y: number;
  /** Diameter in grid squares (0.5, 1, 2, 3...). */
  size: number;
  color: string;
  image?: string;
  showName: boolean;
  hp?: number;
  hpMax?: number;
  /** Link to a character / monster. */
  refId?: string;
  kind?: 'pc' | 'npc' | 'other';
}

export interface BattleMap {
  id: string;
  name: string;
  cols: number;
  rows: number;
  /** Pixel size of one square on screen and in exports. */
  cell: number;
  gridColor: string;
  gridOpacity: number;
  background: string;
  backgroundImage?: string;
  /** Painted squares: "x,y" -> color */
  cells: Record<string, string>;
  tokens: MapToken[];
  /** Feet per square, for the label. */
  feetPerSquare: number;
  updated: number;
}

export function newMap(name = 'Untitled map'): BattleMap {
  return {
    id: uid(),
    name,
    cols: 24,
    rows: 18,
    cell: 40,
    gridColor: '#000000',
    gridOpacity: 0.35,
    background: '#d8cfb8',
    cells: {},
    tokens: [],
    feetPerSquare: 5,
    updated: Date.now(),
  };
}

export const TOKEN_COLORS = ['#c0392b', '#2e86de', '#27ae60', '#8e44ad', '#f39c12', '#16a085', '#7f8c8d', '#d35400', '#2c3e50', '#e84393'];
export const PAINT_COLORS = ['#3b3b3b', '#6b5b45', '#8a8a8a', '#2f6d3a', '#2f5f8a', '#a8432f', '#e0d6bd', '#c9a227'];

export async function listMaps(): Promise<BattleMap[]> {
  return (await dbAll<BattleMap>('maps')).sort((a, b) => b.updated - a.updated);
}

export function saveMap(m: BattleMap) {
  return dbPut('maps', m.id, { ...m, updated: Date.now() });
}

export function deleteMap(id: string) {
  return dbDelete('maps', id);
}

export async function getCurrentMapId(): Promise<string | undefined> {
  return dbGet<string>('kv', 'currentMap');
}

export function setCurrentMapId(id: string) {
  return dbPut('kv', 'currentMap', id);
}

/** Find a free spot near the middle of the map for a new token. */
export function freeSpot(m: BattleMap, size: number): { x: number; y: number } {
  const taken = (x: number, y: number) =>
    m.tokens.some((t) => x < t.x + t.size && x + size > t.x && y < t.y + t.size && y + size > t.y);
  const cx = Math.floor((m.cols - size) / 2);
  const cy = Math.floor((m.rows - size) / 2);
  const candidates: { x: number; y: number; d: number }[] = [];
  for (let y = 0; y + size <= m.rows; y++) {
    for (let x = 0; x + size <= m.cols; x++) candidates.push({ x, y, d: (x - cx) ** 2 + 2 * (y - cy) ** 2 });
  }
  candidates.sort((p, q) => p.d - q.d);
  const hit = candidates.find((c) => !taken(c.x, c.y));
  if (hit) return { x: hit.x, y: hit.y };
  return { x: 0, y: 0 };
}

/** Add tokens to the map currently open in the Battle Map tab (or a new one). */
export async function addTokensToCurrentMap(tokens: Omit<MapToken, 'id' | 'x' | 'y'>[]): Promise<BattleMap> {
  const id = await getCurrentMapId();
  let map = id ? await dbGet<BattleMap>('maps', id) : undefined;
  if (!map) {
    map = newMap('Encounter');
    await setCurrentMapId(map.id);
  }
  for (const t of tokens) {
    const spot = freeSpot(map, t.size);
    map.tokens.push({ ...t, id: uid(), ...spot });
  }
  await saveMap(map);
  window.dispatchEvent(new CustomEvent('bf-map-changed', { detail: map.id }));
  return map;
}
