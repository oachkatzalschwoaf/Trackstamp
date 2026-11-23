/**
 * Keeps the current work on the device (IndexedDB), so a reload, a closed tab or the phone
 * stopping the app in the background loses nothing. Nothing is sent anywhere.
 */
import type { ImageKind } from './images.ts';

const DB_NAME = 'trackstamp';
let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('state');
      req.result.createObjectStore('images');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

async function run<T>(store: 'state' | 'images', mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = op(d.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const putState = (key: string, value: unknown): Promise<unknown> => run('state', 'readwrite', (s) => s.put(value, key));
export const getState = <T>(key: string): Promise<T | undefined> => run<T | undefined>('state', 'readonly', (s) => s.get(key));
export const deleteState = (key: string): Promise<unknown> => run('state', 'readwrite', (s) => s.delete(key));

export interface ImageRecord {
  kind: ImageKind;
  blob: Blob;
}

export const putImage = (id: string, record: ImageRecord): Promise<unknown> => run('images', 'readwrite', (s) => s.put(record, id));
export const getImageRecord = (id: string): Promise<ImageRecord | undefined> => run<ImageRecord | undefined>('images', 'readonly', (s) => s.get(id));

/** Deletes stored images no longer used. */
export async function pruneImages(keep: Set<string>): Promise<void> {
  const keys = await run('images', 'readonly', (s) => s.getAllKeys());
  await Promise.all(keys.filter((k) => !keep.has(String(k))).map((k) => run('images', 'readwrite', (s) => s.delete(k))));
}

export async function clearAll(): Promise<void> {
  await run('state', 'readwrite', (s) => s.clear());
  await run('images', 'readwrite', (s) => s.clear());
}
