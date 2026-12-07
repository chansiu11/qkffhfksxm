import {MODEL_KEY,parseWalkModel,visualPaceEnabled} from './ai-model-store.mjs';
import {sampleWalkCurve} from './ai-walk-comparison.mjs';
// Cosmetic playback rate only. Never writes to positions, collisions, input or match state.
export function createVisualWalkRate({readText,readEnabled=()=>true,now=()=>performance.now()}){
 let nextRead=-Infinity,raw=null,points=null,enabled=false;
 function refresh(){
  const t=now();if(t<nextRead)return;nextRead=t+1000;
  let value;try{enabled=readEnabled()===true;value=enabled?readText():null;}catch{enabled=false;value=null;}
  if(value===raw)return;raw=value;points=null;
  if(typeof raw==='string')try{points=sampleWalkCurve(parseWalkModel(raw));}catch{}
 }
 return function rate(base){
  if(!Number.isFinite(base))return 1;
  refresh();if(!enabled||!points||base<=0||base>=1)return base;
  const x=base*(points.length-1),i=Math.floor(x),j=Math.min(i+1,points.length-1);
  const p=points[i].prediction+(points[j].prediction-points[i].prediction)*(x-i);
  if(!Number.isFinite(p))return base;
  const prediction=Math.max(0,Math.min(1,p));
  // Small bounded cosmetic adjustment preserves the established animation range.
  return Math.max(.45,Math.min(1.55,base+Math.max(-.08,Math.min(.08,(prediction-base)*.2))));
 };
}
if(typeof window!=='undefined')window.localVisualWalkRate=createVisualWalkRate({readText:()=>window.localStorage.getItem(MODEL_KEY),readEnabled:()=>visualPaceEnabled(window.localStorage)});
