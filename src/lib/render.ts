/**
 * Draws a document onto a canvas: background colour, photo mosaic, then every layer in its own
 * coordinate system (centred on its position, rotated, scaled). The same code draws the editor
 * preview and the exported file, so what you see is what you get.
 */
import { series, seriesLabel, track, SERIES, type Activity, type Series, type SeriesKey, type Track } from './activity.ts';
import { t } from './i18n.ts';
import { FONTS, fontCss, labelCss, SYSTEM } from './fonts.ts';
import { getImage, processedImage } from './images.ts';
import type { Cell, ChartLayer, Doc, ImageLayer, Layer, RouteLayer, StatsLayer, TextLayer } from './model.ts';
import { cellRects, type Rect } from './mosaic.ts';
import { statLabel, statValue } from './stats.ts';
import { SYMBOLS, type SymbolId } from './symbols.ts';
import { rgba } from './util.ts';

export interface Size {
  w: number;
  h: number;
}

export interface RenderOptions {
  /** draw background colour and photos; false gives the layers alone on transparency */
  background: boolean;
  /** editor: placeholders for empty photo cells and for layers without data */
  preview: boolean;
  /** the background already drawn at this size (`renderBackground`), drawn instead of it */
  backdrop?: CanvasImageSource | null;
}

/** Draws the document; returns each layer's size (units, centred on its position) for editing. */
export function renderDoc(ctx: CanvasRenderingContext2D, W: number, H: number, doc: Doc, activity: Activity | null, opts: RenderOptions): Map<string, Size> {
  const u = Math.min(W, H) / 1080;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingQuality = 'high';
  if (opts.background) {
    if (opts.backdrop) ctx.drawImage(opts.backdrop, 0, 0);
    else drawBackground(ctx, W, H, doc, u, opts.preview);
  }
  const boxes = new Map<string, Size>();
  for (const layer of doc.layers) {
    if (layer.hidden) continue;
    ctx.save();
    ctx.translate(layer.x * W, layer.y * H);
    ctx.rotate((layer.rot * Math.PI) / 180);
    const k = u * layer.scale;
    ctx.scale(k, k);
    ctx.globalAlpha = layer.opacity;
    if (layer.shadow) {
      // shadows are not scaled by the transform
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 14 * k;
      ctx.shadowOffsetY = 2 * k;
    }
    boxes.set(layer.id, drawLayer(ctx, layer, activity, opts));
    ctx.restore();
  }
  ctx.restore();
  return boxes;
}

/**
 * Only the background (colour, photos, dim). The editor keeps it in a canvas of its own, so
 * moving a layer does not scale the photos down again for every frame.
 */
export function renderBackground(ctx: CanvasRenderingContext2D, W: number, H: number, doc: Doc, preview: boolean): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingQuality = 'high';
  drawBackground(ctx, W, H, doc, Math.min(W, H) / 1080, preview);
  ctx.restore();
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** A layer's size in units at scale 1, without drawing it anywhere visible. */
export function measureLayer(layer: Layer, activity: Activity | null): Size {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.save();
  const size = drawLayer(measureCtx, layer, activity, { background: false, preview: false });
  measureCtx.restore();
  return size;
}

function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer, a: Activity | null, opts: RenderOptions): Size {
  switch (layer.type) {
    case 'image':
      return drawImageLayer(ctx, layer, opts);
    case 'route':
      return drawRoute(ctx, layer, a, opts);
    case 'stats':
      return drawStats(ctx, layer, a, opts);
    case 'chart':
      return drawChart(ctx, layer, a, opts);
    case 'text':
      return drawText(ctx, layer, opts);
  }
}

// ---- Background ---------------------------------------------------------------------------------

/** Where a photo goes in its cell: covering it, zoomed and moved as the cell says. */
export function coverPlacement(img: { w: number; h: number }, r: Rect, cell: Cell): Rect & { overflowX: number; overflowY: number } {
  const s = Math.max(r.w / img.w, r.h / img.h) * Math.max(1, cell.zoom);
  const w = img.w * s;
  const h = img.h * s;
  const overflowX = w - r.w;
  const overflowY = h - r.h;
  return { x: r.x - overflowX / 2 + (cell.px * overflowX) / 2, y: r.y - overflowY / 2 + (cell.py * overflowY) / 2, w, h, overflowX, overflowY };
}

