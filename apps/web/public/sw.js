/*
 * Android's Share menu sends pictures as a POST to /share, which only a service worker can receive.
 * This keeps the picture on the phone until the Money page picks it up (and deletes it), and passes
 * shared text and links on as before. It does nothing else: no offline cache, no other requests.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function receive(request) {
  const to = (path) => Response.redirect(new URL(path, self.location.origin).href, 303);
  try {
    const form = await request.formData();
    const file = form.get('receipt');
    if (file && typeof file !== 'string' && file.size) {
      const cache = await caches.open('shared-receipt');
      await cache.put('/shared-receipt', new Response(file, { headers: { 'content-type': file.type, 'x-shared-at': String(Date.now()) } }));
      return to('/money?scan=shared');
    }
    const p = new URLSearchParams();
    for (const k of ['title', 'text', 'url']) {
      const v = form.get(k);
      if (typeof v === 'string' && v) p.set(k, v);
    }
    return to(`/share?${p}`);
  } catch {
    return to('/money?scan=failed');
  }
}

self.addEventListener('fetch', (e) => {
  if (e.request.method === 'POST' && new URL(e.request.url).pathname === '/share') e.respondWith(receive(e.request));
});
