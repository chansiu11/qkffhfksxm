// Manager for the isolated ambient NPC preview. No online match integration.
export function createAmbientManager({createNPC,maxAgents=12,step=.02,maxSteps=5}){
 if(typeof createNPC!=='function'||!Number.isInteger(maxAgents)||maxAgents<1||maxAgents>32||!Number.isFinite(step)||step<=0||step>.05||!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>10)throw Error('invalid manager options');
 const agents=new Map();let acc=0,paused=false,elapsed=0,dropped=0;
 function add(id,options){
  if(agents.has(id)||agents.size>=maxAgents)throw Error('NPC limit or duplicate id');
  const npc=createNPC(options);
  if(typeof npc?.tick!=='function'||typeof npc?.snapshot!=='function')throw Error('invalid NPC');
  agents.set(id,{npc,state:npc.snapshot()});return id;
 }
 function remove(id){return agents.delete(id);}
 function clear(){agents.clear();acc=0;elapsed=0;dropped=0;}
 function setPaused(value){paused=!!value;acc=0;}
 function tick(dt){
  if(paused||!Number.isFinite(dt)||dt<=0)return 0;
  acc+=dt;const available=Math.floor((acc+1e-9)/step),count=Math.min(maxSteps,available);
  if(available>maxSteps)dropped+=(available-maxSteps)*step;
  acc=Math.max(0,acc-available*step);
  for(let i=0;i<count;i++){
   // Rotate update order so the same mannequin does not always go first.
   const entries=[...agents.values()],offset=entries.length?Math.round(elapsed/step)%entries.length:0;
   for(let j=0;j<entries.length;j++){
    const entry=entries[(j+offset)%entries.length];
    const neighbors=entries.filter(e=>e!==entry&&e.state.position).map(e=>e.state.position);
    entry.state=entry.npc.tick(step,neighbors);
   }
   elapsed+=step;
  }
  return count;
 }
 function snapshot(id){return agents.get(id)?.state;}
 function stats(){let walking=0;for(const {state} of agents.values())if(state.mode==='walk')walking++;return {count:agents.size,walking,resting:agents.size-walking,elapsed,dropped,paused};}
 return {add,remove,clear,setPaused,tick,snapshot,stats};
}
