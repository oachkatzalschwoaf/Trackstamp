/** Photo layouts for the background: one photo, two, three, a grid … */

export type MosaicId = '1' | '2v' | '2h' | '3t' | '3b' | '3l' | '3v' | '4' | '6' | '6q' | '9';

/** x, y, width, height, each 0–1 of the image */
type Cell = [number, number, number, number];

const grid = (cols: number, rows: number): Cell[] => {
  const out: Cell[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([c / cols, r / rows, 1 / cols, 1 / rows]);
  return out;
};

/**
 * `split` (0–1) is where the main dividing line sits, for the layouts that have one. Names are
 * in i18n.ts (t.mosaics).
 */
export const MOSAICS: Record<MosaicId, { split: boolean; cells: (split: number) => Cell[] }> = {
  '1': { split: false, cells: () => [[0, 0, 1, 1]] },
  '2v': { split: true, cells: (s) => [[0, 0, 1, s], [0, s, 1, 1 - s]] },
  '2h': { split: true, cells: (s) => [[0, 0, s, 1], [s, 0, 1 - s, 1]] },
  '3t': { split: true, cells: (s) => [[0, 0, 1, s], [0, s, 0.5, 1 - s], [0.5, s, 0.5, 1 - s]] },
  '3b': { split: true, cells: (s) => [[0, 0, 0.5, s], [0.5, 0, 0.5, s], [0, s, 1, 1 - s]] },
  '3l': { split: true, cells: (s) => [[0, 0, s, 1], [s, 0, 1 - s, 0.5], [s, 0.5, 1 - s, 0.5]] },
  '3v': { split: false, cells: () => grid(1, 3) },
  '4': { split: true, cells: (s) => [[0, 0, 0.5, s], [0.5, 0, 0.5, s], [0, s, 0.5, 1 - s], [0.5, s, 0.5, 1 - s]] },
  '6': { split: false, cells: () => grid(2, 3) },
  '6q': { split: false, cells: () => grid(3, 2) },
  '9': { split: false, cells: () => grid(3, 3) },
};

export const MOSAIC_IDS = Object.keys(MOSAICS) as MosaicId[];

export const mosaicCount = (id: MosaicId): number => MOSAICS[id].cells(0.5).length;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The cells in pixels, with `gap` pixels between neighbouring cells (none at the outer edge). */
export function cellRects(id: MosaicId, split: number, W: number, H: number, gap: number): Rect[] {
  const g = gap / 2;
  return MOSAICS[id].cells(split).map(([x, y, w, h]) => {
    const x0 = x * W + (x > 0.001 ? g : 0);
    const y0 = y * H + (y > 0.001 ? g : 0);
    const x1 = (x + w) * W - (x + w < 0.999 ? g : 0);
    const y1 = (y + h) * H - (y + h < 0.999 ? g : 0);
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  });
}

/** A layout for `count` photos. */
export function layoutFor(count: number, landscape: boolean): MosaicId {
  if (count <= 1) return '1';
  if (count === 2) return landscape ? '2h' : '2v';
  if (count === 3) return landscape ? '3l' : '3t';
  if (count === 4) return '4';
  if (count <= 6) return landscape ? '6q' : '6';
  return '9';
}
