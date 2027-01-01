// Keeps the whole app on the device so it runs with no connection. build.py fills in the two
// constants. Every version is stored complete or not at all, and files of two versions never mix.
const VERSION = '2c48d34f3fad';
const FILES = [
 "./",
 "anim.js",
 "app.js",
 "cursor.js",
 "curve.js",
 "curveui.js",
 "export.js",
 "fast.js",
 "find.js",
 "fonts/barlow-semi-condensed-extra-500-normal.woff2",
 "fonts/barlow-semi-condensed-extra-600-normal.woff2",
 "fonts/barlow-semi-condensed-latin-500-normal.woff2",
 "fonts/barlow-semi-condensed-latin-600-normal.woff2",
 "fonts/barlow-semi-condensed-latin-ext-500-normal.woff2",
 "fonts/barlow-semi-condensed-latin-ext-600-normal.woff2",
 "fonts/barlow-semi-condensed-vietnamese-500-normal.woff2",
 "fonts/barlow-semi-condensed-vietnamese-600-normal.woff2",
 "fonts/barlow.css",
 "fzstd.js",
 "icon.svg",
 "icons/180.png",
 "icons/192.png",
 "icons/512.png",
 "icons/maskable-512.png",
 "io.js",
 "knife.js",
 "layers.js",
 "layerui.js",
 "look.js",
 "manifest.webmanifest",
 "matui.js",
 "mesh.js",
 "modifiers.js",
 "modmore.js",
 "modnew.js",
 "more.js",
 "paint.js",
 "panels.js",
 "parts.js",
 "penbtn.js",
 "poly.js",
 "pwa.js",
 "rig.js",
 "rigui.js",
 "sculpt.js",
 "shaders.js",
 "solid.js",
 "spaces.js",
 "tools.js",
 "uv.js",
 "uvedit.js",
 "vendor/three.core.min.js",
 "vendor/three.module.min.js",
 "vert.js",
 "views.js",
 "vmap.js",
 "vpaint.js",
 "web.js"
];
const PREFIX = 'modler-app-', CACHE = PREFIX + VERSION;

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
// The page asks for this when the person accepts an update.
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const home = r.mode === 'navigate' && ['./', './index.html'].some(p => new URL(p, location).pathname === u.pathname);
    return await c.match(home ? './' : r, { ignoreSearch: true }) || fetch(r);
  })());
});
