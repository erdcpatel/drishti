/* Leadmark PWA Service Worker
 * - Never caches /api/* requests so local Markdown edits stay live.
 * - Serves a friendly offline screen if the local Python server is stopped.
 */

const CACHE_NAME = 'leadmark-shell-v1';

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Leadmark — Server Stopped</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #18181b;
        color: #f4f4f5;
      }
      .card {
        max-width: 420px;
        padding: 28px;
        border: 1px solid #27272a;
        border-radius: 14px;
        background: #09090b;
        text-align: center;
      }
      h1 { font-size: 18px; margin: 0 0 10px; }
      p { font-size: 13px; color: #a1a1aa; line-height: 1.5; margin: 0 0 16px; }
      code {
        display: inline-block;
        padding: 6px 10px;
        border-radius: 8px;
        background: #18181b;
        border: 1px solid #27272a;
        color: #fbbf24;
        font-size: 13px;
      }
      button {
        margin-top: 18px;
        padding: 8px 18px;
        border: none;
        border-radius: 8px;
        background: #fafafa;
        color: #18181b;
        font-weight: 600;
        font-size: 13px;
        cursor: pointer;
      }
      button:hover { background: #e4e4e7; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Leadmark server isn't running</h1>
      <p>Start the local backend in your terminal, then retry:</p>
      <div><code>leadmark</code></div>
      <br />
      <button onclick="location.reload()">Retry Connection</button>
    </div>
  </body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(['/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png'])
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never intercept non-GET requests or local API calls
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) {
    return;
  }

  // Navigation requests: network-first, friendly offline fallback when server is stopped
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          })
      )
    );
    return;
  }

  // Static shell icons/manifest: network-first with cache fallback
  if (url.pathname.startsWith('/icons/') || url.pathname === '/favicon.svg' || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return res;
        })
        .catch(() => caches.match(request))
    );
  }
});
