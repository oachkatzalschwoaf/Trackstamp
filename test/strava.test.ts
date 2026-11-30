import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '../src/lib/activity.ts';
import { setLanguage, t } from '../src/lib/i18n.ts';
import {
  disconnect,
  fetchActivity,
  finishLogin,
  parseCallback,
  readAccount,
  recentActivities,
  startLogin,
  toActivity,
  type StravaAccount,
  type StravaStreams,
  type StravaSummary,
} from '../src/lib/strava.ts';

const KEY = 'trackstamp.strava';
const REDIRECT = 'https://example.test/app/';

const ride: StravaSummary = {
  id: 42,
  name: 'Evening gravel',
  sport_type: 'GravelRide',
  start_date: '2026-05-01T16:00:00Z',
  distance: 500,
  moving_time: 170,
  elapsed_time: 180,
  total_elevation_gain: 30,
  elev_high: 1030,
  elev_low: 1000,
  average_watts: 150,
  device_watts: false,
};

const streams: StravaStreams = {
  time: { data: [0, 60, 120, 180] },
  latlng: { data: [[47.4, 13.0], [47.401, 13.001], [47.402, 13.003], [47.404, 13.004]] },
  distance: { data: [0, 136, 300, 500] },
  altitude: { data: [1000, 1010, 1030, 1012] },
  heartrate: { data: [120, 130, 140, 150] },
  watts: { data: [100, null, 200, 150] },
};

let store: Map<string, string>;
let calls: { url: string; init: RequestInit }[];
let replies: Response[];

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const tokens = (n: number) => json({ access_token: `access${n}`, refresh_token: `refresh${n}`, expires_at: Date.now() / 1000 + 21600 });
const sent = (i: number) => Object.fromEntries(calls[i]!.init.body as URLSearchParams);
const authorization = (i: number) => (calls[i]!.init.headers as Record<string, string>).Authorization;

function connected(expiresIn = 21600): void {
  const account: StravaAccount = {
    clientId: '123',
    clientSecret: 'secret',
    readAll: false,
    tokens: { access: 'access0', refresh: 'refresh0', expires: Date.now() / 1000 + expiresIn },
    login: null,
  };
  store.set(KEY, JSON.stringify(account));
}

beforeEach(() => {
  setLanguage('en', false);
  store = new Map();
  calls = [];
  replies = [];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const reply = replies.shift();
    if (!reply) throw new TypeError('no network');
    return reply;
  });
});

