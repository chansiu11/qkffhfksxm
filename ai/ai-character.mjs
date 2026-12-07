// Ambient, non-combat NPC personality and short-term movement memory.
export function createPersonality(seed=1){
 let s=seed>>>0;
 const random=()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};
 return Object.freeze({pace:.75+random()*.4,curiosity:random(),patience:random(),turnRate:2.5+random()*1.5});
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
