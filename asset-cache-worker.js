'use strict';

// Never serve a previous game release from local CacheStorage or HTTP cache.
const scope=new URL(self.registration.scope);
const cachePrefix='fps-media:'+scope.pathname+':';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    try{
      const names=await caches.keys();
      await Promise.all(names.filter(name=>name.startsWith(cachePrefix)).map(name=>caches.delete(name)));
    }finally{await self.clients.claim();}
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='game-cache-policy')event.ports[0]?.postMessage({policy:'network-only-v2'});
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  // Keep cross-origin services and other sites untouched. No stale offline fallback.
  event.respondWith(fetch(request,{cache:'no-store'}));
});