function drawBackground(ctx: CanvasRenderingContext2D, W: number, H: number, doc: Doc, u: number, preview: boolean): void {
  const bg = doc.background;
  if (!bg.transparent) {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, W, H);
  }
  const rects = cellRects(bg.mosaic, bg.split, W, H, bg.gap * u);
  rects.forEach((r, i) => {
    const cell = bg.cells[i];
    const img = cell?.photo ? getImage(cell.photo) : undefined;
    if (img && cell) {
      const p = coverPlacement(img, r, cell);
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      ctx.drawImage(img.bitmap, p.x, p.y, p.w, p.h);
      ctx.restore();
    } else if (preview) {
      ctx.save();
      ctx.fillStyle = 'rgba(128, 128, 128, 0.18)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = 'rgba(160, 160, 160, 0.7)';
      ctx.setLineDash([10 * u, 8 * u]);
      ctx.lineWidth = 3 * u;
      ctx.strokeRect(r.x + 6 * u, r.y + 6 * u, r.w - 12 * u, r.h - 12 * u);
      ctx.fillStyle = 'rgba(200, 200, 200, 0.95)';
      ctx.font = `600 ${Math.max(10, Math.min(r.w, r.h) * 0.09)}px ${SYSTEM}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rects.length > 1 ? t.phPhotoN(i + 1) : t.phPhoto, r.x + r.w / 2, r.y + r.h / 2);
      ctx.restore();
    }
  });
  if (bg.dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${bg.dim})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/** Dashed box with a note, for layers that have nothing to show (editor only). */
function placeholder(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, preview: boolean): Size {
  if (preview) {
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 34px ${SYSTEM}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0, w - 20);
    ctx.restore();
  }
  return { w, h };
}

// ---- Layers ------------------------------------------------------------------------------------

/** Images are 1000 units on their longer side at scale 1. */
function drawImageLayer(ctx: CanvasRenderingContext2D, l: ImageLayer, opts: RenderOptions): Size {
  const p = processedImage(l);
  if (!p) return placeholder(ctx, 600, 400, t.phImageMissing, opts.preview);
  const f = 1000 / Math.max(p.w, p.h);
  const w = p.w * f;
  const h = p.h * f;
  ctx.drawImage(p.src, -w / 2, -h / 2, w, h);
  return { w, h };
}

const tracks = new WeakMap<Activity, Track | null>();
const cachedTrack = (a: Activity) => {
  if (!tracks.has(a)) tracks.set(a, track(a));
  return tracks.get(a) ?? null;
};

/** The route fits 800 × 800 units at scale 1; the line keeps its width when the layer is scaled. */
function drawRoute(ctx: CanvasRenderingContext2D, l: RouteLayer, a: Activity | null, opts: RenderOptions): Size {
  const tr = a ? cachedTrack(a) : null;
  if (!tr) return placeholder(ctx, 600, 400, a ? t.phNoGps : t.phRouteNeedsActivity, opts.preview);
  const S = 800;
  const [w, h] = tr.aspect >= 1 ? [S, S / tr.aspect] : [S * tr.aspect, S];
  const path = new Path2D();
  for (let i = 0; i < tr.pts.length; i += 2) {
    const x = -w / 2 + tr.pts[i]! * w;
    const y = -h / 2 + tr.pts[i + 1]! * h;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  const width = l.width / Math.max(l.scale, 0.01);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (l.outline) {
    ctx.strokeStyle = l.outline;
    ctx.lineWidth = width * 2;
    ctx.stroke(path);
    ctx.shadowColor = 'transparent';
  }
  ctx.strokeStyle = l.color;
  ctx.lineWidth = width;
  ctx.stroke(path);
  if (l.markers) {
    const dot = (i: number, fill: string, ring: string) => {
      ctx.beginPath();
      ctx.arc(-w / 2 + tr.pts[i]! * w, -h / 2 + tr.pts[i + 1]! * h, width * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = width * 0.6;
      ctx.strokeStyle = ring;
      ctx.stroke();
    };
    dot(0, '#ffffff', l.color);
    dot(tr.pts.length - 2, l.color, '#ffffff');
  }
  const pad = l.outline ? width * 2 : width * (l.markers ? 3 : 1);
  return { w: w + pad, h: h + pad };
}

function drawStats(ctx: CanvasRenderingContext2D, l: StatsLayer, a: Activity | null, opts: RenderOptions): Size {
  const font = FONTS[l.font];
  const items = l.fields.map((f) => ({
    label: f.label.trim() || (f.key === 'custom' ? '' : statLabel(f.key)),
    value: f.value.trim() || statValue(f.key, a) || '–',
  }));
  if (!items.length) return placeholder(ctx, 500, 160, t.phNoStats, opts.preview);
  const vs = l.size;
  const ls = vs * 0.4;
  const valueFont = fontCss(l.font, vs);
  const labelFont = labelCss(ls);
  const shown = (t: string) => (font.upper ? t.toUpperCase() : t);
  const cols = Math.max(1, Math.min(l.columns, items.length));
  const rows = Math.ceil(items.length / cols);
  ctx.font = valueFont;
  const valueW = items.map((it) => ctx.measureText(shown(it.value)).width);
  ctx.font = labelFont;
  const labelW = items.map((it) => (l.labels ? ctx.measureText(it.label).width : 0));
  const colW = Array.from({ length: cols }, (_, c) => {
    let m = 0;
    for (let i = c; i < items.length; i += cols) m = Math.max(m, valueW[i]!, labelW[i]!);
    return m;
  });
  const gapX = vs * 0.75;
  const labelH = l.labels ? ls * 1.55 : 0;
  const valueH = vs * 0.74;
  const gapY = vs * 0.55 * l.spacing;
  const rowH = labelH + valueH;
  const w = colW.reduce((s, c) => s + c, 0) + (cols - 1) * gapX;
  const h = rows * rowH + (rows - 1) * gapY;
  ctx.fillStyle = l.color;
  ctx.textBaseline = 'alphabetic';
  items.forEach((it, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    let left = -w / 2;
    for (let k = 0; k < c; k++) left += colW[k]! + gapX;
    const width = colW[c]!;
    const top = -h / 2 + r * (rowH + gapY);
    const x = l.align === 'center' ? left + width / 2 : l.align === 'right' ? left + width : left;
    ctx.textAlign = l.align;
    if (l.labels && it.label) {
      ctx.font = labelFont;
      ctx.fillText(it.label, x, top + ls * 1.05);
    }
    ctx.font = valueFont;
    ctx.fillText(shown(it.value), x, top + labelH + valueH);
  });
  ctx.textAlign = 'left';
  return { w, h };
}

const seriesCache = new WeakMap<Activity, Map<string, Series | null>>();
function cachedSeries(a: Activity, key: SeriesKey, axis: 'dist' | 'time'): Series | null {
  let m = seriesCache.get(a);
  if (!m) seriesCache.set(a, (m = new Map()));
  const k = `${key}|${axis}`;
  if (!m.has(k)) m.set(k, series(a, key, axis));
  return m.get(k) ?? null;
}

function drawChart(ctx: CanvasRenderingContext2D, l: ChartLayer, a: Activity | null, opts: RenderOptions): Size {
  const w = l.w;
  const h = l.h;
  const data = a ? cachedSeries(a, l.series, l.axis) : null;
  if (!data) return placeholder(ctx, w, h, a ? t.phNoData(seriesLabel(l.series)) : t.phChartNeedsActivity, opts.preview);
  const depth = l.series === 'depth';
  const room = l.marker ? 60 : 0;
  const top = -h / 2 + (depth ? 0 : room);
  const bottom = h / 2 - (depth ? room : 0);
  const ph = Math.max(10, bottom - top);
  const span = data.max - data.min || 1;
  const lo = depth ? 0 : data.min - span * 0.12;
  const hi = depth ? data.max * 1.03 || 1 : data.max;
  const X = (x: number) => -w / 2 + x * w;
  const Y = (v: number) => (depth ? top + ((v - lo) / (hi - lo)) * ph : bottom - ((v - lo) / (hi - lo || 1)) * ph);
  const line = new Path2D();
  data.x.forEach((x, i) => (i ? line.lineTo(X(x), Y(data.y[i]!)) : line.moveTo(X(x), Y(data.y[i]!))));
  if (l.fill) {
    const base = depth ? top : bottom;
    const area = new Path2D(line);
    area.lineTo(X(1), base);
    area.lineTo(X(0), base);
    area.closePath();
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, rgba(l.color, 0.6));
    g.addColorStop(1, rgba(l.color, 0.06));
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = g;
    ctx.fill(area);
    ctx.restore();
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = l.color;
  ctx.lineWidth = l.line;
  ctx.stroke(line);
  if (l.marker) {
    const px = X(data.peakX);
    const py = Y(data.peak);
    ctx.fillStyle = l.text;
    ctx.beginPath();
    ctx.arc(px, py, l.line * 1.2 + 4, 0, Math.PI * 2);
    ctx.fill();
    const label = SERIES[l.series].format(data.peak);
    ctx.font = labelCss(38);
    const tw = ctx.measureText(label).width;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const tx = Math.min(Math.max(px, -w / 2 + tw / 2), w / 2 - tw / 2);
    ctx.fillText(label, tx, depth ? py + 52 : py - 22);
    ctx.textAlign = 'left';
  }
  return { w, h };
}

const glyphPaths = new Map<SymbolId, { stroke: Path2D | null; fill: Path2D | null }>();
function glyphPath(id: SymbolId) {
  let p = glyphPaths.get(id);
  if (!p) {
    const g = SYMBOLS[id];
    p = { stroke: g.stroke ? new Path2D(g.stroke) : null, fill: g.fill ? new Path2D(g.fill) : null };
    glyphPaths.set(id, p);
  }
  return p;
}

/** Draws a symbol `h` high with the top left of its box at x, y. */
function drawSymbol(ctx: CanvasRenderingContext2D, id: SymbolId, x: number, y: number, h: number): void {
  const g = SYMBOLS[id];
  const p = glyphPath(id);
  const s = h / (g.box[3] - g.box[1]);
  ctx.save();
  ctx.translate(x - g.box[0] * s, y - g.box[1] * s);
  ctx.scale(s, s);
  if (p.fill) ctx.fill(p.fill, 'evenodd');
  if (p.stroke) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(p.stroke);
  }
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, l: TextLayer, opts: RenderOptions): Size {
  const raw = l.text.trim() ? l.text : '';
  const sym = l.symbol ? SYMBOLS[l.symbol] : null;
  if (!raw && !sym) return placeholder(ctx, 500, 120, t.phText, opts.preview);
  const size = l.size;
  const upper = l.upper || FONTS[l.font].upper;
  const lines = raw ? (upper ? raw.toUpperCase() : raw).split('\n') : [];
  ctx.font = fontCss(l.font, size);
  const cap = ctx.measureText('H').actualBoundingBoxAscent || size * 0.7;
  const gap = size * 0.34;
  const widths = lines.map((t) => ctx.measureText(t).width);
  const textW = lines.length ? Math.max(1, ...widths) : 0;
  // next to text the symbol is a little taller than the capitals; alone it is `size` high
  const symH = raw ? cap * 1.25 : size;
  const symW = sym ? (symH * (sym.box[2] - sym.box[0])) / (sym.box[3] - sym.box[1]) : 0;
  const symGap = sym && raw ? size * 0.2 : 0;
  const padX = l.box ? size * 0.38 : 0;
  const padY = l.box ? size * 0.3 : 0;
  const w = padX * 2 + symW + symGap + textW;
  const textH = raw ? lines.length * cap + (lines.length - 1) * gap : symH;
  const h = padY * 2 + textH;
  const x0 = -w / 2;
  const y0 = -h / 2;
  if (l.box) {
    ctx.save();
    ctx.globalAlpha *= l.boxOpacity;
    ctx.fillStyle = l.box;
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, size * 0.16);
    ctx.fill();
    ctx.restore();
    ctx.shadowColor = 'transparent';
  }
  ctx.fillStyle = l.color;
  if (l.symbol) {
    // centred on the first line's capitals, or in the middle when it stands alone
    const mid = y0 + padY + (raw ? cap / 2 : symH / 2);
    drawSymbol(ctx, l.symbol, x0 + padX, mid - symH / 2, symH);
  }
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  lines.forEach((t, i) => {
    const free = textW - widths[i]!;
    const x = x0 + padX + symW + symGap + (l.align === 'center' ? free / 2 : l.align === 'right' ? free : 0);
    ctx.fillText(t, x, y0 + padY + cap + i * (cap + gap));
  });
  return { w, h };
}
