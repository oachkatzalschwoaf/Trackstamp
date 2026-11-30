import { zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { climb, readActivity, series, track } from '../src/lib/activity.ts';
import { duration, number } from '../src/lib/format.ts';
import { setLanguage } from '../src/lib/i18n.ts';
import { defaultFields, statValue } from '../src/lib/stats.ts';
import { buildFit, type FitTestMessage } from './fit-builder.ts';

const SEMI = 2 ** 31 / 180;
const T0 = 1_100_000_000; // FIT time stamp (seconds since 1989-12-31)

/** A synthetic gravel ride: four records and a session. */
function gravelRide(): Uint8Array {
  const points = [
    [47.4, 13.0, 1000, 0, 120],
    [47.401, 13.001, 1010, 13600, 130],
    [47.402, 13.003, 1030, 30000, 140],
    [47.404, 13.004, 1012, 50000, 150],
  ] as const;
  const records: FitTestMessage[] = points.map(([lat, lon, alt, distCm, hr], i) => ({
    global: 20,
    fields: [
      [253, 'uint32', T0 + i * 60],
      [0, 'sint32', Math.round(lat * SEMI)],
      [1, 'sint32', Math.round(lon * SEMI)],
      [78, 'uint32', (alt + 500) * 5],
      [5, 'uint32', distCm],
      [3, 'uint8', hr],
    ],
  }));
  const session: FitTestMessage = {
    global: 18,
    fields: [
      [2, 'uint32', T0],
      [5, 'enum', 2], // cycling
      [6, 'enum', 46], // gravel_cycling
      [9, 'uint32', 7_113_000], // 71.13 km in cm
      [7, 'uint32', 15_000_000], // ms
      [8, 'uint32', 14_880_000],
      [22, 'uint16', 2084],
      [11, 'uint16', 3126],
      [20, 'uint16', 185],
    ],
  };
  return buildFit([{ global: 0, fields: [[0, 'enum', 4]] }, ...records, session]);
}

/** A synthetic dive: depth and temperature only, no position, no sport. */
function dive(): Uint8Array {
  const depths = [0, 5000, 12500, 18300, 9000, 3000, 0];
  return buildFit(
    depths.map((mm, i) => ({
      global: 20,
      fields: [
        [253, 'uint32', T0 + i * 300],
        [92, 'uint32', mm],
        [13, 'sint8', i === 3 ? 14 : 17],
      ],
    })),
  );
}

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="test" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
 <metadata><name>Metadata name</name></metadata>
 <trk>
  <name>Persailhorn &amp; Co</name>
  <type>hiking</type>
  <trkseg>
   <trkpt lat="47.5000" lon="12.9000"><ele>1000</ele><time>2026-09-14T06:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>110</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
   <trkpt lat="47.5050" lon="12.9000"><ele>1200</ele><time>2026-09-14T06:20:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
   <trkpt lat="47.5100" lon="12.9050"><ele>1500</ele><time>2026-09-14T07:00:00Z</time></trkpt>
   <trkpt lat="47.5100" lon="12.9050"><ele>1500</ele><time>2026-09-14T07:30:00Z</time></trkpt>
   <trkpt lat="47.5000" lon="12.9000"><ele>1001</ele><time>2026-09-14T08:30:00Z</time></trkpt>
  </trkseg>
 </trk>
</gpx>`;

const bytes = (s: string) => new TextEncoder().encode(s);

beforeAll(() => setLanguage('de', false));

describe('FIT', () => {
  it('reads a gravel ride with its session values', async () => {
    const a = await readActivity('123456789_ACTIVITY.fit', gravelRide());
    expect(a.name).toBe('');
    expect(a.sport).toBe('gravel');
    expect(a.samples).toHaveLength(4);
    expect(a.samples[1]).toMatchObject({ t: 60, alt: 1010, dist: 136, hr: 130 });
    expect(a.samples[0]!.lat).toBeCloseTo(47.4, 6);
    expect(a.start).toBe((T0 + 631065600) * 1000);
    expect(statValue('distance', a)).toBe('71,13 km');
    expect(statValue('ascent', a)).toBe('2.084 m');
    expect(statValue('calories', a)).toBe('3.126 kcal');
    expect(statValue('avgPower', a)).toBe('185 W');
    expect(defaultFields(a, 6)).toEqual(['distance', 'ascent', 'avgSpeed', 'movingTime', 'avgPower', 'calories']);
  });

  it('recognises a dive by its depths', async () => {
    const a = await readActivity('dive.fit', dive());
    expect(a.sport).toBe('dive');
    expect(a.summary.maxDepth).toBeCloseTo(18.3);
    expect(statValue('maxDepth', a)).toBe('18,3 m');
    expect(statValue('diveTime', a)).toBe('30min');
    expect(statValue('minTemp', a)).toBe('14 °C');
    expect(defaultFields(a, 3)).toEqual(['maxDepth', 'diveTime', 'minTemp']);
    expect(track(a)).toBeNull();
    const depth = series(a, 'depth', 'dist');
    expect(depth?.peak).toBeCloseTo(18.3);
    expect(depth?.peakX).toBeCloseTo(0.5);
  });

  it('tells ski tours from skiing', async () => {
    const skiing = (subSport: number) =>
      buildFit([
        { global: 20, fields: [[253, 'uint32', T0]] },
        { global: 18, fields: [[5, 'enum', 13], [6, 'enum', subSport]] },
      ]);
    expect((await readActivity('tour.fit', skiing(37))).sport).toBe('skitour');
    expect((await readActivity('resort.fit', skiing(38))).sport).toBe('ski');
    const gpx = async (type: string) => (await readActivity('x.gpx', bytes(GPX.replace('hiking', type)))).sport;
    expect(await gpx('backcountry_skiing')).toBe('skitour');
    expect(await gpx('Skitour')).toBe('skitour');
    expect(await gpx('resort_skiing')).toBe('ski');
  });

  it('takes the FIT file out of a Garmin Connect ZIP', async () => {
    const zip = zipSync({ 'readme.txt': bytes('x'), '123_ACTIVITY.fit': gravelRide() });
    const a = await readActivity('export.zip', zip);
    expect(a.sport).toBe('gravel');
  });
});

describe('GPX', () => {
  it('reads name, sport, heart rate and computes the summary', async () => {
    const a = await readActivity('track.gpx', bytes(GPX));
    expect(a.name).toBe('Persailhorn & Co');
    expect(a.sport).toBe('hike');
    expect(a.hasTime).toBe(true);
    expect(a.samples).toHaveLength(5);
    expect(a.samples[1]!.hr).toBe(140);
    expect(a.summary.ascent).toBe(500);
    expect(a.summary.descent).toBe(499);
    expect(a.summary.maxAlt).toBe(1500);
    expect(a.summary.elapsedTime).toBe(9000);
    // the 30 minutes standing at the top do not count
    expect(a.summary.movingTime).toBe(7200);
    expect(a.summary.distance).toBeGreaterThan(1500);
    const tr = track(a)!;
    expect(tr.pts.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(tr.aspect).toBeGreaterThan(0);
  });

  it('rejects unknown files', async () => {
    await expect(readActivity('x.txt', bytes('hello'))).rejects.toThrow('Unbekanntes Format');
  });
});

describe('formats', () => {
  it('writes times and numbers like Strava, in both languages', () => {
    setLanguage('de', false);
    expect(duration(14460)).toBe('4h 1min');
    expect(duration(2712)).toBe('45min 12s');
    expect(number(1554)).toBe('1.554');
    setLanguage('en', false);
    expect(duration(14460)).toBe('4h 1m');
    expect(number(13.62, 2)).toBe('13.62');
    setLanguage('de', false);
  });

  it('counts climbs above the noise threshold only', () => {
    expect(climb([100, 101, 99, 102, 110, 108, 120], 3)).toEqual([20, 0]);
  });
});
