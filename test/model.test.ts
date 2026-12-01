import { describe, expect, it } from 'vitest';
import type { Activity, Sport } from '../src/lib/activity.ts';
import { t } from '../src/lib/i18n.ts';
import { newTextLayer, normalizeDoc, retitle, type Doc, type TextLayer } from '../src/lib/model.ts';
import type { SymbolId } from '../src/lib/symbols.ts';

const activity = (name: string, sport: Sport): Activity => ({ name, sport, start: null, hasTime: false, samples: [], summary: {} });
const title = (text: string, symbol: SymbolId | null): TextLayer => ({ ...newTextLayer(text), symbol });
const shown = (layers: TextLayer[]) => layers.map((l) => [l.text, l.symbol]);

describe('retitle', () => {
  const tour = activity('Ski tour at noon', 'skitour');
  const ride = activity('Afternoon ride', 'gravel');

  it('moves an unchanged title and symbol on to the next activity', () => {
    const layers = [title('Ski tour at noon', 'skitour')];
    retitle(layers, tour, ride);
    expect(shown(layers)).toEqual([['Afternoon ride', 'gravel']]);
  });

  it('keeps what was changed by hand', () => {
    const layers = [title('My own words', 'skitour'), title('Ski tour at noon', 'pin'), title('Hello', null)];
    retitle(layers, tour, ride);
    expect(shown(layers)).toEqual([
      ['My own words', 'gravel'],
      ['Afternoon ride', 'pin'],
      ['Hello', null],
    ]);
  });

  it('handles activities without a name', () => {
    const layers = [title('', 'run'), title('', null)];
    retitle(layers, activity('', 'run'), ride);
    expect(shown(layers)).toEqual([
      ['Afternoon ride', 'gravel'],
      ['', null],
    ]);
    retitle(layers, ride, activity('', 'hike'));
    expect(shown(layers)[0]).toEqual(['', 'hike']);
  });

  it('takes over the placeholder title of a template used without an activity', () => {
    const layers = [title(t.defaultTitle, 'pin'), title('Somewhere', 'pin')];
    retitle(layers, null, ride);
    expect(shown(layers)).toEqual([
      ['Afternoon ride', 'gravel'],
      ['Somewhere', 'pin'],
    ]);
  });
});

describe('normalizeDoc', () => {
  it('turns the pin flag of older text layers into a symbol', () => {
    const saved = {
      layers: [
        { type: 'text', id: 'a', text: 'Persailhorn', pin: true },
        { type: 'text', id: 'b', text: 'Tour', pin: false },
        { type: 'text', id: 'c', text: '', symbol: 'gravel' },
        { type: 'text', id: 'd', text: 'New' },
      ],
    } as unknown as Partial<Doc>;
    const [a, b, c, d] = normalizeDoc(saved).layers as TextLayer[];
    expect(a!.symbol).toBe('pin');
    expect(a).not.toHaveProperty('pin');
    expect(b!.symbol).toBeNull();
    expect(c!.symbol).toBe('gravel');
    expect(d!.symbol).toBeNull();
    expect(d).not.toHaveProperty('pin');
  });
});
