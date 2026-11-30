/**
 * Optional Strava connection. The browser talks to Strava itself, there is no server in between.
 * Each user brings their own API application (strava.com/settings/api): its Client ID and Secret
 * and the tokens stay in localStorage on the device and are only sent to Strava. Only read access
 * is asked for. No DOM access on loading, so it runs in tests.
 *
 * Strava has no download of the original file: an activity is built from its summary and its
 * streams (the samples along the way).
 */
import { complete, emptySample, type Activity, type Sample, type Sport, type Summary } from './activity.ts';
import { t } from './i18n.ts';

const API = 'https://www.strava.com/api/v3';
const AUTHORIZE = 'https://www.strava.com/oauth/authorize';
const TOKEN = `${API}/oauth/token`;
const REVOKE = 'https://www.strava.com/oauth/revoke';
const STORAGE_KEY = 'trackstamp.strava';
/** a sign-in not finished within this time is dropped */
const LOGIN_LIFETIME = 60 * 60 * 1000;

export interface StravaTokens {
  access: string;
  /** replaced by Strava now and then; the old one stops working at once */
  refresh: string;
  /** end of the access token, seconds since 1970 */
  expires: number;
}

export interface StravaAccount {
  clientId: string;
  clientSecret: string;
  /** also activities only their owner sees, and hidden map areas (activity:read_all) */
  readAll: boolean;
  /** null: not connected */
  tokens: StravaTokens | null;
  /** a sign-in on its way through strava.com */
  login: { state: string; at: number } | null;
}

/** The parts of Strava's activity (summary and details) that are used. */
export interface StravaSummary {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date: string;
  distance?: number;
  moving_time?: number;
  elapsed_time?: number;
  total_elevation_gain?: number;
  elev_high?: number;
  elev_low?: number;
  average_speed?: number;
  max_speed?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_cadence?: number;
  /** false: Strava estimated the power */
  device_watts?: boolean;
  average_watts?: number;
  max_watts?: number;
  weighted_average_watts?: number;
  calories?: number;
  device_name?: string;
}

const STREAM_KEYS = ['time', 'latlng', 'distance', 'altitude', 'velocity_smooth', 'heartrate', 'cadence', 'watts', 'temp'] as const;

export type StravaStreams = Partial<Record<(typeof STREAM_KEYS)[number], { data: unknown[] }>>;

export class StravaError extends Error {}

// ---- The account on this device --------------------------------------------------------------

export function readAccount(): StravaAccount | null {
  try {
    const a = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as StravaAccount | null;
    return a && typeof a.clientId === 'string' && typeof a.clientSecret === 'string' ? a : null;
  } catch {
    return null; // storage blocked or damaged
  }
}

function save(account: StravaAccount): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(account));
  } catch {
    throw new StravaError(t.stravaNoStorage);
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** One change of the tokens at a time, also across tabs: a used refresh token is gone. */
function exclusive<T>(op: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => (globalThis.navigator?.locks ? await navigator.locks.request(STORAGE_KEY, op) : await op());
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

// ---- Requests --------------------------------------------------------------------------------

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new StravaError(t.stravaOffline);
  }
}

function failure(status: number): StravaError {
  if (status === 401) return new StravaError(t.stravaExpired);
  if (status === 403) return new StravaError(t.stravaForbidden);
  if (status === 429) return new StravaError(t.stravaLimit);
  return new StravaError(t.stravaFailed(status));
}

async function body<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw failure(response.status);
  }
}

/** `rejected` is thrown when Strava does not accept the code, the refresh token or the secret. */
async function requestTokens(a: StravaAccount, grant: Record<string, string>, rejected: () => StravaError): Promise<StravaTokens> {
  const response = await send(TOKEN, {
    method: 'POST',
    body: new URLSearchParams({ client_id: a.clientId, client_secret: a.clientSecret, ...grant }),
  });
  if (response.status === 400 || response.status === 401) throw rejected();
  if (!response.ok) throw failure(response.status);
  const r = await body<{ access_token?: string; refresh_token?: string; expires_at?: number }>(response);
  if (!r.access_token || !r.refresh_token || !r.expires_at) throw failure(response.status);
  return { access: r.access_token, refresh: r.refresh_token, expires: r.expires_at };
}

// ---- Signing in and out ----------------------------------------------------------------------

