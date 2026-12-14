/* Bimba service worker — lets the site work with no network after a first visit.
   - core app files (every page, script, language pack and tool): precached on install, then network-first so updates arrive
   - vendor/ and models/ (large, versioned by filename): cache-first, stored the first time they are used
   - share target: files shared INTO the installed app (Android "Share → Bimba") are parked in the 'bimba-share' cache and
     picked up by the page (js/hub.js); they never leave this device.
   Only same-origin requests are handled; the visitor counter is never cached. */
const VERSION = 'bimba-v4';
const SHARE = 'bimba-share';
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
  'vendor/fflate.min.js',
  'frames/upscale.html',
  'js/frames/upscale-frame.js',
  'js/proof.js',
  'js/helpers.js',
  'js/i18n.js',
  'js/core.js',
  'js/lang/bn.js',
  'js/lang/en.js',
  'js/lang/es.js',
  'js/lang/hi.js',
  'js/lang/kn.js',
  'js/lang/ml.js',
  'js/lang/mr.js',
  'js/lang/or.js',
  'js/lang/pa.js',
  'js/lang/ru.js',
  'js/lang/ta.js',
  'js/lang/te.js',
  'js/registry.js',
  'js/sample.js',
  'js/ethics.js',
  'js/tools/adjust.js',
  'js/tools/bgremove.js',
  'js/tools/compress.js',
  'js/tools/convert.js',
  'js/tools/crop.js',
  'js/tools/docscan.js',
  'js/tools/exif.js',
  'js/tools/favicon.js',
  'js/tools/heic.js',
  'js/tools/imgpdf.js',
  'js/tools/ocr.js',
  'js/tools/pdf2img.js',
  'js/tools/pixeldiff.js',
  'js/tools/resize.js',
  'js/tools/restore.js',
  'js/tools/searchable.js',
  'js/tools/targetsize.js',
  'js/tools/transform.js',
  'js/tools/upscale.js',
  'js/tools/watermark.js',
  'js/hub.js',
  'js/app.js',
  'js/hero-demo.js',
  'js/visitors.js'
];

// small, widely used engines (PDF reader, HEIC decoder): stored right after the core so those tools also work offline on a first offline visit.
// The big AI models (background remover, upscaler, OCR languages) are still cached only when first used.
const ENGINES = ['vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/heif/libheif.js', 'vendor/heif/libheif.wasm'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await Promise.all(CORE.map(u => c.add(u).catch(() => {})));
    self.skipWaiting();
    await Promise.all(ENGINES.map(u => c.add(u).catch(() => {})));
  }));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== SHARE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (u.origin !== location.origin) return;
  if (r.method === 'POST' && /\/share-target$/.test(u.pathname)) {
    e.respondWith((async () => {
      try {
        const files = (await r.formData()).getAll('files').filter(f => typeof f !== 'string');
        const c = await caches.open(SHARE);
        for (const k of await c.keys()) await c.delete(k);
        let i = 0;
        for (const f of files) {
          await c.put(new Request(new URL('./__shared/' + String(i++).padStart(3, '0'), self.registration.scope).href),
            new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'shared') } }));
        }
      } catch (err) { /* nothing usable was shared */ }
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (r.method !== 'GET') return;
  const heavy = /\/(vendor|models)\//.test(u.pathname);
  if (heavy) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(r, copy)); }
      return res;
    })));
  } else {
    e.respondWith(fetch(r).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(r, copy)); }
      return res;
    }).catch(() => caches.match(r).then(hit => hit || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  }
});
