/**
 * App state and the actions on it. The document is deeply reactive; the activity is not (it can
 * hold tens of thousands of samples) and is replaced as a whole when it changes.
 */
import { readActivity, type Activity } from './activity.ts';
import { isActivityFile } from './files.ts';
import { lang, t, type Lang } from './i18n.ts';
import { addImage, forgetImages, getImage, ImageError, processedImage, type ImageKind, type StoredImage } from './images.ts';
import { canvasSize, defaultDoc, docAspect, newImageLayer, normalizeDoc, retitle, type Doc, type ImageLayer, type Layer } from './model.ts';
import { layoutFor, mosaicCount } from './mosaic.ts';
import * as db from './persist.ts';
import { defaultPreset, presetLayers, type PresetId } from './presets.ts';
import * as strava from './strava.ts';
import { clamp, newId } from './util.ts';

export type Tab = 'bg' | 'layers' | 'data' | 'export';

class AppState {
  doc = $state<Doc>(defaultDoc());
  activity = $state.raw<Activity | null>(null);
  /** copy of the stored Strava account; refreshed after every Strava action */
  strava = $state.raw<strava.StravaAccount | null>(strava.readAccount());
  /** the activities offered to choose from, once asked for (not saved) */
  stravaRecent = $state.raw<strava.StravaSummary[] | null>(null);
  /** id of the selected layer */
  selected = $state<string | null>(null);
  /** index of the selected photo cell */
  cell = $state<number | null>(null);
  tab = $state<Tab>('bg');
  /** phone: the image fills the screen, panel and tabs are hidden */
  fullView = $state(false);
  /** bumped when images or fonts have loaded, which are not reactive themselves */
  tick = $state(0);
  /** the saved work has been restored (saving starts only then) */
  ready = $state(false);
  busy = $state(false);
  toast = $state<{ text: string; error: boolean } | null>(null);
  undoCount = $state(0);
  redoCount = $state(0);
  /** follows i18n's setLanguage(); the app re-renders when it changes */
  lang = $state<Lang>(lang);

  get layer(): Layer | null {
    const id = this.selected;
    return id ? (this.doc.layers.find((l) => l.id === id) ?? null) : null;
  }
}

