/**
 * The document being edited: output format, background (colour and photo mosaic) and the layers
 * on top. Plain JSON, saved on the device after every change.
 *
 * Positions are relative (0–1 of width and height, layer centre), sizes in "units": 1 unit is
 * 1 px on an image whose shorter side is 1080 px. So the same document renders alike at any
 * resolution.
 */
import { seriesLabel, type Activity, type SeriesKey } from './activity.ts';
import type { FontId } from './fonts.ts';
import { getImage } from './images.ts';
import { mosaicCount, type MosaicId } from './mosaic.ts';
import { t } from './i18n.ts';
import { statLabel, type StatKey } from './stats.ts';
import { symbolLabel, type SymbolId } from './symbols.ts';
import { clamp, newId } from './util.ts';

export type FormatId = 'original' | '9:16' | '4:5' | '1:1' | '3:4' | '2:3';

/** `ratio` is width / height upright; landscape turns it round. The hint names what it is for. */
export const FORMATS: { id: FormatId; ratio: number; upright: string; across: string; hint?: 'original' | 'story' | 'post' }[] = [
  { id: 'original', ratio: 0, upright: '', across: '', hint: 'original' },
  { id: '9:16', ratio: 9 / 16, upright: '9:16', across: '16:9', hint: 'story' },
  { id: '4:5', ratio: 4 / 5, upright: '4:5', across: '5:4', hint: 'post' },
  { id: '1:1', ratio: 1, upright: '1:1', across: '1:1' },
  { id: '3:4', ratio: 3 / 4, upright: '3:4', across: '4:3' },
  { id: '2:3', ratio: 2 / 3, upright: '2:3', across: '3:2' },
];

export interface Cell {
  photo: string | null;
  /** 1 = the photo just covers the cell */
  zoom: number;
  /** -1–1: which part of the photo shows where it is larger than the cell */
  px: number;
  py: number;
}

export interface Background {
  /** false: filled with `color` (shows in gaps and empty cells) */
  transparent: boolean;
  color: string;
  mosaic: MosaicId;
  split: number;
  /** gap between photos, units */
  gap: number;
  /** 0–0.7: darkens the photos so text stays readable */
  dim: number;
  cells: Cell[];
}

export type Align = 'left' | 'center' | 'right';

interface LayerBase {
  id: string;
  x: number;
  y: number;
  scale: number;
  /** degrees */
  rot: number;
  opacity: number;
  hidden: boolean;
  shadow: boolean;
}

export interface ImageLayer extends LayerBase {
  type: 'image';
  image: string;
  /** cut off transparent margins */
  trim: boolean;
  /** make the background colour (taken from the top left corner) transparent */
  knockout: boolean;
  tolerance: number;
  /** paint every visible pixel in this colour */
  tint: string | null;
}

export interface RouteLayer extends LayerBase {
  type: 'route';
  color: string;
  /** line width in units of the image, independent of the layer size */
  width: number;
  outline: string | null;
  markers: boolean;
}

export interface StatField {
  key: StatKey;
  /** empty: the standard label */
  label: string;
  /** empty: the value from the activity */
  value: string;
}

export interface StatsLayer extends LayerBase {
  type: 'stats';
  fields: StatField[];
  columns: number;
  align: Align;
  font: FontId;
  color: string;
  labels: boolean;
  /** height of the numbers, units */
  size: number;
  /** 0–2, space between rows */
  spacing: number;
}

export interface ChartLayer extends LayerBase {
  type: 'chart';
  series: SeriesKey;
  axis: 'dist' | 'time';
  color: string;
  fill: boolean;
  w: number;
  h: number;
  line: number;
  /** dot and value at the highest (deepest) point */
  marker: boolean;
  text: string;
}

export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  font: FontId;
  color: string;
  size: number;
  upper: boolean;
  /** map pin or sport symbol in front of the text, or alone when the text is empty */
  symbol: SymbolId | null;
  /** background box colour */
  box: string | null;
  boxOpacity: number;
  align: Align;
}

export type Layer = ImageLayer | RouteLayer | StatsLayer | ChartLayer | TextLayer;

export interface Output {
  /** shorter side in pixels */
  size: number;
  jpeg: boolean;
  /** false: only the layers, on transparency */
  background: boolean;
}

export interface Doc {
  version: 1;
  format: FormatId;
  landscape: boolean;
  background: Background;
  layers: Layer[];
  output: Output;
}

export const STRAVA_ORANGE = '#fc4c02';
export const DARK = '#1b2a3a';

export function defaultDoc(): Doc {
  return {
    version: 1,
    format: 'original',
    landscape: false,
    background: { transparent: true, color: DARK, mosaic: '1', split: 0.5, gap: 8, dim: 0, cells: [] },
    layers: [],
    output: { size: 1080, jpeg: false, background: true },
  };
}

const base = () => ({ id: newId(), x: 0.5, y: 0.5, scale: 1, rot: 0, opacity: 1, hidden: false, shadow: false });

export const newImageLayer = (image: string): ImageLayer => ({
  ...base(),
  type: 'image',
  image,
  trim: true,
  knockout: false,
  tolerance: 40,
  tint: null,
});

