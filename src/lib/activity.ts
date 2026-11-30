/**
 * Activities from Garmin FIT, GPX and TCX files (also inside a ZIP, as Garmin Connect exports
 * them): the samples along the way and a summary. Values from the file's own summary win;
 * whatever it lacks is computed from the samples. No DOM here, so it runs in tests.
 */
import { decodeFit, isFit, FIT_EPOCH_OFFSET, FIT_TIMESTAMP_FIELD, type FitMessage } from './fit.ts';
import { number } from './format.ts';
import { t } from './i18n.ts';

export type Sport = 'hike' | 'run' | 'ride' | 'gravel' | 'mtb' | 'walk' | 'ski' | 'skitour' | 'climb' | 'swim' | 'dive' | 'other';

export const sportLabel = (s: Sport): string => t.sports[s];

export interface Sample {
  /** seconds since the first sample (the sample index when the file has no times) */
  t: number;
  lat: number | null;
  lon: number | null;
  /** metres above sea level */
  alt: number | null;
  /** metres from the start */
  dist: number | null;
  hr: number | null;
  /** m/s */
  speed: number | null;
  power: number | null;
  cad: number | null;
  /** °C */
  temp: number | null;
  /** metres below the surface */
  depth: number | null;
}

/** SI units: metres, seconds, m/s, W, kcal, °C. */
export interface Summary {
  distance?: number;
  movingTime?: number;
  elapsedTime?: number;
  /** the device's timer time (stops with auto-pause) */
  timerTime?: number;
  ascent?: number;
  descent?: number;
  maxAlt?: number;
  minAlt?: number;
  avgSpeed?: number;
  maxSpeed?: number;
  avgHr?: number;
  maxHr?: number;
  avgPower?: number;
  maxPower?: number;
  normPower?: number;
  calories?: number;
  avgCadence?: number;
  maxDepth?: number;
  avgDepth?: number;
  minTemp?: number;
  maxTemp?: number;
}

export interface Activity {
  name: string;
  sport: Sport;
  /** start, ms since 1970 */
  start: number | null;
  /** false when the file has no time stamps (a planned route) */
  hasTime: boolean;
  samples: Sample[];
  summary: Summary;
  /** set when the activity was loaded from Strava instead of a file */
  strava?: { id: number; device?: string };
}

export class ActivityError extends Error {}

export const emptySample = (t: number): Sample => ({
  t,
  lat: null,
  lon: null,
  alt: null,
  dist: null,
  hr: null,
  speed: null,
  power: null,
  cad: null,
  temp: null,
  depth: null,
});

/** Reads a FIT, GPX or TCX file, or the first such file in a ZIP. */
export async function readActivity(fileName: string, bytes: Uint8Array): Promise<Activity> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const { unzipSync } = await import('fflate');
    const entries = unzipSync(bytes, { filter: (f) => /\.(fit|gpx|tcx)$/i.test(f.name) });
    const first = Object.keys(entries).sort((a, b) => rank(a) - rank(b))[0];
    if (!first) throw new ActivityError(t.zipEmpty);
    return readActivity(first, entries[first]!);
  }
  const name = cleanName(fileName);
  if (isFit(bytes)) return fromFit(bytes, name);
  const text = new TextDecoder().decode(bytes);
  if (/<gpx[\s>]/i.test(text)) return fromGpx(text, name);
  if (/<TrainingCenterDatabase[\s>]/i.test(text)) return fromTcx(text, name);
  throw new ActivityError(t.unknownFormat);
}

const rank = (name: string) => (/\.fit$/i.test(name) ? 0 : /\.gpx$/i.test(name) ? 1 : 2);

/** File name without folder and extension; Garmin's numeric names give no useful title. */
function cleanName(file: string): string {
  const base = file.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  if (/^\d+(_ACTIVITY)?$/i.test(base) || /^\d{4}-\d{2}-\d{2}/.test(base)) return '';
  return base.replace(/_/g, ' ').trim();
}

// ---- FIT -----------------------------------------------------------------------------------

const SEMICIRCLE = 180 / 2 ** 31;

