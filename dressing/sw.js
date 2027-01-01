// Service worker : fonctionnement hors ligne + notifications du matin.
// Après une modification de l'app, change VERSION pour que tous les fichiers soient renouvelés.
const VERSION = 'dressing-v72';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/mode.js', 'js/main.js',
  'js/vendor/preact-htm.js',
  'js/core/util.js', 'js/core/idb.js', 'js/core/taxonomy.js', 'js/core/colors.js', 'js/core/weather.js',
  'js/core/engine.js', 'js/core/style.js', 'js/core/refs.js', 'js/core/questions.js', 'js/core/rating.js', 'js/core/ideas.js', 'js/core/compose.js', 'js/core/demo.js', 'js/core/profile.js', 'js/core/shopping.js', 'js/core/colorimetry.js', 'js/core/morpho.js', 'js/core/brands.js', 'js/core/links.js', 'js/core/podium.js', 'js/core/trends.js', 'js/core/wear.js', 'js/core/hem.js', 'js/core/widget.js', 'js/core/themes.js', 'js/core/shots.js', 'js/core/complete.js', 'js/core/fixes.js', 'js/core/precepts.js', 'js/core/closet.js', 'js/core/room.js', 'js/core/room-shapes.js', 'js/core/volume.js', 'js/core/cloth.js', 'js/core/truesize.js', 'js/core/drape.js', 'js/core/mannequin.js', 'js/core/dressup.js', 'js/core/fall.js', 'js/core/collar.js', 'js/core/store.js', 'js/core/wrap.js',
  'js/core/voice.js', 'js/core/image.js', 'js/core/ics.js', 'js/core/notify.js', 'js/core/iso.js', 'js/core/mesh-types.js', 'js/core/models3d.js', 'js/core/shoes3d.js',
  'js/vendor/three.module.min.js', 'js/vendor/three-room-environment.js',
  'js/ui/app.js', 'js/ui/intro.js', 'js/ui/stage-gl.js', 'js/ui/piece3d.js', 'js/ui/dressing3d.js', 'js/ui/tryon3d.js', 'js/ui/wrap.js', 'js/ui/room3d.js', 'js/ui/room-gl.js', 'js/ui/profile3d.js', 'js/ui/tabbar.js', 'js/ui/lens.js', 'js/ui/kit.js', 'js/ui/icons.js', 'js/ui/garments.js', 'js/ui/outfit.js', 'js/ui/outfit-art.js', 'js/ui/outfit-notify.js', 'js/ui/today.js', 'js/ui/tomorrow.js', 'js/ui/week.js',
  'js/ui/wardrobe.js', 'js/ui/add.js', 'js/ui/quiz.js', 'js/ui/questions.js', 'js/ui/history.js', 'js/ui/rating.js', 'js/ui/shop.js', 'js/ui/profile.js', 'js/ui/morpho.js', 'js/ui/onboarding.js',
  'room/mannequin.vet', 'room/double-day.webp', 'room/double-led.webp', 'room/double2-day.webp', 'room/double2-led.webp', 'room/haute-day.webp', 'room/haute-led.webp', 'room/chaussures-day.webp', 'room/chaussures-led.webp', 'room/vitrine-day.webp', 'room/vitrine-led.webp', 'room/bout-day.webp', 'room/bout-led.webp', 'room/floor-day.webp', 'room/floor-led.webp', 'room/roof-day.webp', 'room/roof-led.webp',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

// Les vues 3D du dressing (profile3d.js) sont longues à refaire : elles restent d'une version à l'autre.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && !k.startsWith('dressing-reliefs')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([
      fetch(request, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (_) {
    return (await cache.match(request)) || (await cache.match('index.html')) || Response.error();
  }
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(event.request);
  const refresh = fetch(event.request, { cache: 'no-cache' })
    .then((res) => {
      if (res.ok) cache.put(event.request, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  return (await refresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') event.respondWith(networkFirst(req));
  else event.respondWith(staleWhileRevalidate(event));
});

// Notification du matin. Accepte le format « Declarative Web Push » (iOS 18.4+) et un format simple.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const n = data.notification || data;
  const title = n.title || 'Dressing';
  const options = {
    body: n.body || "Ta tenue du jour t'attend.",
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: n.tag || 'tenue-du-jour',
    data: { url: n.navigate || data.url || './#today' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './#today', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.registration.scope)) {
          return client.focus().then((c) => (c && 'navigate' in c ? c.navigate(target) : c));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
