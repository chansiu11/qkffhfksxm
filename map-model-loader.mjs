// Pages and intermediary caches can deliver either gzip bytes or a decoded GLB.
export async function loadMapBuffer(map, textured=false) {
  const url = new URL('./assets/maps/'+map+(map==='lotus' && textured ? '-textured-v1.glbz' : '-optimized-v1.glbz')+(map==='haven'?'?v=haven-compact1':'?v=map-load2'),import.meta.url);
  for (let attempt=0;attempt<2;attempt++) {
    if (attempt) url.searchParams.set('retry',String(Date.now()));
    try {
      const response=await fetch(url);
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