/** FIT "sport" values (session field 5) */
const FIT_SPORTS: Record<number, Sport> = {
  1: 'run',
  2: 'ride',
  5: 'swim',
  11: 'walk',
  12: 'ski',
  13: 'ski',
  14: 'ski',
  16: 'hike',
  17: 'hike',
  21: 'ride',
  31: 'climb',
  35: 'hike',
  53: 'dive',
};

/** FIT "sub_sport" values of bike rides that Strava shows as a sport of their own */
const FIT_BIKE_SUB_SPORTS: Record<number, Sport> = {
  8: 'mtb', // mountain
  46: 'gravel', // gravel_cycling
  47: 'mtb', // e_bike_mountain
};

function num(m: FitMessage | undefined, field: number, scale = 1, offset = 0): number | null {
  const v = m?.fields.get(field);
  return typeof v === 'number' ? v / scale - offset : null;
}

function put(summary: Summary, key: keyof Summary, value: number | null): void {
  if (value !== null && Number.isFinite(value)) summary[key] = value;
}

function fromFit(bytes: Uint8Array, name: string): Activity {
  const messages = decodeFit(bytes);
  const session = messages.find((m) => m.global === 18);
  const rows: { ts: number; s: Sample }[] = [];
  for (const m of messages) {
    if (m.global !== 20) continue; // record
    const ts = num(m, FIT_TIMESTAMP_FIELD);
    if (ts === null) continue;
    const s = emptySample(0);
    const lat = num(m, 0);
    const lon = num(m, 1);
    if (lat !== null && lon !== null) {
      s.lat = lat * SEMICIRCLE;
      s.lon = lon * SEMICIRCLE;
    }
    s.alt = num(m, 78, 5, 500) ?? num(m, 2, 5, 500);
    s.dist = num(m, 5, 100);
    s.hr = num(m, 3);
    s.cad = num(m, 4);
    s.speed = num(m, 73, 1000) ?? num(m, 6, 1000);
    s.power = num(m, 7);
    s.temp = num(m, 13);
    s.depth = num(m, 92, 1000);
    rows.push({ ts, s });
  }
  rows.sort((a, b) => a.ts - b.ts);
  const t0 = rows[0]?.ts ?? 0;
  const samples = rows.map(({ ts, s }) => ({ ...s, t: ts - t0 }));
  const startTs = num(session, 2) ?? rows[0]?.ts ?? null;
  const sportMsg = messages.find((m) => m.global === 12);
  const sportNo = num(session, 5) ?? num(sportMsg, 0);
  const subSport = num(session, 6) ?? num(sportMsg, 1);
  let sport: Sport = sportNo !== null ? (FIT_SPORTS[sportNo] ?? 'other') : 'other';
  if (sport === 'ride' && subSport !== null) sport = FIT_BIKE_SUB_SPORTS[subSport] ?? 'ride';
  if (sportNo === 13 && subSport === 37) sport = 'skitour'; // alpine_skiing, backcountry

  const summary: Summary = {};
  if (session) {
    put(summary, 'distance', num(session, 9, 100));
    put(summary, 'elapsedTime', num(session, 7, 1000));
    put(summary, 'timerTime', num(session, 8, 1000));
    put(summary, 'movingTime', num(session, 59, 1000));
    put(summary, 'calories', num(session, 11));
    put(summary, 'avgSpeed', num(session, 124, 1000) ?? num(session, 14, 1000));
    put(summary, 'maxSpeed', num(session, 125, 1000) ?? num(session, 15, 1000));
    put(summary, 'avgHr', num(session, 16));
    put(summary, 'maxHr', num(session, 17));
    put(summary, 'avgCadence', num(session, 18));
    put(summary, 'avgPower', num(session, 20));
    put(summary, 'maxPower', num(session, 21));
    put(summary, 'ascent', num(session, 22));
    put(summary, 'descent', num(session, 23));
    put(summary, 'normPower', num(session, 34));
    put(summary, 'maxAlt', num(session, 128, 5, 500) ?? num(session, 50, 5, 500));
    put(summary, 'minAlt', num(session, 127, 5, 500) ?? num(session, 71, 5, 500));
  }
  return complete({
    name,
    sport,
    start: startTs !== null ? (startTs + FIT_EPOCH_OFFSET) * 1000 : null,
    hasTime: true,
    samples,
    summary,
  });
}