export const app = new AppState();

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function notify(text: string, error = false): void {
  clearTimeout(toastTimer);
  app.toast = { text, error };
  toastTimer = setTimeout(() => (app.toast = null), error ? 7000 : 3500);
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---- Undo / redo: snapshots of the document as JSON ------------------------------------------------

let past: string[] = [];
let future: string[] = [];
let current = '';

function syncHistory() {
  app.undoCount = past.length;
  app.redoCount = future.length;
}

export function resetHistory(json: string): void {
  past = [];
  future = [];
  current = json;
  syncHistory();
}

/** Called (debounced) after every change of the document. */
export function recordHistory(json: string): void {
  if (json === current) return;
  if (current) past.push(current);
  if (past.length > 80) past.shift();
  future = [];
  current = json;
  syncHistory();
}

function restore(json: string) {
  current = json;
  app.doc = JSON.parse(json) as Doc;
  if (app.selected && !app.doc.layers.some((l) => l.id === app.selected)) app.selected = null;
  syncHistory();
}

export function undo(): void {
  recordHistory(JSON.stringify(app.doc)); // a change still waiting for the debounce
  const prev = past.pop();
  if (prev === undefined) return;
  future.push(current);
  restore(prev);
}

export function redo(): void {
  const next = future.pop();
  if (next === undefined) return;
  past.push(current);
  restore(next);
}

// ---- Saving on the device ------------------------------------------------------------------------

export function persistDoc(json: string): void {
  void db.putState('doc', JSON.parse(json)).catch(() => undefined);
}

function referencedImages(doc: Doc): Set<string> {
  const ids = new Set<string>();
  for (const c of doc.background.cells) if (c.photo) ids.add(c.photo);
  for (const l of doc.layers) if (l.type === 'image') ids.add(l.image);
  return ids;
}

/** Brings back the last work (document, images, activity). */
export async function restoreSession(): Promise<void> {
  try {
    const saved = await db.getState<Doc>('doc');
    if (saved) {
      const doc = normalizeDoc(saved);
      const ids = referencedImages(doc);
      await Promise.all(
        [...ids].map(async (id) => {
          const rec = await db.getImageRecord(id);
          if (rec) await addImage(rec.blob, rec.kind, id).catch(() => undefined);
        }),
      );
      app.doc = doc;
      void db.pruneImages(ids).catch(() => undefined);
    }
    const activity = await db.getState<Activity>('activity');
    if (activity) app.activity = activity;
  } catch {
    // storage blocked (private window): start empty
  }
  resetHistory(JSON.stringify(app.doc));
  app.tick++;
  app.ready = true;
  void navigator.storage?.persist?.().catch(() => undefined);
}

/** Starts over; keeps the chosen format and export settings. */
export async function newProject(): Promise<void> {
  const { format, landscape, output } = app.doc;
  app.doc = { ...defaultDoc(), format, landscape, output: { ...output } };
  app.activity = null;
  app.selected = null;
  app.cell = null;
  forgetImages();
  await db.clearAll().catch(() => undefined);
  resetHistory(JSON.stringify(app.doc));
  app.tick++;
}

// ---- Photos and images -----------------------------------------------------------------------------

async function decode(files: Blob[], kind: ImageKind): Promise<StoredImage[]> {
  const out: StoredImage[] = [];
  for (const file of files) {
    try {
      const img = await addImage(file, kind);
      out.push(img);
      void db.putImage(img.id, { kind, blob: file }).catch(() => undefined);
    } catch (e) {
      notify(e instanceof ImageError ? e.message : t.imageFailed(message(e)), true);
    }
  }
  app.tick++;
  return out;
}

export function setCell(index: number, photo: string | null): void {
  const cells = app.doc.background.cells;
  while (cells.length <= index) cells.push({ photo: null, zoom: 1, px: 0, py: 0 });
  cells[index] = { photo, zoom: 1, px: 0, py: 0 };
}

const cellPhoto = (i: number) => {
  const id = app.doc.background.cells[i]?.photo;
  return id && getImage(id) ? id : null;
};

/**
 * Puts photos into the empty cells (the first one into `target` if given). If they do not fit,
 * a layout with more cells is chosen.
 */
export async function addPhotos(files: Blob[], target?: number): Promise<void> {
  app.busy = true;
  try {
    const queue = (await decode(files, 'photo')).map((i) => i.id);
    const bg = app.doc.background;
    if (target !== undefined && queue.length) setCell(target, queue.shift()!);
    const fill = () => {
      const n = mosaicCount(bg.mosaic);
      for (let i = 0; i < n && queue.length; i++) if (!cellPhoto(i)) setCell(i, queue.shift()!);
    };
    fill();
    if (queue.length) {
      const used = Array.from({ length: mosaicCount(bg.mosaic) }, (_, i) => cellPhoto(i)).filter(Boolean).length;
      const next = layoutFor(used + queue.length, docAspect(app.doc) > 1);
      if (mosaicCount(next) > mosaicCount(bg.mosaic)) bg.mosaic = next;
      fill();
    }
    if (queue.length) notify(t.photosNoRoom(queue.length), true);
  } finally {
    app.busy = false;
  }
}

/** Scale at which an image layer fills about three quarters of the image. */
export function fitImageLayer(l: ImageLayer, share = 0.75): void {
  const p = processedImage(l);
  if (!p) return;
  const [W, H] = canvasSize(docAspect(app.doc), 1080);
  const f = 1000 / Math.max(p.w, p.h);
  l.scale = share * Math.min(W / (p.w * f), H / (p.h * f));
}

/** Adds images (e.g. a transparent Strava export) as layers of their own. */
export async function addOverlays(files: Blob[]): Promise<void> {
  app.busy = true;
  try {
    for (const img of await decode(files, 'overlay')) {
      const l = newImageLayer(img.id);
      fitImageLayer(l);
      app.doc.layers.push(l);
      app.selected = l.id;
    }
    if (app.selected) app.tab = 'layers';
  } finally {
    app.busy = false;
  }
}

async function isTransparent(file: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(file, { resizeWidth: 48, resizeHeight: 48 });
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const px = ctx.getImageData(0, 0, 48, 48).data;
    for (let i = 3; i < px.length; i += 4) if (px[i]! < 250) return true;
  } catch {
    // not decodable here; addImage reports it
  }
  return false;
}

/** Dropped or shared files: activities are loaded, see-through images become layers, the rest photos. */
export async function importFiles(files: File[]): Promise<void> {
  const photos: File[] = [];
  const overlays: File[] = [];
  for (const f of files) {
    if (isActivityFile(f)) continue;
    if (!f.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(f.name)) continue;
    if (/png|webp|gif/i.test(f.type || f.name) && (await isTransparent(f))) overlays.push(f);
    else photos.push(f);
  }
  // photos first: they set the format the preset of a new activity is laid out for
  if (photos.length) await addPhotos(photos);
  if (overlays.length) await addOverlays(overlays);
  const activity = files.find(isActivityFile);
  if (activity) await openActivity(activity);
}

// ---- Activity -------------------------------------------------------------------------------------

export async function openActivity(file: File): Promise<void> {
  app.busy = true;
  try {
    const a = await readActivity(file.name, new Uint8Array(await file.arrayBuffer()));
    if (!a.samples.length) throw new Error(t.noSamples);
    useActivity(a);
  } catch (e) {
    notify(message(e), true);
  } finally {
    app.busy = false;
  }
}

function useActivity(a: Activity): void {
  const previous = app.activity;
  app.activity = a;
  void db.putState('activity', a).catch(() => undefined);
  if (!app.doc.layers.some((l) => l.type !== 'image')) {
    applyPreset(defaultPreset(a));
    notify(t.activityLoadedPreset);
  } else {
    followActivity(previous, a);
    notify(t.activityLoaded);
  }
}

/**
 * A preset nobody has touched is laid out again for the activity (title, symbol, the sport's
 * numbers). Otherwise the layers stay where they are and only the title follows.
 */
