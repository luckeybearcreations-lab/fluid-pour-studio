import { isCloudConfigured, supabase } from '@/lib/supabase';
import { HAS_POURS_KEY, addPours, listPours, readPicture, removePour, storeWorks } from '@/lib/pourStore';

export interface GalleryItem {
  id: string; name: string; date: string; thumb: string; local?: boolean;
  /** The full picture, when the list already carries it. Use pourPicture() to get it either way. */
  full?: string;
}
type Snapshot = { full: string; thumb: string };
type OldPour = GalleryItem & { full: string };

const STORAGE_KEY = 'lbfps_gallery_v2';
const LEGACY_STORAGE_KEY = 'lbfps_gallery_v1';
const BUCKET = 'pour-images';
const formatDate = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const cleanName = (name: string) => name.replace(/[<>]/g, '').trim().slice(0, 80) || 'Untitled pour';

// Pours saved before Dec 2026 were kept in localStorage. They are copied into the large
// storage. The old copy is never cleared: it is a backup, and it keeps those pours showing
// if the app is ever put back to an older version.
// Below this much free room, a save warns that the device is filling up.
const LOW_ROOM_BYTES = 50 * 1024 * 1024;
const NO_ROOM = 'Not saved: this device is out of room. Delete or download some pours, then try again.';

function readOld(): OldPour[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(i => i?.id && i?.full && i?.thumb).map(i => ({ ...i, local: true }));
  } catch { return []; }
}

function writeOld(items: OldPour[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.map(({ local: _local, ...rest }) => rest)));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    return true;
  } catch { return false; }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(',');
  if (!b64) throw new Error('Invalid artwork data');
  const mime = meta.match(/data:(.*?);/)?.[1] || 'image/jpeg';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// Keeps the list in saving order even for saves in the same instant or after the clock is set back.
let newestSave = 0;

/** Copies pours from the old storage that the large storage doesn't have yet. */
async function copyOldPours() {
  const old = readOld();
  if (!old.length) return;
  const have = new Set((await listPours()).map(p => p.id));
  const now = Date.now();
  const missing: { pour: Parameters<typeof addPours>[0][number]['pour']; picture: Blob }[] = [];
  old.forEach((item, index) => {
    if (have.has(item.id)) return;
    try {
      // The old list is newest first and has no exact dates, so its order is kept instead.
      missing.push({ pour: { id: item.id, name: item.name, date: item.date, thumb: item.thumb, savedAt: now - index }, picture: dataUrlToBlob(item.full) });
    } catch { /* damaged save: it stays in the old copy */ }
  });
  try {
    await addPours(missing);
    if (missing.length) keepSafe();
  } catch { /* no room or storage blocked: the old copy stays, and listLocal still shows it */ }
}

/** Every pour kept on this device, newest first. `failed` means some may be missing from the list. */
async function listLocal(): Promise<{ items: GalleryItem[]; failed: boolean }> {
  try {
    await copyOldPours();
    const stored = await listPours();
    newestSave = Math.max(newestSave, stored[0]?.savedAt ?? 0);
    const items: GalleryItem[] = stored.map(({ savedAt: _savedAt, ...pour }) => ({ ...pour, local: true }));
    const ids = new Set(items.map(i => i.id));
    return { items: [...items, ...readOld().filter(i => !ids.has(i.id))], failed: false };
  } catch {
    let hadPours = false;
    try { hadPours = Boolean(localStorage.getItem(HAS_POURS_KEY)); } catch { /* storage blocked */ }
    return { items: readOld(), failed: hadPours };
  }
}

/** The full picture of a saved pour. */
export async function pourPicture(item: GalleryItem): Promise<Blob> {
  if (item.full?.startsWith('data:')) return dataUrlToBlob(item.full);
  if (item.full) {
    const res = await fetch(item.full);
    if (!res.ok) throw new Error('Could not open that pour');
    return res.blob();
  }
  const picture = await readPicture(item.id);
  if (!picture) throw new Error('Could not open that pour');
  return picture;
}

/** Asks the browser not to clear saved pours by itself. Firefox shows a pop-up for this, so it is skipped there. */
function keepSafe() {
  if (/firefox/i.test(navigator.userAgent)) return;
  navigator.storage?.persist?.().catch(() => undefined);
}

async function roomIsLow(): Promise<boolean> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota !== undefined && usage !== undefined && quota - usage < LOW_ROOM_BYTES;
  } catch { return false; }
}

async function removeObjects(paths: string[]) {
  if (!paths.length) return;
  await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined);
}

