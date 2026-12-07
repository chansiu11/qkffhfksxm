// Local garden preview diagnostics only; no game or player data.
export function createRestDiagnostics(){
 let blocked=0,yielded=0,completed=0,consecutive=0,reason='initial';
 function record(event){
  if(event==='blocked'){blocked++;consecutive++;}
  else if(event==='yield'){yielded++;consecutive++;}
  else if(event==='arrived'){completed++;consecutive=0;}
  else return;
  reason=event;
 }
 function restDelay(base){
  return Math.min(8000,Math.max(0,base)*(1+Math.min(4,Math.max(0,consecutive-1))));
 }
 function snapshot(){return {blocked,yielded,completed,consecutive,reason};}
 return {record,restDelay,snapshot};
}
