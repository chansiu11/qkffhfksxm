// Ambient, non-combat NPC personality and short-term movement memory.
export const AMBIENT_PROFILES=Object.freeze({
 natural:'자연스러운 개인차',calm:'차분한 산책',curious:'호기심 많은 산책',steady:'일정한 산책'
});
export function resolveGardenProfile(selection,index){
 if(selection==='mixed')return ['calm','curious','steady'][Math.abs(Math.trunc(index)||0)%3];
 return Object.hasOwn(AMBIENT_PROFILES,selection)?selection:'natural';
}
export function createPersonality(seed=1,profile='natural'){
 let s=seed>>>0;
 const random=()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};
 const base={pace:.75+random()*.4,curiosity:random(),patience:random(),turnRate:2.5+random()*1.5};
 const p=resolveGardenProfile(profile,0);
 if(p==='calm'){base.pace=.75+base.pace*.08;base.curiosity*=.45;base.patience=.7+base.patience*.3;}
 else if(p==='curious'){base.pace=.95+(base.pace-.75)*.4;base.curiosity=.7+base.curiosity*.3;base.patience*=.4;}
 else if(p==='steady'){base.pace=.92+(base.pace-.75)*.15;base.curiosity=.45+base.curiosity*.1;base.patience=.45+base.patience*.1;}
 return Object.freeze(base);
}
export function createMovementMemory({limit=64,ttl=30000}={}){
 const entries=[];
 function prune(now){while(entries.length&&now-entries[0].time>ttl)entries.shift();}
 function remember(kind,position,now){
  if(!['visited','blocked','rested'].includes(kind)||!position||![position.x,position.y,position.z,now].every(Number.isFinite))return;
  prune(now);entries.push({kind,position:{x:position.x,y:position.y,z:position.z},time:now});
  while(entries.length>limit)entries.shift();
 }
 function read(now){prune(now);return entries.map(e=>({...e,position:{...e.position}}));}
 return {remember,read,clear:()=>{entries.length=0;}};
}
