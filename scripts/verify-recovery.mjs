import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const exists = async file => access(path.join(root, file)).then(() => true, () => false);

for (const forbidden of ['.openai/hosting.json', '.env', '.env.local']) {
  assert.equal(await exists(forbidden), false, `${forbidden} must remain absent`);
}

async function sourceFiles(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) files.push(...await sourceFiles(full));
    else if (/\.(?:ts|tsx|js|jsx|mjs|json)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const scanRoots = ['app', 'src', 'worker', 'build', 'scripts'].map(folder => path.join(root, folder)).filter(existsSync);
const files = (await Promise.all(scanRoots.map(sourceFiles))).flat();
const banned = [
  ['Sites project identifier', /appgprj_[a-z0-9]+/i],
  ['Sites Git remote', /git\.chatgpt-team\.site/i],
  ['hard-coded cloud endpoint', /databasepad\.com/i],
  ['hard-coded JWT', /eyJhbGciOi/i],
  ['ShopLuckyBears production worker', /shopluckybears-launch-direct/i],
  ['commerce fulfillment wiring', /PRINTIFY_AUTO_FULFILL/i],
  ['hard-coded Stripe key', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/],
];

for (const file of files) {
  if (file.endsWith('verify-recovery.mjs')) continue;
  const contents = await readFile(file, 'utf8');
  for (const [label, pattern] of banned) {
    assert.equal(pattern.test(contents), false, `${label} found in ${path.relative(root, file)}`);
  }
}

/** `fresh` gives a new copy of the module, as after a page reload. */
async function importBundle(entry, fresh = '') {
  const bundle = await build({ entryPoints: [path.join(root, entry)], bundle: true, format: 'esm', platform: 'browser', write: false, define: { 'import.meta.env': '{}' } });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`;
  return import(fresh ? `${moduleUrl}#${encodeURIComponent(fresh)}` : moduleUrl);
}

const { normalizeFluidProject, DEFAULT_PHYSICS } = await importBundle('src/lib/projectFile.ts');

const legacyFiles = [
  'C:/Users/Michael/Downloads/luckyapp6/Lucky Bear V6.2 Master.luckybear.json',
  'C:/Users/Michael/Downloads/luckyapp6/Loaded Lucky Bear Project.luckybear.json',
  'C:/Users/Michael/Downloads/luckyapp6/Loaded Lucky Bear Project.luckybear (1).json',
];

// These saved projects live on the owner's PC; the check is skipped anywhere else.
const fixtures = legacyFiles.filter(existsSync);
for (const fixture of fixtures) {
  const raw = JSON.parse(await readFile(fixture, 'utf8'));
  const project = normalizeFluidProject(raw);
  assert.equal(project.version, 'recovery-2');
  assert.equal(project.tool, 'pour');
  assert.equal(project.pourMode, 'dirty');
  assert.equal(project.spin, 0.2);
  assert.equal(project.cupColors.length, 5);
  assert.ok(project.canvasImage.startsWith('data:image/'));
}

const current = normalizeFluidProject({
  projectName: 'Compatibility test',
  color: { id: 'gold', name: 'Gold', hex: '#d4a537', metallic: true },
  cupColors: [{ id: 'gold', name: 'Gold', hex: '#d4a537', metallic: true }],
  tool: 'blower', pourMode: 'flip', surface: 'kraft', exportScale: 4,
  transparentExport: true, spin: -0.35, tilt: { x: 0.4, y: -0.2 },
});
assert.equal(current.tool, 'blower');
assert.equal(current.pourMode, 'flip');
assert.equal(current.surface, 'kraft');
assert.equal(current.exportScale, 4);
assert.equal(current.transparentExport, true);
assert.deepEqual(current.tilt, { x: 0.4, y: -0.2 });
assert.equal(current.color.material, 'metallic');
assert.equal(current.cupColors[0].amount, 20);
assert.equal(current.artistName, '', 'a project without an artist must not be given one');
for (const value of Object.values(current.params)) assert.ok(value >= 0 && value <= 1);

const legacyRc3 = normalizeFluidProject({
  projectName: 'RC3 compatibility', pourStyle: 'dirty', viscosity: 5, flowStrength: 7,
  cellDensity: 6, siliconeAmount: 35,
  recipe: [{ name: 'Layer', color: '#123456', amount: 44, silicone: 3 }],
});
assert.equal(legacyRc3.pourMode, 'dirty');
assert.equal(legacyRc3.params.viscosity, .5);
assert.equal(legacyRc3.params.flowRate, .7);
assert.equal(legacyRc3.params.silicone, .35);
assert.equal(legacyRc3.cupColors[0].silicone, .3);
assert.equal(legacyRc3.cupColors[0].amount, 44);

{
  // Sample pours: the files ship with the app, and a sample fills any canvas shape without stretching.
  const { SAMPLE_POURS, coverCrop } = await importBundle('src/lib/samples.ts');
  assert.equal(SAMPLE_POURS.length, 2);
  for (const sample of SAMPLE_POURS) {
    for (const file of [sample.thumb, sample.full]) assert.equal(await exists(`public${file}`), true, `${file} must ship with the app`);
  }
  for (const [w, h] of [[390, 600], [1200, 700], [500, 500], [300, 1200]]) {
    const crop = coverCrop(1080, 1550, w, h);
    assert.ok(Math.abs(crop.w / crop.h - w / h) < 1e-9, 'the cut keeps the canvas shape');
    assert.ok(crop.x >= -1e-9 && crop.y >= -1e-9 && crop.x + crop.w <= 1080 + 1e-9 && crop.y + crop.h <= 1550 + 1e-9, 'the cut stays inside the picture');
  }
  console.log('Sample pour files and canvas fit verified.');
}

{
  // A saved pour opened on a canvas of another shape keeps its own shape.
  const { fitPicture } = await importBundle('src/lib/pictureFit.ts');
  const shapes = [[1080, 1550], [2048, 1304], [1080, 1080], [260, 900]];
  for (const [iw, ih] of shapes) for (const [cw, ch] of [[466, 668], [1040, 662], [500, 500], [1080, 1550], [390, 560]]) {
    const [fx, fy] = fitPicture(iw, ih, cw, ch);
    // On the canvas the picture is cw / fx wide and ch / fy tall.
    assert.ok(Math.abs((cw / fx) / (ch / fy) - iw / ih) < 1e-9, 'a loaded pour must not stretch');
    const trimmed = Math.max(1 / fx, 1 / fy) - 1;
    assert.ok(trimmed <= 0.1 + 1e-9, 'no more than a thin edge may be trimmed');
    assert.ok(Math.min(fx, fy) === 1 || Math.max(fx, fy) === 1, 'the picture reaches the canvas edge at least one way');
  }
  assert.deepEqual(fitPicture(1080, 1550, 540, 775), [1, 1], 'the same shape fills the canvas exactly');
  assert.ok(Math.max(...fitPicture(1080, 1550, 500, 670)) <= 1, 'nearly the same shape leaves no bare strips');
  assert.deepEqual(fitPicture(0, 0, 500, 500), [1, 1], 'a picture without a size must not break the canvas');

  // Names of saved pours never repeat, also after a delete.
  const { nextPourName } = await importBundle('src/lib/gallery.ts');
  const named = (...names) => names.map(name => ({ name }));
  assert.equal(nextPourName([]), 'Pour #1');
  assert.equal(nextPourName(named('Pour #3', 'Pour #2', 'Pour #1')), 'Pour #4');
  assert.equal(nextPourName(named('Pour #3', 'Pour #1')), 'Pour #4', 'a delete in the middle must not lead to two of the same name');
  assert.equal(nextPourName(named('Pour #2', 'Pour #2', 'Pour #1')), 'Pour #3', 'lists that already hold a repeat move on');
  assert.equal(nextPourName(named('Untitled pour', 'Pour 13', 'Pour #x')), 'Pour #1');
  console.log('Loaded pours keep their shape, and names do not repeat.');
}

{
  // Saved pours (src/lib/gallery.ts): none may ever be dropped, and old saves must carry over.
  const { IDBFactory } = await import('fake-indexeddb');
  const saved = new Map();
  const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const useStorage = value => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
  let room = Infinity;
  useStorage({
    getItem: key => saved.get(key) ?? null,
    removeItem: key => { saved.delete(key); },
    setItem: (key, value) => {
      const others = [...saved].reduce((n, [k, v]) => (k === key ? n : n + v.length), 0);
      if (others + value.length > room) throw new DOMException('full', 'QuotaExceededError');
      saved.set(key, String(value));
    },
  });
  const picture = text => `data:image/jpeg;base64,${Buffer.from(text).toString('base64')}`;
  const shot = text => full => ({ full: picture(`${text} ${full ? 'full detail' : 'screen size'}`), thumb: picture('thumb') });
  const old = n => ({ id: `local-old-${n}`, name: `Old ${n}`, date: 'Dec 1', thumb: picture('thumb'), full: picture(`old picture ${n}`) });
  const OLD_KEY = 'lbfps_gallery_v2';
  // Each import is a fresh page load; the browser's storage stays.
  let load = 0;
  const openApp = () => importBundle('src/lib/gallery.ts', `load ${load++}`);
  const textOf = async (gallery, item) => (await gallery.pourPicture(item)).text();
  const reset = () => { saved.clear(); room = Infinity; globalThis.indexedDB = new IDBFactory(); };
  try {
    // Far more than the 40 that used to be kept.
    reset();
    let gallery = await openApp();
    for (let i = 1; i <= 120; i++) await gallery.savePour(`Pour #${i}`, shot(`pour ${i}`));
    gallery = await openApp();
    let { items, failed } = await gallery.fetchPours();
    assert.equal(failed, false);
    assert.equal(items.length, 120, 'every saved pour must still be there after a reload');
    assert.equal(items[0].name, 'Pour #120', 'the newest pour comes first');
    assert.equal(items[119].name, 'Pour #1', 'the oldest pour is kept');
    assert.equal(await textOf(gallery, items[119]), 'pour 1 full detail', 'saves keep the picture at full detail');

    // Deleting removes that pour and no other.
    await gallery.deletePour(items[60]);
    const after = (await (await openApp()).fetchPours()).items;
    assert.equal(after.length, 119);
    assert.ok(!after.some(i => i.id === items[60].id));

    // Pours saved by the old version carry over, in order, and the old copy is not touched.
    reset();
    const before = JSON.stringify(Array.from({ length: 40 }, (_, i) => old(40 - i)));
    saved.set(OLD_KEY, before);
    gallery = await openApp();
    ({ items } = await gallery.fetchPours());
    assert.deepEqual(items.map(i => i.name), Array.from({ length: 40 }, (_, i) => `Old ${40 - i}`));
    assert.equal(await textOf(gallery, items[39]), 'old picture 1');
    assert.equal(saved.get(OLD_KEY), before, 'the old copy stays, so going back to the old version loses nothing');
    await gallery.savePour('New', shot('new'));
    // A deleted old pour must not come back with the old copy.
    await gallery.deletePour(items[0]);
    gallery = await openApp();
    ({ items } = await gallery.fetchPours());
    assert.equal(items.length, 40);
    assert.equal(items[0].name, 'New');
    assert.ok(!items.some(i => i.name === 'Old 40'), 'a deleted pour stays deleted');
    // A pour saved while the old version was back in use is picked up too.
    saved.set(OLD_KEY, JSON.stringify([old(99), ...JSON.parse(saved.get(OLD_KEY))]));
    assert.equal((await (await openApp()).fetchPours()).items.length, 41);
    // The very first version's saves carry over as well.
    reset();
    saved.set('lbfps_gallery_v1', JSON.stringify([old(2), old(1)]));
    assert.equal((await (await openApp()).fetchPours()).items.length, 2);

    // One damaged old save doesn't hold back the others, and it isn't thrown away.
    reset();
    saved.set(OLD_KEY, JSON.stringify([old(3), { ...old(2), full: 'damaged' }, old(1)]));
    assert.equal((await (await openApp()).fetchPours()).items.length, 3);
    assert.equal(JSON.parse(saved.get(OLD_KEY)).length, 3);

    // A device without the large storage: saves still work, and a full device says so instead of dropping pours.
    reset();
    globalThis.indexedDB = undefined;
    gallery = await openApp();
    for (let i = 1; i <= 45; i++) await gallery.savePour(`Small ${i}`, shot(`small ${i}`));
    ({ items } = await gallery.fetchPours());
    assert.equal(items.length, 45, 'no pour may be dropped here either');
    assert.equal(await textOf(gallery, items[44]), 'small 1 screen size');
    room = [...saved.values()].join('').length + 10;
    await assert.rejects(gallery.savePour('One too many', shot('x')), /out of room/);
    assert.equal((await gallery.fetchPours()).items.length, 45);

    // A full device: the save fails out loud and nothing already saved is harmed.
    reset();
    gallery = await openApp();
    await gallery.savePour('Kept', shot('kept'));
    const { IDBObjectStore } = await import('fake-indexeddb');
    const realPut = IDBObjectStore.prototype.put;
    const failPicturesWith = name => {
      IDBObjectStore.prototype.put = function (value) {
        if (value.bytes) throw new DOMException('no', name);
        return realPut.call(this, value);
      };
    };
    try {
      failPicturesWith('QuotaExceededError');
      await assert.rejects(gallery.savePour('Too big', shot('x')), /out of room/);
      assert.deepEqual((await gallery.fetchPours()).items.map(i => i.name), ['Kept']);
      // Storage that opens but won't take a picture: the pour is still saved, and moves over once it works again.
      failPicturesWith('UnknownError');
      await gallery.savePour('Fallback', shot('fallback'));
      assert.deepEqual((await gallery.fetchPours()).items.map(i => i.name).sort(), ['Fallback', 'Kept']);
    } finally { IDBObjectStore.prototype.put = realPut; }
    gallery = await openApp();
    ({ items } = await gallery.fetchPours());
    assert.deepEqual(items.map(i => i.name).sort(), ['Fallback', 'Kept']);
    assert.equal(await textOf(gallery, items.find(i => i.name === 'Fallback')), 'fallback screen size');

    // Storage that won't open must not look like an empty gallery.
    globalThis.indexedDB = { open: () => { throw new Error('blocked'); } };
    assert.equal((await (await openApp()).fetchPours()).failed, true);
  } finally {
    delete globalThis.indexedDB;
    if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage); else delete globalThis.localStorage;
  }
  console.log('Saved pours: no limit, full detail, old saves carried over and full-device cases verified.');
}

