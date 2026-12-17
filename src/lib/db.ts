// Tiny IndexedDB wrapper. Everything the app saves lives in the browser's
// IndexedDB (no server). Use Settings → Backup to export/import a JSON file.

const DB_NAME = 'bf-companion';
const DB_VERSION = 1;
export type StoreName = 'characters' | 'maps' | 'monsters' | 'kv';
const STORES: StoreName[] = ['characters', 'maps', 'monsters', 'kv'];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export function dbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  return tx(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
}

export function dbPut<T>(store: StoreName, key: string, value: T): Promise<IDBValidKey> {
  return tx(store, 'readwrite', (s) => s.put(value, key));
}

export function dbDelete(store: StoreName, key: string): Promise<undefined> {
  return tx(store, 'readwrite', (s) => s.delete(key) as IDBRequest<undefined>);
}

export function dbAll<T>(store: StoreName): Promise<T[]> {
  return tx(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
}

export function dbKeys(store: StoreName): Promise<string[]> {
  return tx(store, 'readonly', (s) => s.getAllKeys() as IDBRequest<string[]>);
}

export function dbClear(store: StoreName): Promise<undefined> {
  return tx(store, 'readwrite', (s) => s.clear() as IDBRequest<undefined>);
}

export async function exportAll(): Promise<Record<string, Record<string, unknown>>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const store of STORES) {
    const keys = await dbKeys(store);
    out[store] = {};
    for (const k of keys) out[store][k] = await dbGet(store, k);
  }
  return out;
}

export async function importAll(data: Record<string, Record<string, unknown>>, replace: boolean) {
  for (const store of STORES) {
    if (!data[store]) continue;
    if (replace) await dbClear(store);
    for (const [k, v] of Object.entries(data[store])) await dbPut(store, k, v);
  }
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Read a File as a data URL (used for token / portrait / background images). */
export function fileToDataUrl(file: File, maxSize = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const src = reader.result as string;
      if (!maxSize || file.type === 'image/gif') return resolve(src);
      // Downscale large images so saves stay small.
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        if (scale >= 1) return resolve(src);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function downloadFile(name: string, content: string | Blob, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}
