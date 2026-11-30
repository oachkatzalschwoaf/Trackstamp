/**
 * Ready-made arrangements in the style of Strava's share images: title, 3–6 numbers, route or
 * profile. They replace the data layers (not images or the background); every layer stays
 * movable afterwards.
 */
import { hasSeries, hasTrack, type Activity, type SeriesKey } from './activity.ts';
import { t } from './i18n.ts';
import { DARK, newChartLayer, newRouteLayer, newStatsLayer, newTextLayer, type Layer, type TextLayer } from './model.ts';
import { measureLayer } from './render.ts';
import { defaultFields } from './stats.ts';
import type { SymbolId } from './symbols.ts';

export type PresetId = 'column' | 'grid' | 'bottom' | 'profile' | 'route' | 'row';

/** Names and descriptions are in i18n.ts (t.presets). */
export const PRESET_IDS: PresetId[] = ['column', 'grid', 'bottom', 'profile', 'route', 'row'];

export const defaultPreset = (a: Activity): PresetId => (a.sport === 'dive' || !hasTrack(a) ? 'profile' : 'column');

export function profileSeries(a: Activity | null): SeriesKey {
  if (hasSeries(a, 'depth')) return 'depth';
  if (hasSeries(a, 'alt') || !a) return 'alt';
  return hasSeries(a, 'hr') ? 'hr' : 'speed';
}

/** The layers of a preset for an image of the given aspect (width / height). */
export function presetLayers(id: PresetId, a: Activity | null, aspect: number): Layer[] {
  const Wu = aspect >= 1 ? 1080 * aspect : 1080;
  const Hu = aspect >= 1 ? 1080 : 1080 / aspect;
  // the sport's symbol goes in front of the name; a file without a usable name gets it alone
  const name = a ? a.name.trim() : t.defaultTitle;
  const symbol: SymbolId = a ? a.sport : 'pin';
  const title = (props: Partial<TextLayer>) => Object.assign(newTextLayer(name), { symbol }, props);

  const size = (l: Layer) => {
    const s = measureLayer(l, a);
    return { w: s.w * l.scale, h: s.h * l.scale };
  };
  const put = (l: Layer, x: number, y: number) => {
    l.x = x / Wu;
    l.y = y / Hu;
  };
  /** at most maxW × maxH units */
  const fit = (l: Layer, maxW: number, maxH: number, grow = true) => {
    const s = measureLayer(l, a);
    const f = Math.min(maxW / s.w, maxH / s.h);
    l.scale = grow ? f : Math.min(l.scale, f);
  };
  /** below one another from `top`, centred on x, shrunk to fit maxH; returns the bottom */
  const stack = (layers: Layer[], x: number, top: number, gap: number, maxH: number) => {
    let sizes = layers.map(size);
    const total = () => sizes.reduce((s, z) => s + z.h, 0) + gap * (layers.length - 1);
    if (total() > maxH) {
      const f = (maxH - gap * (layers.length - 1)) / (total() - gap * (layers.length - 1));
      for (const l of layers) l.scale *= f;
      sizes = layers.map(size);
    }
    let y = top;
    layers.forEach((l, i) => {
      put(l, x, y + sizes[i]!.h / 2);
      y += sizes[i]!.h + gap;
    });
    return y - gap;
  };
  /** the route, or the profile where there is no route (dives) */
  const visual = (maxW: number, maxH: number): Layer => {
    if (!a || hasTrack(a)) {
      const r = newRouteLayer();
      fit(r, maxW, maxH);
      return r;
    }
    const c = newChartLayer(profileSeries(a));
    c.w = maxW / 0.6;
    c.h = maxH / 0.6;
    c.scale = 0.6;
    return c;
  };

  switch (id) {
    case 'column': {
      const t = title({ box: DARK, rot: -3, size: 72 });
      const s = newStatsLayer(defaultFields(a, 3), 1);
      s.size = 62;
      const v = visual(320, 300);
      const layers = [t, s, v];
      for (const l of layers) fit(l, Wu * 0.46, Hu, false);
      const x = Math.max(Wu * 0.21, Math.max(...layers.map((l) => size(l).w)) / 2 + 50);
      stack(layers, x, Hu * (aspect < 1 ? 0.16 : 0.08), 56, Hu * 0.82);
      return layers;
    }
    case 'grid': {
      const v = visual(Wu * 0.86, Hu * 0.66);
      if (v.type === 'route') v.width = 14;
      put(v, Wu / 2, Hu / 2);
      const t = title({ size: 64, align: 'center' });
      const s = newStatsLayer(defaultFields(a, 6), 3);
      s.size = 52;
      fit(t, Wu * 0.9, Hu, false);
      fit(s, Wu * 0.9, Hu, false);
      stack([t, s], Wu / 2, Hu * 0.5 - size(t).h - 18, 36, Hu * 0.5);
      return [v, t, s];
    }
    case 'bottom': {
      const t = title({ box: DARK, size: 66, boxOpacity: 0.85 });
      fit(t, Wu * 0.92, Hu, false);
      const ts = size(t);
      put(t, Wu * 0.03 + ts.w / 2, Hu * 0.94 - ts.h / 2);
      const s = newStatsLayer(defaultFields(a, 3), 1);
      s.size = 56;
      const v = visual(260, 240);
      const x = Math.max(Wu * 0.17, Math.max(size(s).w, size(v).w) / 2 + 50);
      const height = size(s).h + 40 + size(v).h;
      const bottom = Hu * 0.94 - ts.h - 60;
      stack([s, v], x, Math.max(Hu * 0.05, bottom - height), 40, bottom - Hu * 0.05);
      return [s, v, t];
    }
    case 'profile': {
      const t = title({ size: 70 });
      fit(t, Wu * 0.9, Hu, false);
      put(t, Wu / 2, 80 + size(t).h / 2);
      const c = newChartLayer(profileSeries(a));
      c.w = Wu - 140;
      c.h = Math.min(320, Hu * 0.22);
      put(c, Wu / 2, Hu - 70 - c.h / 2);
      const s = newStatsLayer(defaultFields(a, 3), 3);
      s.size = 56;
      fit(s, Wu * 0.9, Hu, false);
      put(s, Wu / 2, Hu - 70 - c.h - 50 - size(s).h / 2);
      return [c, s, t];
    }
    case 'route': {
      const v = visual(Wu * 0.8, Hu * 0.8);
      if (v.type === 'route') v.width = 12;
      put(v, Wu / 2, Hu / 2);
      return [v];
    }
    case 'row': {
      const s = newStatsLayer(defaultFields(a, 3), 3);
      s.size = 56;
      fit(s, Wu * 0.9, Hu, false);
      put(s, Wu / 2, Hu - 90 - size(s).h / 2);
      return [s];
    }
  }
}
