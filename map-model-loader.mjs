// One versioned model per map for browser rendering and host geometry.
// Pages and intermediary caches can deliver either gzip bytes or a decoded GLB.
const MAP_FILES=Object.freeze({
  ascent:'ascent-optimized-v2.glbz',
  haven:'haven-optimized-v3-lossless.glbz',
  pearl:'pearl-optimized-v2.glbz',
  lotus:'lotus-textured-lossless-v5.glbz'
});
export async function loadMapBuffer(map, textured=false) {
  if(!Object.prototype.hasOwnProperty.call(MAP_FILES,map))throw Error('지원하지 않는 맵: '+map);
  const url=new URL('./assets/maps/'+MAP_FILES[map]+'?v=optimized-maps-dec8',import.meta.url);
  for (let attempt=0;attempt<2;attempt++) {
    if (attempt) url.searchParams.set('retry',String(Date.now()));
    try {
      const response=await fetch(url,{cache:'no-store'});
      if(!response.ok) throw Error('HTTP '+response.status);
      const blob=await response.blob();
      const prefix=new Uint8Array(await blob.slice(0,2).arrayBuffer());
      const buffer=prefix[0]===31 && prefix[1]===139
        ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
        : await blob.arrayBuffer();
      const header=new DataView(buffer);
      if(buffer.byteLength<20 || header.getUint32(0)!==0x676c5446 || header.getUint32(8,true)!==buffer.byteLength)
        throw Error('GLB 파일 길이 또는 형식 오류');
      return buffer;
    } catch(error) {
      if(attempt) throw Error(map+' 모델 다운로드 · '+error.message);
    }
  }
}
