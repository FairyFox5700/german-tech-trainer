const CACHE = 'werkwort-v7';
const ASSETS = ['./','./index.html','./styles.css','./src/app.js','./src/core.js','./src/grammar-course.js','./src/grammar-course-ui.js','./content/catalog.json','./content/grammar.json','./content/grammar-course.json','./content/listening-plan.json','./content/resources.json','./manifest.webmanifest','./assets/icon.svg'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
    return response;
  }).catch(async()=>await caches.match(event.request) || (event.request.mode==='navigate' ? caches.match('./index.html') : Response.error())));
});