async function uploadPour(name: string, snap: Snapshot): Promise<GalleryItem> {
  if (!isCloudConfigured) throw new Error('Cloud storage is not configured');
  const id = crypto.randomUUID();
  const paths = [`${id}/full.jpg`, `${id}/thumb.jpg`];
  const uploaded: string[] = [];
  try {
    const fullRes = await supabase.storage.from(BUCKET).upload(paths[0], dataUrlToBlob(snap.full), { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (fullRes.error) throw fullRes.error;
    uploaded.push(paths[0]);
    const thumbRes = await supabase.storage.from(BUCKET).upload(paths[1], dataUrlToBlob(snap.thumb), { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (thumbRes.error) throw thumbRes.error;
    uploaded.push(paths[1]);

    const fullUrl = supabase.storage.from(BUCKET).getPublicUrl(paths[0]).data.publicUrl;
    const thumbUrl = supabase.storage.from(BUCKET).getPublicUrl(paths[1]).data.publicUrl;
    const { data, error } = await supabase.from('pours').insert({ id, name: cleanName(name), thumb_url: thumbUrl, full_url: fullUrl }).select('id, name, created_at').single();
    if (error) throw error;
    return { id: data.id, name: data.name, date: formatDate(data.created_at), thumb: thumbUrl, full: fullUrl };
  } catch (error) {
    await removeObjects(uploaded);
    throw error;
  }
}

export async function fetchPours(): Promise<{ items: GalleryItem[]; offline: boolean; failed: boolean }> {
  const { items: local, failed } = await listLocal();
  if (!isCloudConfigured) return { items: local, offline: true, failed };
  try {
    const { data, error } = await supabase.from('pours').select('id, name, thumb_url, full_url, created_at').order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    const cloud: GalleryItem[] = (data || []).map(row => ({ id: row.id, name: row.name, date: formatDate(row.created_at), thumb: row.thumb_url, full: row.full_url }));
    const cloudIds = new Set(cloud.map(i => i.id));
    return { items: [...local.filter(i => !cloudIds.has(i.id)), ...cloud], offline: false, failed };
  } catch { return { items: local, offline: true, failed }; }
}

/** The name for the next saved pour: one past the highest number in use, so a delete never leads to two alike. */
export function nextPourName(items: Pick<GalleryItem, 'name'>[]): string {
  const highest = items.reduce((top, { name }) => Math.max(top, Number(/^Pour #(\d{1,9})$/.exec(name)?.[1] ?? 0)), 0);
  return `Pour #${highest + 1}`;
}

/**
 * Saves a pour. `snapshot(true)` gives the picture at full detail, which the large storage has
 * room for; on a device without that storage the screen-sized picture is kept instead.
 */
export async function savePour(name: string, snapshot: (full: boolean) => Snapshot | null | undefined): Promise<{ item: GalleryItem; offline: boolean; lowRoom: boolean }> {
  const big = await storeWorks();
  // A weak graphics chip may not manage the big picture; a smaller one still beats no save.
  const full = big || isCloudConfigured;
  const snap = snapshot(full) ?? (full ? snapshot(false) : null);
  if (!snap) throw new Error('Could not make a picture of this pour. Please try again.');
  if (isCloudConfigured) {
    try { return { item: await uploadPour(name, snap), offline: false, lowRoom: false }; } catch { /* keep it on this device */ }
  }
  const now = Date.now();
  const savedAt = newestSave = Math.max(now, newestSave + 1);
  const pour = { id: `local-${crypto.randomUUID()}`, name: cleanName(name), date: formatDate(new Date(now).toISOString()), thumb: snap.thumb };
  const saveSmall = () => {
    const small = full ? snapshot(false) : snap;
    if (!small) throw new Error('Could not save your pour. Please try again.');
    const item: OldPour = { ...pour, full: small.full, local: true };
    if (!writeOld([item, ...readOld()])) throw new Error(NO_ROOM);
    return { item, offline: true, lowRoom: false };
  };
  if (!big) return saveSmall();
  try { await addPours([{ pour: { ...pour, savedAt }, picture: dataUrlToBlob(snap.full) }]); }
  catch (error) {
    if ((error as Error | null)?.name === 'QuotaExceededError') throw new Error(NO_ROOM);
    // The large storage opens but won't take it. The next visit copies this one over if it can.
    return saveSmall();
  }
  keepSafe();
  return { item: { ...pour, local: true }, offline: true, lowRoom: await roomIsLow() };
}

async function deleteLocal(id: string) {
  // Out of the old copy first, or the pour would be copied back in the next time.
  const old = readOld();
  if (old.some(i => i.id === id) && !writeOld(old.filter(i => i.id !== id))) throw new Error('Could not update local gallery');
  if (await storeWorks()) await removePour(id);
}

export async function deletePour(item: GalleryItem): Promise<void> {
  if (item.local) { await deleteLocal(item.id); return; }
  const { error } = await supabase.from('pours').delete().eq('id', item.id);
  if (error) throw error;
  await removeObjects([`${item.id}/full.jpg`, `${item.id}/thumb.jpg`]);
}

export async function syncLocalPours(): Promise<number> {
  if (!isCloudConfigured) return 0;
  let synced = 0;
  for (const item of (await listLocal()).items) {
    try {
      await uploadPour(item.name, { full: await blobToDataUrl(await pourPicture(item)), thumb: item.thumb });
      await deleteLocal(item.id);
      synced++;
    } catch { /* still on this device; the next sync tries again */ }
  }
  return synced;
}
