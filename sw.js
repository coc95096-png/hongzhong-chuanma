// 先用存好的版本（断网也能开），有网时在后台换成新的，下次打开生效
const NAME = 'hzcm-3';
const FILES = ['./', 'index.html', 'style.css', 'tiles.js', 'engine.js', 'host.js', 'bots/claude.js', 'bots/codex.js', 'bots/deepseek.js', 'prompt.js', 'app.js', 'pwa.js', 'manifest.webmanifest', 'fonts/title.woff2', 'fonts/tiles.woff2', 'icons/180.png', 'icons/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hzcm-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request.url.split('?')[0], r.clone()); return r; });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  }));
});