/** Remembers the application's data and returns the address of Strava's permission page. */
export function startLogin(clientId: string, clientSecret: string, readAll: boolean, redirectUri: string): string {
  const id = clientId.trim();
  const secret = clientSecret.trim();
  if (!/^\d+$/.test(id) || !/^[!-~]+$/.test(secret)) throw new StravaError(t.stravaBadInput);
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  save({ clientId: id, clientSecret: secret, readAll, tokens: null, login: { state, at: Date.now() } });
  const query = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri,
    response_type: 'code',
    approval_prompt: 'force',
    scope: readAll ? 'activity:read_all' : 'activity:read',
    state,
  });
  return `${AUTHORIZE}?${query}`;
}

export interface Callback {
  state: string;
  /** null when access was refused */
  code: string | null;
  /** the permissions granted, comma separated */
  scope: string;
}

/** Strava's answer in an address, if there is one, and the address without it. */
export function parseCallback(href: string): { callback: Callback; clean: string } | null {
  const url = new URL(href);
  const q = url.searchParams;
  const state = q.get('state');
  const code = q.get('code');
  if (!state || (!code && !q.has('error'))) return null;
  const callback = { state, code, scope: q.get('scope') ?? '' };
  for (const key of ['state', 'code', 'scope', 'error']) q.delete(key);
  return { callback, clean: url.href };
}

/** Takes Strava's answer out of the address bar; null when the app was opened otherwise. */
export function takeCallback(): Callback | null {
  const found = parseCallback(location.href);
  if (!found) return null;
  history.replaceState(history.state, '', found.clean);
  return found.callback;
}

/** Finishes a sign-in. False when the answer belongs to no sign-in started here. */
export function finishLogin(callback: Callback): Promise<boolean> {
  return exclusive(async () => {
    const a = readAccount();
    const login = a?.login;
    if (!a || !login || login.state !== callback.state || Date.now() - login.at > LOGIN_LIFETIME) return false;
    save({ ...a, login: null });
    if (!callback.code) throw new StravaError(t.stravaDenied);
    const scopes = callback.scope.split(/[ ,]+/);
    const readAll = scopes.includes('activity:read_all');
    if (!readAll && !scopes.includes('activity:read')) throw new StravaError(t.stravaNoScope);
    const tokens = await requestTokens(a, { grant_type: 'authorization_code', code: callback.code }, () => new StravaError(t.stravaLoginFailed));
    save({ ...a, readAll, tokens, login: null });
    return true;
  });
}

/** Ends the connection, keeping Client ID and Secret. False when Strava could not be told. */
export function disconnect(): Promise<boolean> {
  return exclusive(async () => {
    const a = readAccount();
    if (!a?.tokens) return true;
    save({ ...a, tokens: null, login: null });
    try {
      const response = await send(REVOKE, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${a.clientId}:${a.clientSecret}`)}` },
        body: new URLSearchParams({ token: a.tokens.refresh }),
      });
      return response.ok;
    } catch {
      return false;
    }
  });
}

/** Ends the connection and deletes everything stored about it. */
export async function forgetAccount(): Promise<boolean> {
  const told = await disconnect();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    throw new StravaError(t.stravaNoStorage);
  }
  return told;
}

/** A valid access token, renewed when it is about to end or Strava has just `refused` it. */
function accessToken(refused?: string): Promise<string> {
  return exclusive(async () => {
    const a = readAccount();
    if (!a?.tokens) throw new StravaError(t.stravaExpired);
    const { access, refresh, expires } = a.tokens;
    if (access !== refused && expires - Date.now() / 1000 > 60) return access;
    const tokens = await requestTokens(a, { grant_type: 'refresh_token', refresh_token: refresh }, () => {
      save({ ...a, tokens: null });
      return new StravaError(t.stravaExpired);
    });
    save({ ...a, tokens });
    return tokens.access;
  });
}

// ---- Activities ------------------------------------------------------------------------------

/** null for "not found" */
async function get<T>(path: string): Promise<T | null> {
  const request = (token: string) => send(API + path, { headers: { Authorization: `Bearer ${token}` } });
  const token = await accessToken();
  let response = await request(token);
  if (response.status === 401) response = await request(await accessToken(token));
  if (response.status === 404) return null;
  if (!response.ok) throw failure(response.status);
  return body<T>(response);
}

