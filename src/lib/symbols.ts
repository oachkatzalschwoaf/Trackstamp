/**
 * Symbols a text layer can show in front of its text (or alone): the map pin and one per sport.
 * Own line drawings on a 24 × 24 grid like the UI icons: `stroke` is drawn with a line 2 wide and
 * round ends, `fill` is filled. `box` is the drawing's extent (line included) as x0, y0, x1, y1,
 * so a symbol can be sized and placed by what is visible.
 */
import { sportLabel, type Sport } from './activity.ts';
import { t } from './i18n.ts';

export type SymbolId = 'pin' | Sport;

export const symbolLabel = (id: SymbolId): string => (id === 'pin' ? t.pinSymbol : sportLabel(id));

export interface Glyph {
  stroke?: string;
  fill?: string;
  box: readonly [number, number, number, number];
}

const BIKE =
  'M1.5 15.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0M14.5 15.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0' +
  'M5.5 15.5h6l4.5-6.5h-6.5zM9.5 9l2 6.5M16 9l2.5 6.5M9.5 9L9 7M7.5 7h3M16 9l-.5-2h2.5';
const WALKER = 'M11 3.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12.5 7.5L11.5 14M9 12.5l3.5-5 3 4.5M8.5 21.5l3-7.5 3 3.5v4';

export const SYMBOLS: Record<SymbolId, Glyph> = {
  pin: {
    fill: 'M12 2.5a7 7 0 0 0-7 7c0 5.2 7 12 7 12s7-6.8 7-12a7 7 0 0 0-7-7zm0 4.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z',
    box: [5, 2.5, 19, 21.5],
  },
  ride: { stroke: BIKE, box: [0.5, 6, 23.5, 20.5] },
  gravel: {
    stroke: `${BIKE}M2 22.5h.01M5.5 22.5h.01M9 22.5h.01M12.5 22.5h.01M16 22.5h.01M19.5 22.5h.01M23 22.5h.01`,
    box: [0.5, 6, 24, 23.5],
  },
  mtb: { stroke: `${BIKE}M0.5 22.5C2 23.3 4 23.5 5.5 23.5S9 21.5 12 21.5 16.5 23.5 18.5 23.5 22 23.3 23.5 22.5`, box: [-0.5, 6, 24.5, 24.5] },
  run: {
    stroke: 'M13.5 4a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13.5 8L11 14M8 12l2.5-3.5h3.5l2 3.5h3M11 14l4 2-1 5.5M11 14l-2.5 4-4 .5',
    box: [3.5, 1, 20, 22.5],
  },
  walk: { stroke: WALKER, box: [7.5, 0.5, 16.5, 22.5] },
  hike: { stroke: `${WALKER}M16.5 9.5l1 12M11 8H8.5v5H11`, box: [7.5, 0.5, 18.5, 22.5] },
  ski: {
    stroke: 'M15 4a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 8l-4 4.5M15 8l3.5 3M11 12.5l3.5 3-2.5 3.5M18.5 11L16 19M4 16l15.5 4.5c1 .3 1.8-.2 2-1',
    box: [3, 1, 22.5, 21.6],
  },
  // climbing on skins: the ski points uphill, the pole is set ahead
  skitour: {
    stroke: 'M11 3.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M11.5 7.5L9 12.5l3.5 1.5v4M9 12.5l-3.5 8M11.5 7.5l3 3 3.9-2.7M17.5 5.5l3 8M2 22l18-6.5c1-.4 2-.1 2.5.9',
    box: [1, 0.5, 23.5, 23],
  },
  climb: { stroke: 'M2 21l7-10 3.5 4.5 3-4 6.5 9.5zM9 11V3l5 2-5 2', box: [1, 2, 23, 22] },
  swim: {
    stroke:
      'M16 8.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 13.5l5-5 5 4.5' +
      'M2 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5',
    box: [1, 5.5, 23, 19],
  },
  dive: { stroke: 'M3 5h18v14H3z', fill: 'M3 5h4.5L21 15v4h-4.5L3 9z', box: [2, 4, 22, 20] },
  other: { stroke: 'M2 12h4.5l3-8 5 16 3-8H22', box: [1, 3, 23, 21] },
};

/** Order in the picker: the pin, then the sports. */
export const SYMBOL_IDS = Object.keys(SYMBOLS) as SymbolId[];