// ---- GPX and TCX (simple tag scanning: no DOM needed) ----------------------------------------

const tagPatterns = new Map<string, RegExp>();

/** Text of the first <name> element (any namespace prefix) in xml. */
function tag(xml: string, name: string): string | null {
  let re = tagPatterns.get(name);
  if (!re) tagPatterns.set(name, (re = new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i')));
  const m = re.exec(xml);
  return m ? decodeXml(m[1]!.trim()) : null;
}

function numTag(xml: string, name: string): number | null {
  const text = tag(xml, name);
  if (text === null) return null;
  const v = parseFloat(text);
  return Number.isFinite(v) ? v : null;
}

function attr(attrs: string, name: string): number | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`).exec(attrs);
  const v = m ? parseFloat(m[1]!) : NaN;
  return Number.isFinite(v) ? v : null;
}

function decodeXml(text: string): string {
  return text
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function sportFromText(text: string | null): Sport {
  const t = (text ?? '').toLowerCase();
  if (/div|tauch/.test(t)) return 'dive';
  if (/backcountry.?ski|ski.?tour|ski.?mountaineer|skimo/.test(t)) return 'skitour';
  if (/ski|snowboard|langlauf/.test(t)) return 'ski';
  if (/gravel/.test(t)) return 'gravel';
  if (/mountain_?bik|mtb/.test(t)) return 'mtb';
  if (/ride|cycl|bik/.test(t)) return 'ride';
  if (/run|lauf/.test(t)) return 'run';
  if (/hik|wander|mountaineer|berg/.test(t)) return 'hike';
  if (/walk/.test(t)) return 'walk';
  if (/swim|schwimm/.test(t)) return 'swim';
  if (/climb|kletter|ferrata/.test(t)) return 'climb';
  return 'other';
}

/** Times as ms; returns samples with t in seconds from the first time, or the index without times. */
function timed(points: { ms: number | null; s: Sample }[]): { samples: Sample[]; hasTime: boolean; start: number | null } {
  const hasTime = points.length > 0 && points.every((p) => p.ms !== null);
  const start = hasTime ? points[0]!.ms : null;
  const samples = points.map((p, i) => ({ ...p.s, t: hasTime ? (p.ms! - start!) / 1000 : i }));
  return { samples, hasTime, start };
}

function fromGpx(text: string, fileName: string): Activity {
  const trk = /<(?:[\w-]+:)?trk\b[\s\S]*?<\/(?:[\w-]+:)?trk>/i.exec(text)?.[0] ?? '';
  const head = trk.split(/<(?:[\w-]+:)?trkseg\b/i)[0] ?? '';
  const name = tag(head, 'name') ?? tag(/<(?:[\w-]+:)?metadata\b[\s\S]*?<\/(?:[\w-]+:)?metadata>/i.exec(text)?.[0] ?? '', 'name');
  const pattern = (kind: string) => new RegExp(`<(?:[\\w-]+:)?${kind}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${kind}>)`, 'gi');
  let matches = [...text.matchAll(pattern('trkpt'))];
  if (!matches.length) matches = [...text.matchAll(pattern('rtept'))];
  const points: { ms: number | null; s: Sample }[] = [];
  for (const m of matches) {
    const attrs = m[1] ?? '';
    const inner = m[2] ?? '';
    const s = emptySample(0);
    s.lat = attr(attrs, 'lat');
    s.lon = attr(attrs, 'lon');
    if (s.lat === null || s.lon === null) s.lat = s.lon = null;
    s.alt = numTag(inner, 'ele');
    s.hr = numTag(inner, 'hr');
    s.cad = numTag(inner, 'cad');
    s.power = numTag(inner, 'power');
    s.temp = numTag(inner, 'atemp') ?? numTag(inner, 'wtemp');
    s.depth = numTag(inner, 'depth');
    const time = tag(inner, 'time');
    const ms = time ? Date.parse(time) : NaN;
    points.push({ ms: Number.isFinite(ms) ? ms : null, s });
  }
  if (!points.length) throw new ActivityError(t.gpxEmpty);
  const { samples, hasTime, start } = timed(points);
  return complete({ name: name || fileName, sport: sportFromText(tag(head, 'type')), start, hasTime, samples, summary: {} });
}

function fromTcx(text: string, fileName: string): Activity {
  const sport = sportFromText(/<Activity\b[^>]*\bSport\s*=\s*"([^"]*)"/i.exec(text)?.[1] ?? null);
  const points: { ms: number | null; s: Sample }[] = [];
  for (const m of text.matchAll(/<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/gi)) {
    const inner = m[1] ?? '';
    const s = emptySample(0);
    s.lat = numTag(inner, 'LatitudeDegrees');
    s.lon = numTag(inner, 'LongitudeDegrees');
    if (s.lat === null || s.lon === null) s.lat = s.lon = null;
    s.alt = numTag(inner, 'AltitudeMeters');
    s.dist = numTag(inner, 'DistanceMeters');
    s.hr = numTag(tag(inner, 'HeartRateBpm') ?? '', 'Value');
    s.cad = numTag(inner, 'Cadence') ?? numTag(inner, 'RunCadence');
    s.speed = numTag(inner, 'Speed');
    s.power = numTag(inner, 'Watts');
    const time = tag(inner, 'Time');
    const ms = time ? Date.parse(time) : NaN;
    points.push({ ms: Number.isFinite(ms) ? ms : null, s });
  }
  if (!points.length) throw new ActivityError(t.tcxEmpty);
  const summary: Summary = {};
  let timer = 0;
  let calories = 0;
  for (const m of text.matchAll(/<Lap\b[^>]*>([\s\S]*?)(?:<Track>|<\/Lap>)/gi)) {
    timer += numTag(m[1] ?? '', 'TotalTimeSeconds') ?? 0;
    calories += numTag(m[1] ?? '', 'Calories') ?? 0;
  }
  if (timer > 0) summary.timerTime = timer;
  if (calories > 0) summary.calories = calories;
  const { samples, hasTime, start } = timed(points);
  return complete({ name: fileName, sport, start, hasTime, samples, summary });
}

// ---- Summary from samples --------------------------------------------------------------------

const EARTH = 6371008.8;

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Distance from the positions when the file has none. */
function fillDistance(samples: Sample[]): void {
  if (samples.some((s) => s.dist !== null)) return;
  let total = 0;
  let prev: Sample | null = null;
  for (const s of samples) {
    if (s.lat === null || s.lon === null) continue;
    if (prev) total += haversine(prev.lat!, prev.lon!, s.lat, s.lon);
    s.dist = total;
    prev = s;
  }
}

/** Ascent and descent, counting only changes of at least `threshold` metres (filters noise). */
export function climb(values: number[], threshold: number): [number, number] {
  let up = 0;
  let down = 0;
  let ref = values[0] ?? 0;
  for (const v of values) {
    if (v - ref >= threshold) {
      up += v - ref;
      ref = v;
    } else if (ref - v >= threshold) {
      down += ref - v;
      ref = v;
    }
  }
  return [up, down];
}

/**
 * Time in motion: a stretch counts when the speed over the last 10 s or more is at least
 * 0.3 m/s, or the height changes by 0.08 m/s (steep climbs).
 */
function movingTime(samples: Sample[]): number | undefined {
  const pts = samples.filter((s) => s.dist !== null);
  if (pts.length < 2) return undefined;
  let moving = 0;
  let j = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dt = b.t - a.t;
    if (dt <= 0) continue;
    while (j < i - 1 && b.t - pts[j + 1]!.t >= 10) j++;
    const w = pts[j]!;
    const span = b.t - w.t;
    if (span <= 0) continue;
    const v = (b.dist! - w.dist!) / span;
    const vertical = b.alt !== null && w.alt !== null ? Math.abs(b.alt - w.alt) / span : 0;
    if (v >= 0.3 || vertical >= 0.08) moving += dt;
  }
  return moving > 0 ? moving : undefined;
}

/** Highest speed held over at least 10 s (GPS noise makes single samples useless). */
function maxSpeed(samples: Sample[]): number | undefined {
  const pts = samples.filter((s) => s.dist !== null);
  let best = 0;
  let j = 0;
  for (let i = 1; i < pts.length; i++) {
    const b = pts[i]!;
    while (j < i - 1 && b.t - pts[j + 1]!.t >= 10) j++;
    const w = pts[j]!;
    const span = b.t - w.t;
    if (span >= 10) best = Math.max(best, (b.dist! - w.dist!) / span);
  }
  return best > 0 ? best : undefined;
}

function values(samples: Sample[], key: keyof Sample): number[] {
  const out: number[] = [];
  for (const s of samples) {
    const v = s[key];
    if (v !== null) out.push(v);
  }
  return out;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const max = (v: number[]) => v.reduce((a, b) => (b > a ? b : a), -Infinity);
const min = (v: number[]) => v.reduce((a, b) => (b < a ? b : a), Infinity);

/** Fills the summary's missing values from the samples. */
export function complete(a: Activity): Activity {
  const { samples, summary: s } = a;
  fillDistance(samples);
  const depths = values(samples, 'depth');
  if (depths.some((d) => d > 1)) a.sport = 'dive';

  const first = samples[0];
  const last = samples.at(-1);
  if (a.hasTime && first && last && last.t > first.t) s.elapsedTime ??= last.t - first.t;
  const dists = values(samples, 'dist');
  if (dists.length && s.distance === undefined) s.distance = max(dists);

  const alts = values(samples, 'alt');
  if (alts.length > 1) {
    s.maxAlt ??= max(alts);
    s.minAlt ??= min(alts);
    const [up, down] = climb(alts, 3);
    s.ascent ??= up;
    s.descent ??= down;
  }
  const hrs = values(samples, 'hr').filter((v) => v > 0);
  if (hrs.length) {
    s.avgHr ??= mean(hrs);
    s.maxHr ??= max(hrs);
  }
  const power = values(samples, 'power');
  if (power.length) {
    s.avgPower ??= mean(power);
    s.maxPower ??= max(power);
  }
  const cad = values(samples, 'cad').filter((v) => v > 0);
  if (cad.length) s.avgCadence ??= mean(cad);
  const temps = values(samples, 'temp');
  if (temps.length) {
    s.minTemp ??= min(temps);
    s.maxTemp ??= max(temps);
  }
  if (depths.length) {
    s.maxDepth ??= max(depths);
    const under = depths.filter((d) => d > 0.5);
    if (under.length) s.avgDepth ??= mean(under);
  }
  if (a.hasTime) {
    s.movingTime ??= a.sport === 'dive' ? s.elapsedTime : (movingTime(samples) ?? s.timerTime ?? s.elapsedTime);
    if (s.distance && s.movingTime) s.avgSpeed ??= s.distance / s.movingTime;
    const speeds = values(samples, 'speed');
    s.maxSpeed ??= speeds.length ? max(speeds) : maxSpeed(samples);
  }
  return a;
}

// ---- Route and profiles for drawing ------------------------------------------------------------

export interface Track {
  /** x, y pairs, each 0–1 of the bounding box, y downwards */
  pts: number[];
  /** width / height of the bounding box */
  aspect: number;
}

/** The route in Web-Mercator projection (as on maps), thinned out to what can be seen. */
export function track(a: Activity): Track | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of a.samples) {
    if (s.lat === null || s.lon === null || (s.lat === 0 && s.lon === 0)) continue;
    const lat = (Math.min(Math.max(s.lat, -85), 85) * Math.PI) / 180;
    xs.push((s.lon * Math.PI) / 180);
    ys.push(Math.log(Math.tan(Math.PI / 4 + lat / 2)));
  }
  if (xs.length < 2) return null;
  const minX = min(xs);
  const maxX = max(xs);
  const minY = min(ys);
  const maxY = max(ys);
  const size = Math.max(maxX - minX, maxY - minY);
  if (!(size > 0)) return null;
  // a straight line east–west or north–south still gets some height or width
  const w = Math.max(maxX - minX, size * 0.05);
  const h = Math.max(maxY - minY, size * 0.05);
  const ox = (w - (maxX - minX)) / 2;
  const oy = (h - (maxY - minY)) / 2;
  const step = size * 0.0015;
  const pts: number[] = [];
  let lx = Infinity;
  let ly = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    const y = ys[i]!;
    if (i > 0 && i < xs.length - 1 && Math.hypot(x - lx, y - ly) < step) continue;
    pts.push((x - minX + ox) / w, (maxY - y + oy) / h);
    lx = x;
    ly = y;
  }
  return { pts, aspect: w / h };
}

export const hasTrack = (a: Activity | null): boolean => !!a && a.samples.some((s) => s.lat !== null);

export type SeriesKey = 'alt' | 'depth' | 'hr' | 'speed' | 'power' | 'temp';

export const SERIES: Record<SeriesKey, { format: (v: number) => string }> = {
  alt: { format: (v) => `${number(v)} m` },
  depth: { format: (v) => `${number(v, 1)} m` },
  hr: { format: (v) => `${number(v)} bpm` },
  speed: { format: (v) => `${number(v * 3.6, 1)} km/h` },
  power: { format: (v) => `${number(v)} W` },
  temp: { format: (v) => `${number(v)} °C` },
};

export const SERIES_KEYS = Object.keys(SERIES) as SeriesKey[];
export const seriesLabel = (k: SeriesKey): string => t.series[k];

export interface Series {
  /** 0–1 along the activity */
  x: number[];
  y: number[];
  min: number;
  max: number;
  /** highest value and where it is (0–1) */
  peak: number;
  peakX: number;
}

/**
 * One value along distance or time, averaged into at most 500 steps. Without distance (dives,
 * indoor) the time axis is used.
 */
export function series(a: Activity, key: SeriesKey, axis: 'dist' | 'time'): Series | null {
  const dists = values(a.samples, 'dist');
  const useDist = axis === 'dist' && dists.length > 1 && max(dists) - min(dists) > 50;
  const raw: [number, number][] = [];
  for (const s of a.samples) {
    const v = s[key];
    const x = useDist ? s.dist : s.t;
    if (v !== null && x !== null) raw.push([x, v]);
  }
  if (raw.length < 2) return null;
  const x0 = raw[0]![0];
  const span = raw.at(-1)![0] - x0 || 1;
  let peak = raw[0]!;
  for (const p of raw) if (p[1] > peak[1]) peak = p;
  const n = Math.min(500, raw.length);
  const sum = new Float64Array(n);
  const count = new Uint32Array(n);
  for (const [x, v] of raw) {
    const b = Math.min(n - 1, Math.max(0, Math.floor(((x - x0) / span) * n)));
    sum[b] = sum[b]! + v;
    count[b] = count[b]! + 1;
  }
  const xs: number[] = [0];
  let ys: number[] = [raw[0]![1]];
  for (let b = 0; b < n; b++) {
    if (!count[b]) continue;
    xs.push((b + 0.5) / n);
    ys.push(sum[b]! / count[b]!);
  }
  xs.push(1);
  ys.push(raw.at(-1)![1]);
  if (key === 'speed' || key === 'power' || key === 'hr') ys = smooth(ys, 3);
  return { x: xs, y: ys, min: min(ys), max: Math.max(max(ys), peak[1]), peak: peak[1], peakX: (peak[0] - x0) / span };
}

function smooth(v: number[], radius: number): number[] {
  return v.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(v.length - 1, i + radius); k++) {
      s += v[k]!;
      n++;
    }
    return s / n;
  });
}

export const hasSeries = (a: Activity | null, key: SeriesKey): boolean => !!a && a.samples.filter((s) => s[key] !== null).length > 1;
