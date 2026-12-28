// Network-first storefront. Never cache authenticated admin pages, API calls or product prices.
const CACHE='sp-store-shell-v5';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./manifest.webmanifest','./sp-app-192.png','./sp-app-512.png'])));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sp-store-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin)return;
 if(e.request.mode==='navigate'&&(u.pathname==='/'||u.pathname.endsWith('/index.html')||u.pathname.endsWith('/store.html')))e.respondWith(fetch(e.request).catch(()=>new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>SP Mobile Hub Store</title><body style="font:18px system-ui;padding:30px;color:#113c86"><h1>SP Mobile Hub Store</h1><p>You are offline. Connect to the internet for live stock and prices.</p><button onclick="location.reload()">Try again</button></body>',{headers:{'Content-Type':'text/html;charset=utf-8'}})));
});

// Only owner-authenticated browsers can subscribe through the private API.
self.addEventListener('push',e=>{
 let data;try{data=e.data?.json()||{}}catch{data={}}
 const kind=data.kind;
 const title=kind==='test'?'SP Mobile Hub · Test alert':kind==='repair'?'New mobile repair booking':kind==='order'?'New order received':'New store activity';
 e.waitUntil(self.registration.showNotification(title,{body:kind==='test'?'Notifications are working.':'Open your admin dashboard to view details.',icon:'./sp-app-192.png',badge:'./sp-app-192.png',tag:typeof data.id==='string'?data.id:undefined,data:{url:new URL('./admin.html',self.location.href).href},vibrate:[200,100,200]}));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const url=new URL('./admin.html',self.location.href).href;
 e.waitUntil((async()=>{const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const page of pages){if(page.url===url){await page.focus();return}}await self.clients.openWindow(url)})());
});