describe('signing in', () => {
  it('asks for read access only', () => {
    for (const [readAll, scope] of [[false, 'activity:read'], [true, 'activity:read_all']] as const) {
      const url = new URL(startLogin(' 123 ', ' secret ', readAll, REDIRECT));
      expect(url.origin + url.pathname).toBe('https://www.strava.com/oauth/authorize');
      expect(url.searchParams.get('scope')).toBe(scope);
      expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT);
      expect(url.search).not.toContain('secret');
      expect(readAccount()?.login?.state).toBe(url.searchParams.get('state'));
    }
    expect(() => startLogin('abc', 'secret', false, REDIRECT)).toThrow(t.stravaBadInput);
  });

  it('reads the answer and removes it from the address', () => {
    const found = parseCallback(`${REDIRECT}?keep=1&state=s&code=c&scope=read,activity:read`);
    expect(found).toEqual({ callback: { state: 's', code: 'c', scope: 'read,activity:read' }, clean: `${REDIRECT}?keep=1` });
    expect(parseCallback(`${REDIRECT}?state=s&error=access_denied`)?.callback.code).toBeNull();
    expect(parseCallback(`${REDIRECT}?shared`)).toBeNull();
  });

  it('exchanges the code for tokens, once', async () => {
    const state = new URL(startLogin('123', 'secret', false, REDIRECT)).searchParams.get('state')!;
    const callback = { state, code: 'c', scope: 'read,activity:read' };
    expect(await finishLogin({ ...callback, state: 'other' })).toBe(false);
    replies = [tokens(1)];
    expect(await finishLogin(callback)).toBe(true);
    expect(sent(0)).toEqual({ client_id: '123', client_secret: 'secret', grant_type: 'authorization_code', code: 'c' });
    expect(readAccount()?.tokens?.refresh).toBe('refresh1');
    expect(await finishLogin(callback)).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('does not connect without permission to read activities', async () => {
    const state = new URL(startLogin('123', 'secret', false, REDIRECT)).searchParams.get('state')!;
    await expect(finishLogin({ state, code: 'c', scope: 'read' })).rejects.toThrow(t.stravaNoScope);
    expect(readAccount()?.tokens).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('revokes the tokens and keeps the application data', async () => {
    connected();
    replies = [new Response(null, { status: 200 })];
    expect(await disconnect()).toBe(true);
    expect(calls[0]!.url).toBe('https://www.strava.com/oauth/revoke');
    expect(authorization(0)).toBe(`Basic ${btoa('123:secret')}`);
    expect(readAccount()).toMatchObject({ clientId: '123', tokens: null });
  });

  it('disconnects on this device when Strava cannot be reached', async () => {
    connected();
    expect(await disconnect()).toBe(false);
    expect(readAccount()?.tokens).toBeNull();
  });
});

describe('tokens', () => {
  it('renews an ended token once and keeps the new refresh token', async () => {
    connected(10);
    replies = [tokens(1), json([]), json([])];
    await Promise.all([recentActivities(1), recentActivities(1)]);
    expect(calls.filter((c) => c.url.endsWith('/oauth/token'))).toHaveLength(1);
    expect(sent(0).refresh_token).toBe('refresh0');
    expect(authorization(1)).toBe('Bearer access1');
    expect(readAccount()?.tokens?.refresh).toBe('refresh1');
  });

  it('renews a refused token and repeats the request', async () => {
    connected();
    replies = [json({}, 401), tokens(1), json([ride])];
    expect(await recentActivities(1)).toHaveLength(1);
    expect(authorization(2)).toBe('Bearer access1');
  });

  it('disconnects when the refresh token is not accepted', async () => {
    connected(10);
    replies = [json({}, 400)];
    await expect(recentActivities(1)).rejects.toThrow(t.stravaExpired);
    expect(readAccount()?.tokens).toBeNull();
  });

  it('stays connected without network or at the request limit', async () => {
    connected(10);
    await expect(recentActivities(1)).rejects.toThrow(t.stravaOffline);
    connected();
    replies = [json({}, 429)];
    await expect(recentActivities(1)).rejects.toThrow(t.stravaLimit);
    expect(readAccount()?.tokens).not.toBeNull();
  });
});

describe('activities', () => {
  it('lists the newest first', async () => {
    connected();
    replies = [json([{ ...ride, id: 1, start_date: '2026-04-01T10:00:00Z' }, ride])];
    expect((await recentActivities(10)).map((a) => a.id)).toEqual([42, 1]);
    expect(calls[0]!.url).toBe('https://www.strava.com/api/v3/athlete/activities?per_page=10');
  });

  it('builds an activity from summary and streams', () => {
    const a = toActivity(ride, streams);
    expect(a).toMatchObject({ name: 'Evening gravel', sport: 'gravel', hasTime: true, start: Date.parse(ride.start_date) });
    expect(a.strava?.id).toBe(42);
    expect(a.samples).toHaveLength(4);
    expect(a.samples[1]).toMatchObject({ t: 60, lat: 47.401, dist: 136, hr: 130, power: null });
    expect(a.summary).toMatchObject({ distance: 500, movingTime: 170, ascent: 30, maxAlt: 1030, avgHr: 135, maxHr: 150 });
    expect(a.summary.descent).toBe(18);
    expect(a.summary.avgPower).toBeUndefined(); // estimated
    expect(track(a)).not.toBeNull();
  });

  it('tells ski tours from skiing', () => {
    expect(toActivity({ ...ride, sport_type: 'BackcountrySki' }, streams).sport).toBe('skitour');
    expect(toActivity({ ...ride, sport_type: 'AlpineSki' }, streams).sport).toBe('ski');
  });

  it('shows power from a power meter', () => {
    const a = toActivity({ ...ride, device_watts: true }, streams);
    expect(a.summary).toMatchObject({ avgPower: 150, maxPower: 200 });
  });

  it('takes a manual entry without samples', async () => {
    connected();
    const manual: StravaSummary = { id: 7, name: 'Gym', sport_type: 'WeightTraining', start_date: ride.start_date, moving_time: 1800, distance: 0, elev_high: 0, elev_low: 0 };
    replies = [json({}, 404), json({ ...manual, calories: 200 })];
    const a = await fetchActivity(manual);
    expect(a.samples).toHaveLength(0);
    expect(a.sport).toBe('other');
    expect(a.summary).toMatchObject({ movingTime: 1800, calories: 200 });
    expect(a.summary.distance).toBeUndefined();
    expect(a.summary.maxAlt).toBeUndefined();
  });
});
