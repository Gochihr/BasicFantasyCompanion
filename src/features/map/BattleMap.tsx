import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { downloadFile, fileToDataUrl, pickFile, uid } from '../../lib/db';
import { useRolls } from '../../lib/rolls';
import { COLORS, postToDiscord } from '../../lib/discord';
import { ConfirmButton, DiscordButton, NumberInput } from '../../components/common';
import { listCharacters } from '../characters/model';
import { derive } from '../characters/model';
import { addCombatants } from '../initiative/store';
import {
  PAINT_COLORS, TOKEN_COLORS, deleteMap, freeSpot, getCurrentMapId, listMaps, newMap, saveMap, setCurrentMapId,
  type BattleMap as MapData, type MapToken,
} from './model';
import { drawMap, mapToBlob } from './render';

type Tool = 'select' | 'paint' | 'erase' | 'token';
const SIZES = [0.5, 1, 2, 3, 4];

export default function BattleMap() {
  const [map, setMap] = useState<MapData | null>(null);
  const [saved, setSaved] = useState<MapData[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [paint, setPaint] = useState(PAINT_COLORS[0]);
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState('');
  const [tick, setTick] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const painting = useRef<{ x: number; y: number } | null>(null);
  const saveTimer = useRef<number>();
  const { notify } = useRolls();

  const refreshList = () => listMaps().then(setSaved);

  // ---------- load current map
  useEffect(() => {
    (async () => {
      const id = await getCurrentMapId();
      const maps = await listMaps();
      setSaved(maps);
      let m = maps.find((x) => x.id === id) ?? maps[0];
      if (!m) {
        m = newMap('First map');
        await saveMap(m);
        setSaved([m]);
      }
      await setCurrentMapId(m.id);
      setMap(m);
    })();
  }, []);

  // ---------- autosave
  const update = useCallback((fn: (m: MapData) => MapData) => {
    setMap((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      setStatus('Saving…');
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(async () => {
        await saveMap(next);
        setStatus('Saved');
        refreshList();
      }, 400);
      return next;
    });
  }, []);

  const updateToken = (id: string, patch: Partial<MapToken>) => update((m) => ({ ...m, tokens: m.tokens.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));

  // ---------- render
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map) return;
    const dpr = window.devicePixelRatio || 1;
    const w = map.cols * map.cell * zoom;
    const h = map.rows * map.cell * zoom;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawMap(ctx, map, { scale: zoom * dpr, selectedId, onImageLoad: () => setTick((t) => t + 1) });
  }, [map, zoom, selectedId, tick]);

  // ---------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selectedId || (e.target as HTMLElement).closest('input, textarea, select')) return;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (moves[e.key]) {
        e.preventDefault();
        const [dx, dy] = moves[e.key];
        update((m) => ({ ...m, tokens: m.tokens.map((t) => (t.id === selectedId ? { ...t, x: clamp(t.x + dx, 0, m.cols - t.size), y: clamp(t.y + dy, 0, m.rows - t.size) } : t)) }));
      } else if (e.key === 'Delete') {
        update((m) => ({ ...m, tokens: m.tokens.filter((t) => t.id !== selectedId) }));
        setSelectedId(null);
      } else if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, update]);

  if (!map) return <div className="page muted" style={{ padding: 16 }}>Loading map…</div>;

  const selected = map.tokens.find((t) => t.id === selectedId) ?? null;

  function toGrid(e: React.PointerEvent): { gx: number; gy: number } {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { gx: (e.clientX - rect.left) / zoom / map!.cell, gy: (e.clientY - rect.top) / zoom / map!.cell };
  }

  function tokenAt(gx: number, gy: number): MapToken | undefined {
    for (let i = map!.tokens.length - 1; i >= 0; i--) {
      const t = map!.tokens[i];
      const r = t.size / 2;
      if ((gx - (t.x + r)) ** 2 + (gy - (t.y + r)) ** 2 <= r * r) return t;
    }
    return undefined;
  }

  /** Paint (or erase) every square on the line from the last pointer position to this one. */
  function paintAt(gx: number, gy: number) {
    const x1 = Math.floor(gx);
    const y1 = Math.floor(gy);
    const from = painting.current ?? { x: x1, y: y1 };
    const keys: string[] = [];
    const steps = Math.max(Math.abs(x1 - from.x), Math.abs(y1 - from.y), 1);
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(from.x + ((x1 - from.x) * i) / steps);
      const y = Math.round(from.y + ((y1 - from.y) * i) / steps);
      if (x >= 0 && y >= 0 && x < map!.cols && y < map!.rows) keys.push(`${x},${y}`);
    }
    painting.current = { x: x1, y: y1 };
    const changed = keys.filter((k) => (tool === 'paint' ? map!.cells[k] !== paint : !!map!.cells[k]));
    if (!changed.length) return;
    update((m) => {
      const cells = { ...m.cells };
      for (const k of changed) {
        if (tool === 'paint') cells[k] = paint;
        else delete cells[k];
      }
      return { ...m, cells };
    });
  }

  function addToken(partial: Partial<MapToken> = {}, at?: { x: number; y: number }) {
    const size = partial.size ?? 1;
    const spot = at ?? freeSpot(map!, size);
    const t: MapToken = {
      id: uid(),
      name: partial.name ?? `Token ${map!.tokens.length + 1}`,
      size,
      color: partial.color ?? TOKEN_COLORS[map!.tokens.length % TOKEN_COLORS.length],
      showName: true,
      ...partial,
      ...spot,
    };
    update((m) => ({ ...m, tokens: [...m.tokens, t] }));
    setSelectedId(t.id);
    return t;
  }

  function onPointerDown(e: React.PointerEvent) {
    const { gx, gy } = toGrid(e);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (tool === 'paint' || tool === 'erase') {
      painting.current = null;
      paintAt(gx, gy);
      return;
    }
    if (tool === 'token') {
      addToken({}, { x: clamp(Math.floor(gx), 0, map!.cols - 1), y: clamp(Math.floor(gy), 0, map!.rows - 1) });
      setTool('select');
      return;
    }
    const t = tokenAt(gx, gy);
    if (t) {
      setSelectedId(t.id);
      drag.current = { id: t.id, dx: gx - t.x, dy: gy - t.y, moved: false };
    } else setSelectedId(null);
  }

  function onPointerMove(e: React.PointerEvent) {
    const { gx, gy } = toGrid(e);
    if (painting.current) {
      paintAt(gx, gy);
      return;
    }
    const d = drag.current;
    if (!d) return;
    d.moved = true;
    setMap((m) => (m ? { ...m, tokens: m.tokens.map((t) => (t.id === d.id ? { ...t, x: gx - d.dx, y: gy - d.dy } : t)) } : m));
  }

  function onPointerUp() {
    painting.current = null;
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    update((m) => ({
      ...m,
      tokens: m.tokens.map((t) => {
        if (t.id !== d.id) return t;
        const step = t.size < 1 ? 0.5 : 1;
        return { ...t, x: clamp(Math.round(t.x / step) * step, 0, m.cols - t.size), y: clamp(Math.round(t.y / step) * step, 0, m.rows - t.size) };
      }),
    }));
  }

  async function switchTo(m: MapData) {
    await saveMap(map!);
    await setCurrentMapId(m.id);
    setMap(m);
    setSelectedId(null);
    refreshList();
  }

  async function addParty() {
    const chars = await listCharacters();
    if (!chars.length) {
      notify('No characters yet.', 'error');
      return;
    }
    let next = map!;
    for (const c of chars) {
      if (next.tokens.some((t) => t.refId === c.id)) continue;
      const spot = freeSpot(next, 1);
      next = { ...next, tokens: [...next.tokens, { id: uid(), name: c.name, size: 1, color: TOKEN_COLORS[1], image: c.portrait, showName: true, hp: c.hp, hpMax: c.hpMax, refId: c.id, kind: 'pc', ...spot }] };
    }
    update(() => next);
    notify('Party added to the map.', 'success');
  }

  async function addTokensToInitiative() {
    const chars = await listCharacters();
    const byId = new Map(chars.map((c) => [c.id, c]));
    addCombatants(
      map!.tokens.map((t) => {
        const c = t.refId ? byId.get(t.refId) : undefined;
        return { name: t.name, kind: c ? ('pc' as const) : ('npc' as const), bonus: c ? derive(c).initiativeBonus : 0, hp: t.hp, hpMax: t.hpMax, refId: t.refId, tokenId: t.id };
      }),
    );
    notify(`Added ${map!.tokens.length} tokens to initiative.`, 'success');
  }

  return (
    <div className="map-layout">
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className="map-toolbar">
          <button className={tool === 'select' ? 'active' : ''} onClick={() => setTool('select')} title="Select and drag tokens (arrow keys move, Delete removes)">🖐 Move</button>
          <button className={tool === 'token' ? 'active' : ''} onClick={() => setTool('token')} title="Click on the map to place a token">⬤ Place token</button>
          <button className={tool === 'paint' ? 'active' : ''} onClick={() => setTool('paint')} title="Paint squares (walls, water, etc.)">🖌 Paint</button>
          <button className={tool === 'erase' ? 'active' : ''} onClick={() => setTool('erase')} title="Erase painted squares">⌫ Erase</button>
          {(tool === 'paint' || tool === 'erase') &&
            PAINT_COLORS.map((c) => (
              <button key={c} className={`swatch ${paint === c && tool === 'paint' ? 'active' : ''}`} style={{ background: c }} onClick={() => { setPaint(c); setTool('paint'); }} aria-label={`Paint color ${c}`} />
            ))}
          {tool === 'paint' && <input type="color" value={paint} onChange={(e) => setPaint(e.target.value)} aria-label="Custom paint color" />}
          <span className="right" />
          <label className="inline small">
            Zoom
            <input type="range" min={0.3} max={2.5} step={0.1} value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} aria-label="Zoom" />
          </label>
          <button className="small" onClick={() => setZoom(1)}>100%</button>
        </div>
        <div className="map-viewport">
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{ cursor: tool === 'select' ? 'default' : tool === 'token' ? 'copy' : 'crosshair' }}
            aria-label="Battle map"
          />
        </div>
      </div>

      <aside className="map-side">
        <div>
          <div className="row">
            <input value={map.name} onChange={(e) => update((m) => ({ ...m, name: e.target.value }))} className="grow" aria-label="Map name" style={{ fontWeight: 600 }} />
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>{status || 'Changes save automatically.'} · {map.cols}×{map.rows} squares · {map.feetPerSquare}' per square</div>
          <div className="row" style={{ marginTop: 8, gap: 4 }}>
            <DiscordButton
              channel="maps"
              label="Post map"
              send={async () => {
                const blob = await mapToBlob(map);
                await postToDiscord('maps', {
                  embeds: [{ title: map.name, image: { url: 'attachment://map.png' }, color: COLORS.green, footer: { text: `${map.cols}×${map.rows} squares, ${map.feetPerSquare}' each` } }],
                  files: [{ name: 'map.png', blob }],
                });
              }}
            />
            <button className="small" onClick={async () => downloadFile(`${map.name}.png`, await mapToBlob(map))}>PNG</button>
            <button className="small" onClick={addTokensToInitiative} disabled={!map.tokens.length}>⚔ Initiative</button>
          </div>
        </div>

        <details open>
          <summary><strong>Tokens</strong> <span className="muted small">({map.tokens.length})</span></summary>
          <div className="row" style={{ margin: '6px 0', gap: 4 }}>
            <button className="small primary" onClick={() => addToken()}>+ Token</button>
            <button className="small" onClick={addParty}>+ Party</button>
            {map.tokens.length > 0 && <ConfirmButton className="small danger" onConfirm={() => { update((m) => ({ ...m, tokens: [] })); setSelectedId(null); }}>Clear</ConfirmButton>}
          </div>
          <div className="list" style={{ maxHeight: 180 }}>
            {map.tokens.map((t) => (
              <div key={t.id} className={`list-item ${t.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(t.id)}>
                {t.image ? <img src={t.image} alt="" className="token-thumb" /> : <span className="token-thumb" style={{ background: t.color, display: 'inline-block' }} />}
                <span className="grow">{t.name}</span>
                {t.hpMax ? <span className="small muted">{t.hp ?? t.hpMax}/{t.hpMax}</span> : null}
              </div>
            ))}
          </div>
        </details>

        {selected && (
          <div className="panel col" style={{ gap: 6 }}>
            <strong>Selected token</strong>
            <label>Name<input value={selected.name} onChange={(e) => updateToken(selected.id, { name: e.target.value })} /></label>
            <div className="row">
              <label>
                Size (squares)
                <select value={SIZES.includes(selected.size) ? selected.size : 'custom'} onChange={(e) => e.target.value !== 'custom' && updateToken(selected.id, { size: parseFloat(e.target.value) })}>
                  {SIZES.map((s) => <option key={s} value={s}>{s === 0.5 ? '½ (tiny)' : s === 1 ? '1 (medium)' : s === 2 ? '2 (large)' : s === 3 ? '3 (huge)' : '4 (gargantuan)'}</option>)}
                  {!SIZES.includes(selected.size) && <option value="custom">{selected.size}</option>}
                </select>
              </label>
              <label>Custom<input type="number" min={0.25} max={20} step={0.25} value={selected.size} onChange={(e) => updateToken(selected.id, { size: Math.max(0.25, parseFloat(e.target.value) || 1) })} style={{ width: 64 }} /></label>
              <label>Color<input type="color" value={selected.color} onChange={(e) => updateToken(selected.id, { color: e.target.value })} /></label>
            </div>
            <div className="row">
              <button className="small" onClick={async () => { const f = await pickFile('image/*'); if (f) updateToken(selected.id, { image: await fileToDataUrl(f, 256) }); }}>🖼 {selected.image ? 'Change' : 'Set'} image</button>
              {selected.image && <button className="small" onClick={() => updateToken(selected.id, { image: undefined })}>Remove image</button>}
            </div>
            <div className="row">
              <label>HP<NumberInput value={selected.hp ?? 0} width={60} onChange={(n) => updateToken(selected.id, { hp: n })} /></label>
              <label>Max HP<NumberInput value={selected.hpMax ?? 0} min={0} width={60} onChange={(n) => updateToken(selected.id, { hpMax: n || undefined, hp: selected.hp ?? n })} /></label>
              <label className="inline"><input type="checkbox" checked={selected.showName} onChange={(e) => updateToken(selected.id, { showName: e.target.checked })} /> Show name</label>
            </div>
            <div className="row">
              <button className="small" onClick={() => addToken({ ...selected, id: undefined, name: bumpName(selected.name) } as Partial<MapToken>)}>Duplicate</button>
              <button className="small danger" onClick={() => { update((m) => ({ ...m, tokens: m.tokens.filter((t) => t.id !== selected.id) })); setSelectedId(null); }}>Delete</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>Drag to move · arrow keys nudge · Delete removes</p>
          </div>
        )}

        <details>
          <summary><strong>Map settings</strong></summary>
          <div className="col" style={{ marginTop: 6 }}>
            <div className="row">
              <label>Columns<NumberInput value={map.cols} min={2} max={200} onChange={(n) => update((m) => ({ ...m, cols: n }))} /></label>
              <label>Rows<NumberInput value={map.rows} min={2} max={200} onChange={(n) => update((m) => ({ ...m, rows: n }))} /></label>
              <label>Square px<NumberInput value={map.cell} min={16} max={150} onChange={(n) => update((m) => ({ ...m, cell: n }))} /></label>
            </div>
            <div className="row">
              <label>Background<input type="color" value={map.background} onChange={(e) => update((m) => ({ ...m, background: e.target.value }))} /></label>
              <label>Grid<input type="color" value={map.gridColor} onChange={(e) => update((m) => ({ ...m, gridColor: e.target.value }))} /></label>
              <label>Grid opacity<input type="range" min={0} max={1} step={0.05} value={map.gridOpacity} onChange={(e) => update((m) => ({ ...m, gridOpacity: parseFloat(e.target.value) }))} /></label>
              <label>Feet/square<NumberInput value={map.feetPerSquare} min={1} onChange={(n) => update((m) => ({ ...m, feetPerSquare: n }))} /></label>
            </div>
            <div className="row">
              <button className="small" onClick={async () => { const f = await pickFile('image/*'); if (f) { const url = await fileToDataUrl(f, 3000); update((m) => ({ ...m, backgroundImage: url })); } }}>🖼 Background image</button>
              {map.backgroundImage && <button className="small" onClick={() => update((m) => ({ ...m, backgroundImage: undefined }))}>Remove</button>}
              {Object.keys(map.cells).length > 0 && <ConfirmButton className="small danger" onConfirm={() => update((m) => ({ ...m, cells: {} }))}>Clear paint</ConfirmButton>}
            </div>
            <p className="small muted" style={{ margin: 0 }}>A background image is stretched to fit the grid; set columns/rows to match the image's squares.</p>
          </div>
        </details>

        <details open>
          <summary><strong>Saved maps</strong> <span className="muted small">({saved.length})</span></summary>
          <div className="row" style={{ margin: '6px 0', gap: 4 }}>
            <button className="small primary" onClick={async () => { const m = newMap(`Map ${saved.length + 1}`); await saveMap(m); switchTo(m); }}>+ New map</button>
            <button className="small" onClick={async () => { const m = { ...map, id: uid(), name: `${map.name} (copy)` }; await saveMap(m); switchTo(m); notify('Saved a copy.', 'success'); }}>Save as copy</button>
            <button className="small" onClick={() => downloadFile(`${map.name}.map.json`, JSON.stringify(map))}>Export</button>
            <button
              className="small"
              onClick={async () => {
                const f = await pickFile('.json,application/json');
                if (!f) return;
                try {
                  const data = JSON.parse(await f.text()) as MapData;
                  if (!data.cols || !Array.isArray(data.tokens)) throw new Error('Not a map file.');
                  const m = { ...newMap(), ...data, id: uid() };
                  await saveMap(m);
                  switchTo(m);
                  notify(`Imported ${m.name}.`, 'success');
                } catch (e) {
                  notify((e as Error).message, 'error');
                }
              }}
            >
              Import
            </button>
          </div>
          <div className="list" style={{ maxHeight: 200 }}>
            {saved.map((m) => (
              <div key={m.id} className={`list-item ${m.id === map.id ? 'active' : ''}`} onClick={() => m.id !== map.id && switchTo(m)}>
                <span className="grow">{m.name}</span>
                <span className="small muted">{new Date(m.updated).toLocaleDateString()}</span>
                {m.id !== map.id && (
                  <button className="small ghost danger" onClick={async (e) => { e.stopPropagation(); await deleteMap(m.id); refreshList(); }} aria-label={`Delete ${m.name}`}>✕</button>
                )}
              </div>
            ))}
          </div>
        </details>
      </aside>
    </div>
  );
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

function bumpName(name: string) {
  const m = name.match(/^(.*?)(\d+)$/);
  return m ? `${m[1]}${parseInt(m[2], 10) + 1}` : `${name} 2`;
}
