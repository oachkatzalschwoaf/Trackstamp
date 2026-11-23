/**
 * Files shared to the installed app from other apps (Web Share Target; Android). The manifest
 * sends them as a POST to `SHARE_ACTION`; the service worker (pwa.ts) keeps them in the cache
 * `SHARE_CACHE` and opens the app with `?shared`; the app takes them from there once.
 *
 * pwa.ts imports the constants at build time, so nothing here may touch the DOM on loading.
 */
export const SHARE_ACTION = 'share-target';
export const SHARE_CACHE = 'shared-files';
export const SHARE_PARAM = 'shared';
/** header carrying the file name in the cache */
export const SHARE_NAME_HEADER = 'X-File-Name';

/**
 * What the share sheet offers the app for. FIT files have no registered type, Android sends
 * them as octet-stream, so that is in the list too.
 */
export const SHARE_ACCEPT = [
  'image/*',
  '.fit',
  '.gpx',
  '.tcx',
  '.zip',
  'application/vnd.ant.fit',
  'application/fit',
  'application/octet-stream',
  'application/gpx+xml',
  'application/vnd.garmin.tcx+xml',
  'application/xml',
  'text/xml',
  'application/zip',
  'application/x-zip-compressed',
];

/** The files shared to the app, taken out of the cache; none when the app was opened otherwise. */
export async function takeSharedFiles(): Promise<File[]> {
  const url = new URL(location.href);
  if (!url.searchParams.has(SHARE_PARAM)) return [];
  // a reload must not import them again
  url.searchParams.delete(SHARE_PARAM);
  history.replaceState(history.state, '', url.href);
  try {
    const cache = await caches.open(SHARE_CACHE);
    const files: File[] = [];
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      const name = decodeURIComponent(response.headers.get(SHARE_NAME_HEADER) ?? 'shared');
      files.push(new File([await response.blob()], name, { type: response.headers.get('Content-Type') ?? '' }));
    }
    await caches.delete(SHARE_CACHE);
    return files;
  } catch {
    return [];
  }
}
