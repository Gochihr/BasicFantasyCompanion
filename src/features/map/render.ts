import type { BattleMap, MapToken } from './model';

const imageCache = new Map<string, HTMLImageElement>();

/** Get (and start loading) an image; calls onLoad once it is ready. */
export function getImage(src: string, onLoad: () => void): HTMLImageElement | null {
  let img = imageCache.get(src);
  if (!img) {
    img = new Image();
    img.onload = onLoad;
    img.src = src;
    imageCache.set(src, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

function hexToRgba(hex: string, alpha: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export interface RenderOptions {
  scale: number;
  selectedId?: string | null;
  onImageLoad: () => void;
  /** Hide UI-only decorations (selection ring) for exports. */
  exporting?: boolean;
}

export function drawMap(ctx: CanvasRenderingContext2D, map: BattleMap, opts: RenderOptions) {
  const { cell } = map;
  const W = map.cols * cell;
  const H = map.rows * cell;
  ctx.save();
  ctx.scale(opts.scale, opts.scale);

  // background
  ctx.fillStyle = map.background;
  ctx.fillRect(0, 0, W, H);
  if (map.backgroundImage) {
    const img = getImage(map.backgroundImage, opts.onImageLoad);
    if (img) ctx.drawImage(img, 0, 0, W, H);
  }

  // painted squares
  for (const [key, color] of Object.entries(map.cells)) {
    const [x, y] = key.split(',').map(Number);
    if (x >= map.cols || y >= map.rows) continue;
    ctx.fillStyle = color;
    ctx.fillRect(x * cell, y * cell, cell, cell);
  }

  // grid
  ctx.strokeStyle = hexToRgba(map.gridColor, map.gridOpacity);
  ctx.lineWidth = 1 / opts.scale;
  ctx.beginPath();
  for (let x = 0; x <= map.cols; x++) {
    ctx.moveTo(x * cell, 0);
    ctx.lineTo(x * cell, H);
  }
  for (let y = 0; y <= map.rows; y++) {
    ctx.moveTo(0, y * cell);
    ctx.lineTo(W, y * cell);
  }
  ctx.stroke();

  // tokens (selected last so it's on top)
  const sorted = [...map.tokens].sort((a, b) => (a.id === opts.selectedId ? 1 : 0) - (b.id === opts.selectedId ? 1 : 0));
  for (const t of sorted) drawToken(ctx, t, cell, opts);
  ctx.restore();
}

function drawToken(ctx: CanvasRenderingContext2D, t: MapToken, cell: number, opts: RenderOptions) {
  const r = (t.size * cell) / 2;
  const cx = t.x * cell + r;
  const cy = t.y * cell + r;
  const border = Math.max(2, r * 0.1);

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
  ctx.fillStyle = t.color;
  ctx.fill();
  ctx.restore();

  const img = t.image ? getImage(t.image, opts.onImageLoad) : null;
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - border, 0, Math.PI * 2);
    ctx.clip();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, cx - r + border, cy - r + border, (r - border) * 2, (r - border) * 2);
    ctx.restore();
  } else {
    // initials
    const words = t.name.replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
    const num = words.length > 1 && /^\d+$/.test(words[words.length - 1]) ? words.pop()! : '';
    const initials = (num ? words[0][0] + num : words.slice(0, 2).map((w) => w[0]).join('')).toUpperCase();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(9, r * 0.75)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || '?', cx, cy + 1);
  }

  // dead / down marker
  if (t.hpMax && (t.hp ?? t.hpMax) <= 0) {
    ctx.strokeStyle = 'rgba(200,0,0,0.9)';
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.6, cy - r * 0.6);
    ctx.lineTo(cx + r * 0.6, cy + r * 0.6);
    ctx.moveTo(cx + r * 0.6, cy - r * 0.6);
    ctx.lineTo(cx - r * 0.6, cy + r * 0.6);
    ctx.stroke();
  }

  if (!opts.exporting && t.id === opts.selectedId) {
    ctx.strokeStyle = '#ffd54a';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // HP bar
  if (t.hpMax) {
    const w = Math.max(cell * 0.8, r * 1.6);
    const pct = Math.max(0, Math.min(1, (t.hp ?? t.hpMax) / t.hpMax));
    const y = cy + r - 4;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(cx - w / 2, y, w, 5);
    ctx.fillStyle = pct > 0.5 ? '#43a047' : pct > 0.25 ? '#f9a825' : '#e53935';
    ctx.fillRect(cx - w / 2, y, w * pct, 5);
  }

  if (t.showName && t.name) {
    ctx.font = `600 ${Math.max(10, Math.min(14, cell * 0.3))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const tw = ctx.measureText(t.name).width;
    const ty = cy + r + 2;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(cx - tw / 2 - 4, ty - 1, tw + 8, Math.max(12, Math.min(16, cell * 0.36)) + 2);
    ctx.fillStyle = '#fff';
    ctx.fillText(t.name, cx, ty);
  }
}

/** Render the whole map to a PNG blob (for Discord / download). */
export async function mapToBlob(map: BattleMap): Promise<Blob> {
  const scale = Math.min(2, 2400 / Math.max(map.cols * map.cell, map.rows * map.cell));
  // Make sure all images are loaded first.
  const srcs = [map.backgroundImage, ...map.tokens.map((t) => t.image)].filter(Boolean) as string[];
  await Promise.all(
    srcs.map(
      (s) =>
        new Promise<void>((resolve) => {
          const img = getImage(s, () => resolve());
          if (img) resolve();
          else setTimeout(resolve, 2000);
        }),
    ),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(map.cols * map.cell * scale);
  canvas.height = Math.round(map.rows * map.cell * scale);
  drawMap(canvas.getContext('2d')!, map, { scale, onImageLoad: () => {}, exporting: true });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not render the map'))), 'image/png'));
}
