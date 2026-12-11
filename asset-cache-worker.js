'use strict';

const scope=new URL(self.registration.scope);
const legacyPrefix='fps-media:'+scope.pathname+':';
const prefix='fps-device-assets:'+scope.pathname+':';
const cacheName=prefix+'v1';
const mediaPath=/^(?:assets\/|audio\/).+\.(?:glbz|glb|gltf|bin|png|jpe?g|webp|avif|svg|ktx2|mp3|ogg|wav|m4a)$/i;
const mediaMaxAge=24*60*60*1000;

self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    try{
      const names=await caches.keys();
      await Promise.all(names.filter(name=>name.startsWith(legacyPrefix)||
        (name.startsWith(prefix)&&name!==cacheName)).map(name=>caches.delete(name)));
    }catch{}
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='game-cache-policy')event.ports[0]?.postMessage({policy:'device-media-v1'});
});

async function readMedia(request,url,keepAlive){
  const retry=url.searchParams.has('retry');
  url.searchParams.delete('retry');
  const cache=await caches.open(cacheName).catch(()=>null);
  if(cache){
    if(retry){
      // The map loader retries if decompression or GLB validation fails.
      await cache.delete(url.href).catch(()=>{});
    }else{
      const saved=await cache.match(url.href).catch(()=>null);
      const date=Date.parse(saved?.headers.get('date')||'');
      const versionedMap=/^assets\/maps\/.+\.glbz$/i.test(url.pathname.slice(scope.pathname.length))&&url.searchParams.has('v');
      if(saved&&(versionedMap||Date.now()-date<mediaMaxAge))return saved;
    }
  }
  const response=await fetch(request,{cache:'no-store'});
  if(cache&&response.status===200&&!response.redirected&&
    !/text\/html/i.test(response.headers.get('content-type')||'')&&
    response.headers.get('vary')!=='*'){
    const save=cache.put(url.href,response.clone()).catch(()=>{});
    keepAlive(save);
  }
  return response;
}

self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const relativePath=url.pathname.slice(scope.pathname.length);
  if(!mediaPath.test(relativePath)||request.headers.has('range')){
    event.respondWith(fetch(request,{cache:'no-store'}));
    return;
  }
  let save;
  const response=readMedia(request,url,pending=>{save=pending;});
  event.respondWith(response);
  event.waitUntil(response.then(()=>save,()=>{}));
});
