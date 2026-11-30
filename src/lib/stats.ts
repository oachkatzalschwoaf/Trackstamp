/** The numbers that can go into a stats block; labels as Strava names them (i18n.ts). */
import type { Activity, Sport } from './activity.ts';
import { clock, date, duration, number, pace } from './format.ts';
import { t } from './i18n.ts';

export type StatKey =
  | 'distance'
  | 'ascent'
  | 'movingTime'
  | 'elapsedTime'
  | 'avgSpeed'
  | 'maxSpeed'
  | 'pace'
  | 'descent'
  | 'maxAlt'
  | 'minAlt'
  | 'avgHr'
  | 'maxHr'
  | 'avgPower'
  | 'maxPower'
  | 'normPower'
  | 'calories'
  | 'avgCadence'
  | 'maxDepth'
  | 'avgDepth'
  | 'diveTime'
  | 'minTemp'
  | 'maxTemp'
  | 'date'
  | 'startTime'
  | 'custom';

const pos = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;

export const STATS: Record<StatKey, { value: (a: Activity) => string | null }> = {
  distance: {
    value: ({ summary: s, sport }) =>
      !pos(s.distance) || s.distance < 1 ? null : sport === 'swim' || s.distance < 1000 ? `${number(s.distance)} m` : `${number(s.distance / 1000, 2)} km`,
  },
  ascent: { value: ({ summary: s }) => (pos(s.ascent) ? `${number(s.ascent)} m` : null) },
  movingTime: { value: ({ summary: s }) => (pos(s.movingTime) ? duration(s.movingTime) : null) },
  elapsedTime: { value: ({ summary: s }) => (pos(s.elapsedTime) ? duration(s.elapsedTime) : null) },
  avgSpeed: { value: ({ summary: s }) => (pos(s.avgSpeed) ? `${number(s.avgSpeed * 3.6, 1)} km/h` : null) },
  maxSpeed: { value: ({ summary: s }) => (pos(s.maxSpeed) ? `${number(s.maxSpeed * 3.6, 1)} km/h` : null) },
  pace: {
    value: ({ summary: s }) => (pos(s.movingTime) && pos(s.distance) && s.distance >= 100 ? pace(s.movingTime / (s.distance / 1000)) : null),
  },
  descent: { value: ({ summary: s }) => (pos(s.descent) ? `${number(s.descent)} m` : null) },
  maxAlt: { value: ({ summary: s }) => (s.maxAlt !== undefined ? `${number(s.maxAlt)} m` : null) },
  minAlt: { value: ({ summary: s }) => (s.minAlt !== undefined ? `${number(s.minAlt)} m` : null) },
  avgHr: { value: ({ summary: s }) => (pos(s.avgHr) ? `${number(s.avgHr)} bpm` : null) },
  maxHr: { value: ({ summary: s }) => (pos(s.maxHr) ? `${number(s.maxHr)} bpm` : null) },
  avgPower: { value: ({ summary: s }) => (pos(s.avgPower) ? `${number(s.avgPower)} W` : null) },
  maxPower: { value: ({ summary: s }) => (pos(s.maxPower) ? `${number(s.maxPower)} W` : null) },
  normPower: { value: ({ summary: s }) => (pos(s.normPower) ? `${number(s.normPower)} W` : null) },
  calories: { value: ({ summary: s }) => (pos(s.calories) ? `${number(s.calories)} kcal` : null) },
  avgCadence: {
    // FIT counts running cadence per leg; Strava shows steps per minute
    value: ({ summary: s, sport }) => (!pos(s.avgCadence) ? null : sport === 'run' ? `${number(s.avgCadence * 2)} spm` : `${number(s.avgCadence)} rpm`),
  },
  maxDepth: { value: ({ summary: s }) => (pos(s.maxDepth) ? `${number(s.maxDepth, 1)} m` : null) },
  avgDepth: { value: ({ summary: s }) => (pos(s.avgDepth) ? `${number(s.avgDepth, 1)} m` : null) },
  diveTime: { value: ({ summary: s }) => (pos(s.elapsedTime) ? duration(s.elapsedTime) : null) },
  minTemp: { value: ({ summary: s }) => (s.minTemp !== undefined ? `${number(s.minTemp)} °C` : null) },
  maxTemp: { value: ({ summary: s }) => (s.maxTemp !== undefined ? `${number(s.maxTemp)} °C` : null) },
  date: { value: (a) => (a.start !== null ? date(a.start) : null) },
  startTime: { value: (a) => (a.start !== null ? clock(a.start) : null) },
  custom: { value: () => null },
};

export const STAT_KEYS = (Object.keys(STATS) as StatKey[]).filter((k) => k !== 'custom');

export const statLabel = (key: StatKey): string => t.stats[key];

export const statValue = (key: StatKey, a: Activity | null): string | null => (a ? STATS[key].value(a) : null);

/** Which numbers a sport shows first (Strava's choice where it has one). */
const PRIORITY: Record<Sport, StatKey[]> = {
  hike: ['distance', 'ascent', 'movingTime', 'maxAlt', 'avgHr', 'calories'],
  walk: ['distance', 'movingTime', 'ascent', 'pace', 'avgHr', 'calories'],
  climb: ['distance', 'ascent', 'movingTime', 'maxAlt', 'avgHr', 'calories'],
  ski: ['distance', 'ascent', 'movingTime', 'maxAlt', 'maxSpeed', 'calories'],
  skitour: ['distance', 'ascent', 'movingTime', 'maxAlt', 'avgHr', 'calories'],
  run: ['distance', 'pace', 'movingTime', 'ascent', 'avgHr', 'calories'],
  ride: ['distance', 'ascent', 'avgSpeed', 'movingTime', 'avgPower', 'calories'],
  gravel: ['distance', 'ascent', 'avgSpeed', 'movingTime', 'avgPower', 'calories'],
  mtb: ['distance', 'ascent', 'movingTime', 'avgSpeed', 'maxAlt', 'calories'],
  swim: ['distance', 'movingTime', 'avgHr', 'calories', 'date', 'startTime'],
  dive: ['maxDepth', 'diveTime', 'minTemp', 'avgDepth', 'avgHr', 'date'],
  other: ['distance', 'ascent', 'movingTime', 'avgHr', 'calories', 'date'],
};

/** `count` numbers for the activity: the sport's usual ones that the file has, then any others. */
export function defaultFields(a: Activity | null, count: number): StatKey[] {
  if (!a) return PRIORITY.hike.slice(0, count);
  const has = (k: StatKey) => STATS[k].value(a) !== null;
  const list = PRIORITY[a.sport].filter(has);
  for (const k of STAT_KEYS) if (list.length < count && !list.includes(k) && has(k)) list.push(k);
  return list.slice(0, count);
}
