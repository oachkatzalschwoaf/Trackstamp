import { describe, expect, it } from 'vitest';
import { normalizeDoc, type Doc, type TextLayer } from '../src/lib/model.ts';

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
