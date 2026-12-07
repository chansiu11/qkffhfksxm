// Rendering settings for the standalone neutral mannequin preview.
export function previewPixelRatio(mode,deviceRatio=1){
 const ratio=Number.isFinite(deviceRatio)&&deviceRatio>0?deviceRatio:1;
 const cap={low:.75,balanced:1,high:1.5}[mode]??1;
 return Math.max(.5,Math.min(ratio,cap));
}
export function createPreviewFrameClock(){
 let last=null;
 function reset(){last=null;}
 function tick(now){
  if(!Number.isFinite(now)){reset();return {interval:0,dt:0};}
  const interval=last===null?0:Math.max(0,now-last);last=now;
  return {interval,dt:Math.min(.05,interval/1000)};
 }
 return {tick,reset};
}