const { mixPigments, blendHex } = await importBundle('src/lib/palette.ts');
const mixedPigment = mixPigments('#ff0000', '#0000ff', .5);
assert.match(mixedPigment, /^#[0-9a-f]{6}$/i);
assert.notEqual(mixedPigment, blendHex('#ff0000', '#0000ff', .5));

const { createSim, spawnCupPour, ONE_SHOT_POUR_MODES } = await importBundle('src/lib/fluidEngine.ts');
for (const mode of ['flip', 'dirty', 'ring', 'dutch', 'swipe', 'open', 'bloom']) {
  assert.equal(ONE_SHOT_POUR_MODES.has(mode), true);
  const sim = createSim(900, 600, DEFAULT_PHYSICS);
  spawnCupPour(sim, 450, 300, [
    { id: 'red', name: 'Red', hex: '#d7263d', material: 'fluidAcrylic', amount: 30 },
    { id: 'pearl', name: 'Pearl', hex: '#e9dff2', material: 'pearl', amount: 15, silicone: .35 },
  ], mode);
  assert.ok(sim.particles.length >= 200, `${mode} should create a complete cup pour`);
  assert.ok(sim.particles.some(particle => particle.material === 'pearl'));
}


// ---------- Pro: Google Play purchases, checked against a fake Google ----------
{
  const { generateKeyPairSync, createVerify } = await import('node:crypto');
  const { handleProRequest } = await importBundle('worker/pro.ts');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    PRO_TOKEN_SECRET: 'test-secret-test-secret-test-secret',
    GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'svc@test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  };
  const good = 'good-purchase-token-0123456789';
  const refunded = 'refunded-purchase-token-0123456789';
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => { try { return await fake(url, init); } catch (err) { console.error("fake Google failed:", err.message); throw err; } };
  const fake = async (url, init) => {
    url = String(url); calls.push(`${init.method || 'GET'} ${url}`);
    if (url === 'https://oauth2.googleapis.com/token') {
      const assertion = new URLSearchParams(init.body).get('assertion');
      const [h, c, s] = assertion.split('.');
      assert.ok(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url')), 'the Google sign-in request must be signed by the service account');
      assert.equal(JSON.parse(Buffer.from(c, 'base64url')).scope, 'https://www.googleapis.com/auth/androidpublisher');
      return Response.json({ access_token: 'access', expires_in: 3600 });
    }
    assert.ok(url.includes('/applications/com.luckybearcreations.fluidstudio/purchases/products/pro_unlock/tokens/'), url);
    assert.equal(init.headers.Authorization, 'Bearer access');
    if (url.endsWith(':acknowledge')) return new Response(null, { status: 204 });
    if (url.endsWith(good)) return Response.json({ purchaseState: 0, acknowledgementState: 0 });
    if (url.endsWith(refunded)) return Response.json({ purchaseState: 1, acknowledgementState: 1 });
    return new Response('{}', { status: 404 });
  };
  const post = token => handleProRequest(new Request('https://app.test/api/pro/play', { method: 'POST', body: JSON.stringify({ token }) }), env);
  try {
    const ok = await post(good);
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).pro, true);
    const cookie = ok.headers.get('Set-Cookie');
    assert.match(cookie, /^lbfs_pro=[^;]+; .*HttpOnly; Secure/);
    assert.ok(calls.some(c => c.startsWith('POST') && c.endsWith(':acknowledge')), 'a new purchase must be acknowledged');
    const status = await handleProRequest(new Request('https://app.test/api/pro/status', { headers: { Cookie: cookie.split(';')[0] } }), env);
    assert.equal((await status.json()).pro, true);
    assert.equal((await (await post(refunded)).json()).pro, false, 'a refunded purchase must not unlock Pro');
    assert.equal((await post('unknown-purchase-token-0123456789')).status, 402);
    assert.equal((await post('bad token!')).status, 400);
    const forged = await handleProRequest(new Request('https://app.test/api/pro/status', { headers: { Cookie: 'lbfs_pro=eyJwbGF5IjoieCIsImNoayI6MX0.AAAA' } }), env);
    assert.equal((await forged.json()).pro, false, 'an unsigned pass must not unlock Pro');
    const noGoogle = await handleProRequest(new Request('https://app.test/api/pro/play', { method: 'POST', body: '{}' }), { PRO_TOKEN_SECRET: 'x', STRIPE_SECRET_KEY: 'unused' });
    assert.equal(noGoogle.status, 503);
  } finally { globalThis.fetch = realFetch; }
  console.log('Google Play purchase check, acknowledgement, refund and forged-pass cases verified.');
}