/** The newest activities, newest first: one request. */
export async function recentActivities(count: number): Promise<StravaSummary[]> {
  const list = (await get<StravaSummary[]>(`/athlete/activities?per_page=${count}`)) ?? [];
  return list.sort((a, b) => Date.parse(b.start_date) - Date.parse(a.start_date));
}

/** One activity with its samples: two requests. */
export async function fetchActivity(summary: StravaSummary): Promise<Activity> {
  const [streams, details] = await Promise.all([
    // manual entries have no streams
    get<StravaStreams>(`/activities/${summary.id}/streams?keys=${STREAM_KEYS.join(',')}&key_by_type=true`),
    // only adds calories and the device: the activity is usable without them
    get<StravaSummary>(`/activities/${summary.id}`).catch(() => null),
  ]);
  return toActivity({ ...summary, ...details }, streams ?? {});
}

const SPORTS: Record<string, Sport> = {
  Run: 'run',
  TrailRun: 'run',
  VirtualRun: 'run',
  Ride: 'ride',
  EBikeRide: 'ride',
  VirtualRide: 'ride',
  Velomobile: 'ride',
  Handcycle: 'ride',
  GravelRide: 'gravel',
  MountainBikeRide: 'mtb',
  EMountainBikeRide: 'mtb',
  Hike: 'hike',
  Snowshoe: 'hike',
  Walk: 'walk',
  AlpineSki: 'ski',
  BackcountrySki: 'skitour',
  NordicSki: 'ski',
  RollerSki: 'ski',
  Snowboard: 'ski',
  RockClimbing: 'climb',
  Swim: 'swim',
};

export const stravaSport = (a: StravaSummary): Sport => SPORTS[a.sport_type ?? a.type ?? ''] ?? 'other';

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Strava's values win, as a file's summary does; the rest is computed from the samples. */
export function toActivity(a: StravaSummary, streams: StravaStreams): Activity {
  const column = (key: (typeof STREAM_KEYS)[number]): unknown[] => streams[key]?.data ?? [];
  const count = Math.max(0, ...STREAM_KEYS.map((k) => column(k).length));
  const times = column('time');
  const hasTime = count === 0 || times.length > 0;
  // estimated power is not shown as if it had been measured
  const measured = a.device_watts === true;

  const samples: Sample[] = Array.from({ length: count }, (_, i) => {
    const s = emptySample(hasTime ? (finite(times[i]) ?? 0) - (finite(times[0]) ?? 0) : i);
    const position = column('latlng')[i];
    if (Array.isArray(position)) {
      s.lat = finite(position[0]);
      s.lon = finite(position[1]);
      if (s.lat === null || s.lon === null) s.lat = s.lon = null;
    }
    s.alt = finite(column('altitude')[i]);
    s.dist = finite(column('distance')[i]);
    s.hr = finite(column('heartrate')[i]);
    s.speed = finite(column('velocity_smooth')[i]);
    s.power = measured ? finite(column('watts')[i]) : null;
    s.cad = finite(column('cadence')[i]);
    s.temp = finite(column('temp')[i]);
    return s;
  });

  const summary: Summary = {};
  const positive = (key: keyof Summary, value: number | undefined) => {
    if (value !== undefined && Number.isFinite(value) && value > 0) summary[key] = value;
  };
  positive('distance', a.distance);
  positive('movingTime', a.moving_time);
  positive('elapsedTime', a.elapsed_time);
  positive('avgSpeed', a.average_speed);
  positive('maxSpeed', a.max_speed);
  positive('avgHr', a.average_heartrate);
  positive('maxHr', a.max_heartrate);
  positive('avgCadence', a.average_cadence);
  positive('calories', a.calories);
  positive('ascent', a.total_elevation_gain);
  if (measured) {
    positive('avgPower', a.average_watts);
    positive('maxPower', a.max_watts);
    positive('normPower', a.weighted_average_watts);
  }
  // without any height Strava may send zeros
  if (a.elev_high !== undefined && a.elev_low !== undefined && (a.elev_high !== 0 || a.elev_low !== 0)) {
    summary.maxAlt = a.elev_high;
    summary.minAlt = a.elev_low;
  }

  const start = Date.parse(a.start_date);
  return complete({
    name: a.name?.trim() ?? '',
    sport: stravaSport(a),
    start: Number.isFinite(start) ? start : null,
    hasTime,
    samples,
    summary,
    strava: { id: a.id, device: a.device_name },
  });
}
