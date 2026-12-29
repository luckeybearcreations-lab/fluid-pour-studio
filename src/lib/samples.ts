/** A ready-made pour that a new artist can load and paint over. */
export interface SamplePour {
  id: string; name: string; thumb: string; full: string;
}

/** Lucky Bear pours that ship with the app (public/samples). */
export const SAMPLE_POURS: SamplePour[] = [
  { id: 'sample-pour-13', name: 'Pour 13', thumb: '/samples/pour-13-thumb.jpg', full: '/samples/pour-13.jpg' },
  { id: 'sample-pour-8', name: 'Pour 8', thumb: '/samples/pour-8-thumb.jpg', full: '/samples/pour-8.jpg' },
];

/** The part of a picture to use so that it fills a canvas of another shape without stretching. */
export function coverCrop(imageW: number, imageH: number, targetW: number, targetH: number) {
  const scale = Math.max(targetW / imageW, targetH / imageH);
  const w = targetW / scale;
  const h = targetH / scale;
  return { x: (imageW - w) / 2, y: (imageH - h) / 2, w, h };
}

/**
 * A sample cut to the shape of the canvas on screen. The canvas stretches a loaded
 * picture to fit, which is right for a saved pour (same shape) but would squash a
 * sample. On a wide canvas the picture is turned on its side, so more of it shows.
 */
export async function samplePicture(sample: SamplePour, canvasW: number, canvasH: number): Promise<string> {
  const img = new Image();
  img.src = sample.full;
  await img.decode();
  const sideways = (canvasW > canvasH) !== (img.naturalWidth > img.naturalHeight);
  // The canvas shape, as seen by the picture before it is turned.
  const [w, h] = sideways ? [canvasH, canvasW] : [canvasW, canvasH];
  const crop = coverCrop(img.naturalWidth, img.naturalHeight, Math.max(1, w), Math.max(1, h));
  const out = document.createElement('canvas');
  out.width = Math.round(sideways ? crop.h : crop.w);
  out.height = Math.round(sideways ? crop.w : crop.h);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Could not prepare the sample');
  if (sideways) { ctx.translate(out.width, 0); ctx.rotate(Math.PI / 2); }
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, sideways ? out.height : out.width, sideways ? out.width : out.height);
  return out.toDataURL('image/jpeg', 0.92);
}
