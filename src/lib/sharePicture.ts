/**
 * A share-sized picture of the pour with a small line of credit in the corner.
 * Smaller than Pro's print-ready PNG on purpose: this one is for posting, not printing.
 */
export const SHARE_EDGE = 1080;
const CREDIT = 'Made with Fluid Pour Studio by Lucky Bear';

/** The picture at no more than `edge` pixels on its long side. */
export async function shrinkPicture(picture: Blob, edge: number): Promise<Blob> {
  const bitmap = await createImageBitmap(picture);
  const scale = edge / Math.max(bitmap.width, bitmap.height);
  if (scale >= 1) { bitmap.close(); return picture; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not resize the picture');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(out => (out ? resolve(out) : reject(new Error('Could not resize the picture'))), 'image/jpeg', 0.9));
}

export async function signPicture(picture: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return picture;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(picture); } catch { return picture; }
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) { bitmap.close(); return picture; }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const size = Math.max(14, Math.round(Math.min(canvas.width, canvas.height) * 0.026));
  ctx.font = `600 ${size}px Manrope, system-ui, sans-serif`;
  const pad = Math.round(size * 0.7);
  const w = ctx.measureText(CREDIT).width + pad * 2;
  const h = size + pad * 1.4;
  const x = canvas.width - w - pad;
  const y = canvas.height - h - pad;
  ctx.fillStyle = 'rgba(18,22,20,.72)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2); else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.fillStyle = '#f0ece4';
  ctx.textBaseline = 'middle';
  ctx.fillText(CREDIT, x + pad, y + h / 2);
  return new Promise(resolve => canvas.toBlob(out => resolve(out ?? picture), 'image/jpeg', 0.9));
}
