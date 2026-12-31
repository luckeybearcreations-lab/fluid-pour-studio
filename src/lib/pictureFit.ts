/**
 * How to lay a picture on a canvas of another shape without stretching it. Gives how much of the
 * picture the canvas spans each way (1 = exactly all of it):
 * - nearly the same shape: the picture fills the canvas, and a thin edge is trimmed;
 * - any other shape: the whole picture shows, with bare canvas on two sides.
 */
export function fitPicture(imageW: number, imageH: number, canvasW: number, canvasH: number): [number, number] {
  const ratio = (imageW / imageH) / (canvasW / canvasH);
  if (!Number.isFinite(ratio) || ratio <= 0) return [1, 1];
  // A phone's address bar coming or going changes the shape by a few percent.
  const nearlySame = Math.max(ratio, 1 / ratio) <= 1.1;
  return nearlySame
    ? [Math.min(1, 1 / ratio), Math.min(1, ratio)]
    : [Math.max(1, 1 / ratio), Math.max(1, ratio)];
}
