// Service worker : réseau d'abord (toujours la dernière version en ligne), cache en secours (hors ligne).
const V = 'chantilly-2.1.0';
const SHELL = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...['app', 'audio', 'pitch', 'music', 'analysis', 'mascot', 'fx', 'store', 'course', 'lessons-ui', 'worklet'].map(f => `js/${f}.js`)];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !font) return;
  e.respondWith((async () => {
    const cache = await caches.open(V);
    try {
      const net = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('lent')), 4000))]);
      if (net.ok || net.type === 'opaque') cache.put(req, net.clone());
      return net;
    } catch {
      return (await cache.match(req, { ignoreSearch: req.mode === 'navigate' })) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }
  })());
});
