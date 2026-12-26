// Network-first storefront. Never cache authenticated admin pages, API calls or product prices.
const CACHE='sp-store-shell-v5';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./manifest.webmanifest','./sp-app-192.png','./sp-app-512.png'])));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sp-store-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin)return;
 if(e.request.mode==='navigate'&&(u.pathname==='/'||u.pathname.endsWith('/index.html')||u.pathname.endsWith('/store.html')))e.respondWith(fetch(e.request).catch(()=>new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>SP Mobile Hub Store</title><body style="font:18px system-ui;padding:30px;color:#113c86"><h1>SP Mobile Hub Store</h1><p>You are offline. Connect to the internet for live stock and prices.</p><button onclick="location.reload()">Try again</button></body>',{headers:{'Content-Type':'text/html;charset=utf-8'}})));
});
