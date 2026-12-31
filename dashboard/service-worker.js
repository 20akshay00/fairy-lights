// Keeps a copy of the page so it opens without internet. Online, it always uses the latest version.

const CACHE = 'fairy-lights';
const FILES = [
  './', 'style.css', 'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
  'font/familjen-grotesk.woff2',
  'js/app.js', 'js/bluetooth-android.js', 'js/bluetooth-ids.js', 'js/bluetooth-web.js',
  'js/canvas.js', 'js/controls.js', 'js/light.js', 'js/live-chart.js',
  'js/pattern-editor.js', 'js/pattern-page.js', 'js/patterns.js', 'js/room-tuner.js', 'js/svg.js',
];
const SLOW_NETWORK_MS = 3000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })))));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { origin, pathname } = new URL(event.request.url);
  const isPageFile = origin === location.origin && !pathname.endsWith('.apk');
  if (isPageFile && event.request.method === 'GET') event.respondWith(latestOrSaved(event.request));
});

async function latestOrSaved(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(SLOW_NETWORK_MS) });
    if (response.ok) await cache.put(request.url, response.clone());
    return response;
  } catch {
    return (await cache.match(request.url, { ignoreSearch: true })) ?? Response.error();
  }
}
