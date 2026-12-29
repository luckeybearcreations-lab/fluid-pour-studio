/**
 * Where saved pours live on this device: the browser's large storage (IndexedDB).
 * It holds full-detail pictures and has room for hundreds of them, unlike
 * localStorage, which stops at about 5 MB. The list (name, date, small picture)
 * is kept apart from the full pictures so opening My pours stays quick.
 */
export interface StoredPour {
  id: string; name: string; date: string; thumb: string;
  /** Sorts the list, newest first. */
  savedAt: number;
}
interface StoredPicture { id: string; type: string; bytes: ArrayBuffer }

const DB_NAME = 'lbfps';
const POURS = 'pours';
const PICTURES = 'pictures';
// Some browsers have been known never to answer an open request.
const OPEN_TIMEOUT = 5000;
/** Set while this device has pours in the large storage, so other code can tell without opening it. */
export const HAS_POURS_KEY = 'lbfps_has_pours';

let opening: Promise<IDBDatabase> | null = null;

function openStore(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Storage did not open')), OPEN_TIMEOUT);
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(POURS, { keyPath: 'id' });
      request.result.createObjectStore(PICTURES, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      // Let go when another tab needs it or the browser closes it; the next call opens it again.
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
    request.onerror = () => { clearTimeout(timer); reject(request.error ?? new Error('Storage did not open')); };
  }).catch(error => { opening = null; throw error; });
  return opening;
}

/** Runs one all-or-nothing change or read. Settles only once the browser has finished it. */
async function run<T>(mode: IDBTransactionMode, work: (pours: IDBObjectStore, pictures: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const start = async () => (await openStore()).transaction([POURS, PICTURES], mode);
  // Phones can close the storage while the app is in the background: open it again once.
  const tx = await start().catch(() => { opening = null; return start(); });
  return new Promise((resolve, reject) => {
    let request: IDBRequest<T> | void;
    try { request = work(tx.objectStore(POURS), tx.objectStore(PICTURES)); }
    // Undo the part that did go in, so a pour is never listed without its picture.
    catch (error) { tx.abort(); reject(error); return; }
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    // Any failure, a full device included, undoes the whole change and ends up here.
    tx.onabort = () => reject(tx.error ?? new Error('Storage change was undone'));
  });
}

function markHasPours(has: boolean) {
  try {
    if (has) localStorage.setItem(HAS_POURS_KEY, '1');
    else localStorage.removeItem(HAS_POURS_KEY);
  } catch { /* storage blocked or full: only a hint */ }
}

/** True when the large storage can be used on this device. */
export async function storeWorks(): Promise<boolean> {
  try { await openStore(); return true; } catch { return false; }
}

export async function listPours(): Promise<StoredPour[]> {
  const pours = await run<StoredPour[]>('readonly', store => store.getAll()) ?? [];
  markHasPours(pours.length > 0);
  return pours.sort((a, b) => b.savedAt - a.savedAt);
}

/** Saves pours with their pictures: all of them, or none if anything goes wrong. */
export async function addPours(entries: { pour: StoredPour; picture: Blob }[]): Promise<void> {
  if (!entries.length) return;
  // Pictures are kept as plain bytes, which every browser stores reliably.
  const pictures: StoredPicture[] = await Promise.all(entries.map(async ({ pour, picture }) => ({ id: pour.id, type: picture.type, bytes: await picture.arrayBuffer() })));
  await run('readwrite', (pourStore, pictureStore) => {
    entries.forEach(({ pour }) => pourStore.put(pour));
    pictures.forEach(picture => pictureStore.put(picture));
  });
  markHasPours(true);
}

export async function readPicture(id: string): Promise<Blob | null> {
  const found = await run<StoredPicture | undefined>('readonly', (_pours, pictures) => pictures.get(id));
  return found ? new Blob([found.bytes], { type: found.type }) : null;
}

export async function removePour(id: string): Promise<void> {
  await run('readwrite', (pours, pictures) => { pours.delete(id); pictures.delete(id); });
}
