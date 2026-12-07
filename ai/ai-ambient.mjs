import {createAmbientLifecycle} from './ai-ambient-lifecycle.mjs';
import {createRestDiagnostics} from './ai-rest-diagnostics.mjs';
import {personalSpaceMesh} from './ai-personal-space.mjs';
import {findPath} from './ai-pathfinding.mjs';
import {createWalker} from './ai-movement.mjs';
import {createPersonality,createMovementMemory} from './ai-character.mjs';
// Ambient NPC only: visits nearby leisure waypoints and pauses.
// No player observations or competitive-game actions are inputs.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export function createAmbientNPC({graph,mesh,position,physics,seed=1,initialRestMs=0,profile='natural'}){
 if(!Array.isArray(graph?.nodes)||!graph.nodes.length||graph.truncated)throw Error('complete local navigation graph required');
 const personality=createPersonality(seed,profile),memory=createMovementMemory(),diagnostics=createRestDiagnostics(),lifecycle=createAmbientLifecycle();
 const walker=createWalker({position,physics,maxSpeed:1.8*personality.pace,turnSpeed:personality.turnRate});
 let s=seed>>>0,clock=0,nextDecision=Math.max(0,Math.min(4000,Number.isFinite(initialRestMs)?initialRestMs:0)),goal=null;
 const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
 const pause=(reason='no-route')=>{walker.setPath([]);goal=null;lifecycle.transition(reason,clock);nextDecision=clock+diagnostics.restDelay(450+personality.patience*1200+rand()*450);};
 function choose(){
  const p=walker.state.position,now=clock;
  let nearest=null,best=Infinity;
  for(const n of graph.nodes){const d=dist(n,p);if(d<best){best=d;nearest=n;}}
  if(!nearest||best>graph.spacing*1.5){pause();return;}
  const recent=memory.read(now);
  const candidates=[];
  // Bounded neighborhood traversal, independent of game characters.
  const seen=new Set([nearest.id]),queue=[{id:nearest.id,depth:0}];
  for(let i=0;i<queue.length&&queue.length<240;i++){
   const {id,depth}=queue[i],n=graph.nodes[id];
   if(depth>=3&&depth<=10)candidates.push(n);
   if(depth>=10)continue;
   for(const e of n.edges){if(seen.has(e.to)||queue.length>=240)continue;seen.add(e.to);queue.push({id:e.to,depth:depth+1});}
  }
  const ranked=candidates.map(n=>{
   const visits=recent.filter(e=>e.kind==='visited'&&dist(e.position,n)<.8).length;
   const blocked=recent.some(e=>e.kind==='blocked'&&dist(e.position,n)<1);
   return {n,score:rand()*.65+personality.curiosity*dist(n,p)*.15-visits*.8-(blocked?4:0)};
  }).sort((a,b)=>b.score-a.score);
  for(const {n,score} of ranked.slice(0,5)){
   if(score< -1)continue;
   const path=findPath(graph,nearest.id,n.id,{maxVisited:600});
   if(!path||path.length<2)continue;
   goal={x:n.x,y:n.y,z:n.z};walker.setPath(path);lifecycle.transition('walking',clock);return;
  }
  pause();
 }
 function tick(dt,neighbors=[]){
  if(!Number.isFinite(dt)||dt<=0)return snapshot();
  dt=Math.min(dt,.05);clock+=dt*1000;lifecycle.advance(clock);
  if(lifecycle.summary().mode==='rest'&&clock>=nextDecision)choose();
  if(lifecycle.summary().mode==='walk'){
   let yielded=false;
   const local=personalSpaceMesh(mesh,neighbors);
   const adapter={surfaceBelow:local.surfaceBelow,move(...args){const hit=local.move(...args);yielded||=!!hit?.personalSpace;return hit;}};
   walker.tick(dt,adapter);
   if(yielded){diagnostics.record('yield');pause('yielding');nextDecision=clock+diagnostics.restDelay(250+rand()*650);return snapshot();}
   if(walker.state.status==='arrived'){diagnostics.record('arrived');memory.remember('visited',walker.state.position,clock);pause('resting');}
   else if(walker.state.status==='blocked'){diagnostics.record('blocked');memory.remember('blocked',goal||walker.state.position,clock);pause('blocked');}
  }
  return snapshot();
 }
 function snapshot(){const behavior=lifecycle.summary();return {mode:behavior.mode,behavior,position:{...walker.state.position},yaw:walker.state.yaw,animation:walker.state.animation,goal:goal&&{...goal},personality,diagnostics:diagnostics.snapshot()};}
 return {tick,snapshot,history:()=>memory.read(clock),behaviorHistory:()=>lifecycle.snapshot()};
}