export const newRouteLayer = (): RouteLayer => ({
  ...base(),
  scale: 0.6,
  type: 'route',
  color: STRAVA_ORANGE,
  width: 7,
  outline: null,
  markers: false,
});

export const newStatsLayer = (keys: StatKey[], columns = 1): StatsLayer => ({
  ...base(),
  shadow: true,
  type: 'stats',
  fields: keys.map((key) => ({ key, label: '', value: '' })),
  columns,
  align: columns > 1 ? 'left' : 'center',
  font: 'montserrat',
  color: '#ffffff',
  labels: true,
  size: 64,
  spacing: 1,
});

export const newChartLayer = (series: SeriesKey): ChartLayer => ({
  ...base(),
  type: 'chart',
  series,
  axis: 'dist',
  color: STRAVA_ORANGE,
  fill: true,
  w: 900,
  h: 240,
  line: 6,
  marker: true,
  text: '#ffffff',
});

export const newTextLayer = (text: string): TextLayer => ({
  ...base(),
  shadow: true,
  type: 'text',
  text,
  font: 'bebas',
  color: '#ffffff',
  size: 80,
  upper: true,
  symbol: null,
  box: null,
  boxOpacity: 0.8,
  align: 'left',
});

const DEFAULTS: { [T in Layer['type']]: () => Extract<Layer, { type: T }> } = {
  image: () => newImageLayer(''),
  route: newRouteLayer,
  stats: () => newStatsLayer([]),
  chart: () => newChartLayer('alt'),
  text: () => newTextLayer(''),
};

/**
 * Moves title layers on to another activity: a text still showing the previous one's name and a
 * symbol still showing its sport follow, whatever was changed by hand stays. Without a previous
 * activity only the template's placeholder title (default text with the pin) is taken over.
 */
export function retitle(layers: Layer[], previous: Activity | null, next: Activity): void {
  const oldName = previous ? previous.name.trim() : t.defaultTitle;
  const oldSymbol: SymbolId = previous ? previous.sport : 'pin';
  for (const l of layers) {
    if (l.type !== 'text') continue;
    const named = l.text.trim() === oldName;
    const symbol = l.symbol === oldSymbol;
    if (!previous && !(named && symbol)) continue;
    // an activity without a name has the symbol alone as its title
    const follows = named && (oldName !== '' || symbol);
    if (follows) l.text = next.name.trim();
    if (symbol || (follows && !l.text && !l.symbol)) l.symbol = next.sport;
  }
}

/** Fills in fields a document saved by an older version lacks. */
export function normalizeDoc(saved: Partial<Doc>): Doc {
  const doc = defaultDoc();
  return {
    ...doc,
    ...saved,
    version: 1,
    background: { ...doc.background, ...saved.background },
    output: { ...doc.output, ...saved.output },
    layers: (saved.layers ?? []).filter((l) => l && l.type in DEFAULTS).map(normalizeLayer),
  };
}

function normalizeLayer(saved: Layer): Layer {
  const l = { ...DEFAULTS[saved.type](), ...saved } as Layer;
  // text layers had `pin: boolean` before they could show a sport symbol
  if (l.type === 'text' && 'pin' in l) {
    const { pin, ...rest } = l as TextLayer & { pin: unknown };
    return { ...rest, symbol: 'symbol' in saved ? rest.symbol : pin ? 'pin' : null };
  }
  return l;
}

/** Width / height of the image. "Original" follows the first photo (or overlay image). */
export function docAspect(doc: Doc): number {
  if (doc.format === 'original') {
    const cells = doc.background.cells.slice(0, mosaicCount(doc.background.mosaic));
    const id =
      cells.find((c) => c.photo && getImage(c.photo))?.photo ??
      doc.layers.find((l): l is ImageLayer => l.type === 'image' && !!getImage(l.image))?.image;
    const img = id ? getImage(id) : undefined;
    return img ? clamp(img.w / img.h, 0.3, 3.4) : 9 / 16;
  }
  const ratio = FORMATS.find((f) => f.id === doc.format)?.ratio ?? 9 / 16;
  return doc.landscape ? 1 / ratio : ratio;
}

/** Pixel size for an aspect and the length of the shorter side. */
export function canvasSize(aspect: number, shortSide: number): [number, number] {
  return aspect >= 1 ? [Math.round(shortSide * aspect), shortSide] : [shortSide, Math.round(shortSide / aspect)];
}

export function layerName(l: Layer): string {
  const name = t.layerNames[l.type];
  switch (l.type) {
    case 'image':
    case 'route':
      return name;
    case 'stats':
      return `${name}: ${l.fields.map((f) => f.label || (f.key === 'custom' ? f.value || '…' : statLabel(f.key))).join(', ') || t.empty}`;
    case 'chart':
      return `${name}: ${seriesLabel(l.series)}`;
    case 'text':
      return `${name}: ${l.text.split('\n')[0] || (l.symbol ? symbolLabel(l.symbol) : '…')}`;
  }
}
