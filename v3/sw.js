// KEG CRM v3 offline shell. Own scope (this folder only); never touches the old app's caches.
const V = 'c3-v3.0.11';
const SHELL = ['./', 'index.html', 'app.css', 'core.js', 'store.js', 'seed.js', 'docpdf.js', 'app.js', 'editor.js', 'more.js', 'request.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'vendor/jspdf.umd.min.js', 'vendor/qrcode.js', 'vendor/pdfjs.min.js'];
const SCOPE = new URL('./', self.location).href;
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => u === './' ? u : u + (u.endsWith('.js') || u.endsWith('.css') ? '?v=3.0.11' : ''))).catch(() => c.addAll(SHELL)))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('c3-') && k !== V).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(SCOPE)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.open(V).then(x => x.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? x.match('index.html', { ignoreSearch: true }) : undefined)).then(r => r || Response.error()))));
});