function followActivity(previous: Activity | null, next: Activity): void {
  if (lastPreset && dataLayersJson() === lastPreset.json) applyPreset(lastPreset.id);
  else retitle(app.doc.layers, previous, next);
}

export function updateActivity(change: Partial<Pick<Activity, 'name' | 'sport'>>): void {
  const previous = app.activity;
  if (!previous) return;
  app.activity = { ...previous, ...change };
  void db.putState('activity', app.activity).catch(() => undefined);
  followActivity(previous, app.activity);
}

export function removeActivity(): void {
  app.activity = null;
  void db.deleteState('activity').catch(() => undefined);
}

// ---- Strava ---------------------------------------------------------------------------------------

async function stravaTask(task: () => Promise<void>): Promise<void> {
  app.busy = true;
  try {
    await task();
  } catch (e) {
    notify(message(e), true);
  } finally {
    app.strava = strava.readAccount();
    if (!app.strava?.tokens) app.stravaRecent = null;
    app.busy = false;
  }
}

/** Leaves the app for Strava's permission page, which returns to it. */
export function connectStrava(clientId: string, clientSecret: string, readAll: boolean): Promise<void> {
  return stravaTask(async () => {
    const url = strava.startLogin(clientId, clientSecret, readAll, new URL('./', location.href).href);
    // a change may still be waiting for the debounce
    if (app.ready) await db.putState('doc', JSON.parse(JSON.stringify(app.doc))).catch(() => undefined);
    location.assign(url);
  });
}

/** Call when the app starts: finishes a sign-in Strava has returned from. */
export async function finishStravaLogin(): Promise<void> {
  const callback = strava.takeCallback();
  if (!callback) return;
  app.tab = 'data';
  await stravaTask(async () => {
    if (await strava.finishLogin(callback)) notify(t.stravaConnectedToast);
    else notify(t.stravaLoginFailed, true);
  });
}

export function loadStravaList(): Promise<void> {
  return stravaTask(async () => {
    app.stravaRecent = await strava.recentActivities(10);
    if (!app.stravaRecent.length) notify(t.stravaNone, true);
  });
}

export function loadStravaActivity(summary: strava.StravaSummary): Promise<void> {
  return stravaTask(async () => useActivity(await strava.fetchActivity(summary)));
}

export function loadStravaLatest(): Promise<void> {
  return stravaTask(async () => {
    const [latest] = await strava.recentActivities(1);
    if (latest) useActivity(await strava.fetchActivity(latest));
    else notify(t.stravaNone, true);
  });
}

/** `forget` also deletes Client ID and Secret. */
export function disconnectStrava(forget = false): Promise<void> {
  return stravaTask(async () => {
    const told = await (forget ? strava.forgetAccount() : strava.disconnect());
    if (!told) notify(t.stravaNotRevoked, true);
  });
}

// ---- Layers ---------------------------------------------------------------------------------------

/**
 * The last preset and its layers as laid out. While they are untouched, a new image format (a
 * first photo, another ratio) lays them out again; positions are relative, so they would
 * otherwise overlap on a shorter image.
 */
let lastPreset: { id: PresetId; aspect: number; json: string } | null = null;
const dataLayersJson = () => JSON.stringify(app.doc.layers.filter((l) => l.type !== 'image'));

/** Replaces the data layers (not images) by those of a preset. */
export function applyPreset(id: PresetId): void {
  const aspect = docAspect(app.doc);
  const layers = presetLayers(id, app.activity, aspect);
  app.doc.layers = [...app.doc.layers.filter((l) => l.type === 'image'), ...layers];
  app.selected = null;
  lastPreset = { id, aspect, json: dataLayersJson() };
}

/** Call when the image's aspect may have changed. */
export function relayoutIfUntouched(): void {
  if (!lastPreset || Math.abs(docAspect(app.doc) - lastPreset.aspect) < 0.005) return;
  if (dataLayersJson() === lastPreset.json) applyPreset(lastPreset.id);
  else lastPreset = null;
}

export function addLayer(layer: Layer): void {
  app.doc.layers.push(layer);
  app.selected = layer.id;
  app.cell = null;
  app.tab = 'layers';
}

export function removeLayer(id: string): void {
  const i = app.doc.layers.findIndex((l) => l.id === id);
  if (i >= 0) app.doc.layers.splice(i, 1);
  if (app.selected === id) app.selected = null;
}

export function duplicateLayer(id: string): void {
  const i = app.doc.layers.findIndex((l) => l.id === id);
  const l = app.doc.layers[i];
  if (!l) return;
  const copy = { ...$state.snapshot(l), id: newId(), x: clamp(l.x + 0.04, 0, 1), y: clamp(l.y + 0.04, 0, 1) } as Layer;
  app.doc.layers.splice(i + 1, 0, copy);
  app.selected = copy.id;
}

/** dir 1: one step to the front, -1: to the back */
export function moveLayer(id: string, dir: 1 | -1): void {
  const layers = app.doc.layers;
  const i = layers.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layers.length) return;
  const [l] = layers.splice(i, 1);
  layers.splice(j, 0, l!);
}