{
  // Phone case orders (worker/case.ts): config, upload checks and artwork ids.
  const { handleCaseRequest } = await importBundle('worker/case.ts');
  const store = new Map();
  const bucket = {
    async put(key, value) { store.set(key, value); },
    async get(key) { return store.has(key) ? { body: new Blob([store.get(key)]).stream(), size: store.get(key).byteLength } : null; },
  };
  const env = { CASE_ART: bucket };
  const jpeg = new Uint8Array(4096); jpeg.set([0xff, 0xd8, 0xff]);
  const upload = (body, headers = { origin: 'https://app.test' }) =>
    handleCaseRequest(new Request('https://app.test/api/case/upload', { method: 'POST', headers, body }), env);
  assert.equal((await (await handleCaseRequest(new Request('https://app.test/api/case/config'), env)).json()).enabled, true);
  assert.equal((await (await handleCaseRequest(new Request('https://app.test/api/case/config'), {})).json()).enabled, false, 'no bucket means no button');
  const ok = await upload(jpeg);
  assert.equal(ok.status, 200);
  const { id, checkout } = await ok.json();
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.ok(checkout.startsWith('https://buy.stripe.com/') && checkout.endsWith(`client_reference_id=${id}`));
  assert.equal((await upload(jpeg, {})).status, 403, 'an upload without Origin must be refused');
  assert.equal((await upload(jpeg, { origin: 'https://evil.test' })).status, 403, 'another site must not upload');
  assert.equal((await upload(new Uint8Array(4096))).status, 400, 'a non-JPEG must be refused');
  assert.equal((await upload(new Uint8Array(7 * 1024 * 1024).fill(0xff))).status, 413, 'an oversized pour must be refused');
  assert.equal((await handleCaseRequest(new Request(`https://app.test/api/case/art/${id}`), env)).status, 200);
  assert.equal((await handleCaseRequest(new Request('https://app.test/api/case/art/../secret'), env)).status, 404);
  console.log('Phone case config, upload checks and artwork ids verified.');
}

