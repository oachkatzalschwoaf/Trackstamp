/** Number and time formats in the chosen language: "13,62 km" / "13.62 km", "4h 1min" / "4h 1m". */
import { t } from './i18n.ts';

const numberFormats = new Map<string, Intl.NumberFormat>();

export function number(value: number, digits = 0): string {
  const key = `${t.locale}|${digits}`;
  let f = numberFormats.get(key);
  if (!f) numberFormats.set(key, (f = new Intl.NumberFormat(t.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f.format(value);
}

/** 14460 → "4h 1min", 2712 → "45min 12s", 42 → "42s" (German units) */
export function duration(seconds: number): string {
  const u = t.units;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}${u.h} ${m}${u.min}`;
  if (m > 0) return s > 0 ? `${m}${u.min} ${s}${u.s}` : `${m}${u.min}`;
  return `${s}${u.s}`;
}

/** Seconds per kilometre → "5:12 /km" */
export function pace(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /km`;
}

export function date(ms: number): string {
  return new Date(ms).toLocaleDateString(t.locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' });
}
