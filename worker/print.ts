/**
 * "Order this pour as a print or canvas" (website only, filled by hand, like worker/case.ts).
 *
 * The app asks /api/print/config for the sizes on sale, then posts the pour as a
 * JPEG to /api/print/upload?product=<id>. The worker stores it in the CASE_ART
 * R2 bucket under print/<random id>.jpg and answers with that size's Stripe
 * payment link, carrying the id as client_reference_id. Each size has its own
 * payment link, so the Stripe payment shows which size was bought. The artwork
 * is then at /api/print/art/<id>, and the order is placed by hand in Printify.
 *
 * Prices match the Lucky Bear shop's Printify listings (shopluckybears.com/printify).
 * A size shows in the app only once it has a payment link, set either below in
 * CHECKOUTS or in the PRINT_CHECKOUT_URLS worker variable as JSON, for example
 * {"print-14x11":"https://buy.stripe.com/..."}.
 */

interface R2Object { body: ReadableStream; size: number }
interface R2Bucket {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<R2Object | null>;
}
export interface PrintEnv { CASE_ART?: R2Bucket; PRINT_CHECKOUT_URLS?: string }

export interface PrintProduct { id: string; kind: 'print' | 'canvas'; size: string; price: number }

/** What the app sells. price is in US cents. */
export const PRODUCTS: PrintProduct[] = [
  { id: 'print-14x11', kind: 'print', size: '14 × 11 in', price: 2399 },
  { id: 'print-18x12', kind: 'print', size: '18 × 12 in', price: 2999 },
  { id: 'print-20x16', kind: 'print', size: '20 × 16 in', price: 3399 },
  { id: 'print-24x18', kind: 'print', size: '24 × 18 in', price: 3399 },
  { id: 'print-30x20', kind: 'print', size: '30 × 20 in', price: 3899 },
  { id: 'canvas-10x8', kind: 'canvas', size: '10 × 8 in', price: 2599 },
];

/** Stripe payment link for each size (Luckey Bear Creations Stripe, made Dec 14, 2026). */
const CHECKOUTS: Record<string, string> = {
  'print-14x11': 'https://buy.stripe.com/28E3cw2skafD4z12GU1sQ1p',
  'print-18x12': 'https://buy.stripe.com/28E3cwaYQdrPe9B3KY1sQ1q',
  'print-20x16': 'https://buy.stripe.com/3cI00k0kc5Zn6H93KY1sQ1r',
  'print-24x18': 'https://buy.stripe.com/14A6oIgja73r8Ph4P21sQ1s',
  'print-30x20': 'https://buy.stripe.com/00w7sM9UM1J7c1tdly1sQ1t',
  'canvas-10x8': 'https://buy.stripe.com/00w00k4As5Zn6H92GU1sQ1u',
};

// Prints are sent bigger than phone cases, so allow a larger picture.
const MAX_BYTES = 20 * 1024 * 1024;
const ID = /^[0-9a-f]{32}$/;
const STRIPE_LINK = /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Payment links for each size, only those that are real Stripe addresses. */
export function checkoutUrls(env: PrintEnv): Record<string, string> {
  let fromEnv: Record<string, unknown> = {};
  try { fromEnv = env.PRINT_CHECKOUT_URLS ? JSON.parse(env.PRINT_CHECKOUT_URLS) : {}; } catch { fromEnv = {}; }
  const out: Record<string, string> = {};
  for (const product of PRODUCTS) {
    const value = fromEnv[product.id] ?? CHECKOUTS[product.id];
    const url = typeof value === 'string' ? value.trim() : '';
    if (STRIPE_LINK.test(url)) out[product.id] = url;
  }
  return out;
}

async function upload(request: Request, bucket: R2Bucket, links: Record<string, string>): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  // Only this site's own pages may post artwork (see worker/case.ts).
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) return json({ error: 'Not allowed' }, 403);
  const product = new URL(request.url).searchParams.get('product') || '';
  const checkout = links[product];
  if (!checkout) return json({ error: 'That size is not available.' }, 400);
  if (Number(request.headers.get('content-length') || 0) > MAX_BYTES) return json({ error: 'That pour is too large to send.' }, 413);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) return json({ error: 'That pour is too large to send.' }, 413);
  const head = new Uint8Array(bytes.slice(0, 3));
  if (bytes.byteLength < 1024 || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return json({ error: 'That is not a picture of a pour.' }, 400);
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  await bucket.put(`print/${id}.jpg`, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  return json({ id, checkout: `${checkout}?client_reference_id=${id}` });
}

async function art(bucket: R2Bucket, name: string): Promise<Response> {
  const id = name.replace(/\.jpg$/, '');
  if (!ID.test(id)) return json({ error: 'Not found' }, 404);
  const object = await bucket.get(`print/${id}.jpg`);
  if (!object) return json({ error: 'Not found' }, 404);
  return new Response(object.body, { headers: {
    'content-type': 'image/jpeg', 'cache-control': 'private, no-store',
    'content-disposition': `attachment; filename="print-${id.slice(0, 8)}.jpg"`,
    'x-robots-tag': 'noindex',
  } });
}

export async function handlePrintRequest(request: Request, env: PrintEnv): Promise<Response> {
  const { pathname } = new URL(request.url);
  const links = checkoutUrls(env);
  const bucket = env.CASE_ART;
  const onSale = bucket ? PRODUCTS.filter(p => links[p.id]) : [];
  if (pathname === '/api/print/config') return json({ enabled: onSale.length > 0, products: onSale });
  if (!bucket || onSale.length === 0) return json({ error: 'Print orders are not set up on this server' }, 503);
  if (pathname === '/api/print/upload') return upload(request, bucket, links);
  if (pathname.startsWith('/api/print/art/')) return art(bucket, pathname.slice('/api/print/art/'.length));
  return json({ error: 'Not found' }, 404);
}