{
  // Print and canvas orders (worker/print.ts): sizes on sale, upload checks and artwork ids.
  const { handlePrintRequest } = await importBundle('worker/print.ts');
  const store = new Map();
  const bucket = {
    async put(key, value) { store.set(key, value); },
    async get(key) { return store.has(key) ? { body: new Blob([store.get(key)]).stream(), size: store.get(key).byteLength } : null; },
  };
  const config = async env => (await handlePrintRequest(new Request('https://app.test/api/print/config'), env)).json();
  const built = await config({ CASE_ART: bucket });
  assert.equal(built.products.length, 6, 'every size has a built-in Stripe link');
  assert.ok(built.products.every(p => Number.isInteger(p.price) && p.price > 0));
  const links = JSON.stringify({ 'print-14x11': 'https://buy.stripe.com/test14x11', 'canvas-10x8': 'https://buy.stripe.com/testcanvas', 'print-18x12': 'https://evil.test/pay' });
  const env = { CASE_ART: bucket, PRINT_CHECKOUT_URLS: links };
  const onSale = await config(env);
  assert.equal(onSale.enabled, true);
  assert.ok(!onSale.products.some(p => p.id === 'print-18x12'), 'a size whose link is not a real Stripe address is not on sale');
  assert.equal((await config({ PRINT_CHECKOUT_URLS: links })).enabled, false, 'no bucket means no button');
  assert.equal((await config({ CASE_ART: bucket, PRINT_CHECKOUT_URLS: '{not json' })).products.length, 6, 'bad JSON falls back to the built-in links');
  const jpeg = new Uint8Array(4096); jpeg.set([0xff, 0xd8, 0xff]);
  const upload = (product, body, headers = { origin: 'https://app.test' }) =>
    handlePrintRequest(new Request(`https://app.test/api/print/upload?product=${product}`, { method: 'POST', headers, body }), env);
  const ok = await upload('canvas-10x8', jpeg);
  assert.equal(ok.status, 200);
  const { id, checkout } = await ok.json();
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(checkout, `https://buy.stripe.com/testcanvas?client_reference_id=${id}`, 'each size goes to its own payment link');
  assert.ok(store.has(`print/${id}.jpg`), 'print art is kept apart from phone case art');
  assert.equal((await upload('print-18x12', jpeg)).status, 400, 'a size whose link is not a real Stripe address is refused');
  assert.equal((await upload('print-99x99', jpeg)).status, 400, 'an unknown size is refused');
  assert.equal((await upload('print-14x11', jpeg, {})).status, 403, 'an upload without Origin must be refused');
  assert.equal((await upload('print-14x11', jpeg, { origin: 'https://evil.test' })).status, 403, 'another site must not upload');
  assert.equal((await upload('print-14x11', new Uint8Array(4096))).status, 400, 'a non-JPEG must be refused');
  assert.equal((await upload('print-14x11', new Uint8Array(21 * 1024 * 1024).fill(0xff))).status, 413, 'an oversized pour must be refused');
  assert.equal((await handlePrintRequest(new Request(`https://app.test/api/print/art/${id}`), env)).status, 200);
  assert.equal((await handlePrintRequest(new Request('https://app.test/api/print/art/../secret'), env)).status, 404);
  console.log('Print and canvas sizes, upload checks and artwork ids verified.');
}

console.log(`Recovery isolation verified across ${files.length} source/config files.`);
console.log(fixtures.length ? `Legacy project compatibility verified with ${fixtures.length} saved projects.` : 'Legacy saved-project fixtures not found on this machine: skipped.');
console.log('Material, pigment-mixing, and seven complete cup-pour modes verified.');
