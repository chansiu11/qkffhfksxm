import {resolveGardenProfile} from './ai-character.mjs';
import {spreadGardenStarts} from './ai-garden-layout.mjs';
import {buildNavigation} from './ai-pathfinding.mjs';
import {createAmbientNPC} from './ai-ambient.mjs';
import {createAmbientManager} from './ai-manager.mjs';
// Synthetic garden benchmark only; excludes WebGL, actual maps and networking.
export function runGardenBenchmark({physics,count=12,steps=1500,spread=false,stagger=0,profile='natural',now=()=>globalThis.performance?.now()??Date.now()}={}){
 if(!['natural','calm','curious','steady','mixed'].includes(profile)||![1,3,6,9,12].includes(count)||!Number.isInteger(steps)||steps<1||steps>10000)throw Error('invalid benchmark options');
 const mesh={surfaceBelow:(x,z,top,bottom)=>x>=0&&x<=8&&z>=0&&z<=8&&top>=0&&bottom<=0?0:NaN,move:(a,b)=>({position:{...b}})};
 let points=Array.from({length:count},(_,i)=>({x:1+(i%4)*2,y:.035,z:1+Math.floor(i/4)*2}));
 const graph=buildNavigation({mesh,seeds:points,bounds:{minX:0,maxX:8,minZ:0,maxZ:8}});
 if(spread)points=spreadGardenStarts(graph.nodes.filter(n=>n.x>=.5&&n.x<=7.5&&n.z>=.5&&n.z<=7.5),count);
 if(points.length!==count)throw Error('insufficient garden starts');
 const manager=createAmbientManager({createNPC:createAmbientNPC,maxAgents:12});
 points.forEach((position,i)=>manager.add(i,{graph,mesh,position,physics,seed:13+i*19,initialRestMs:i*stagger,profile:resolveGardenProfile(profile,i)}));
 let minSpacing=Infinity,maxStepDistance=0,outOfBounds=0,tickMs=0,peakTickMs=0,spacingViolations=0,walkingSamples=0,restingSamples=0;
 let previous=points.map(p=>({...p}));
 for(let k=0;k<steps;k++){
  const start=now();manager.tick(.02);const elapsed=Math.max(0,now()-start);tickMs+=elapsed;peakTickMs=Math.max(peakTickMs,elapsed);
  const snapshots=points.map((_,i)=>manager.snapshot(i));
  for(const s of snapshots){if(s.mode==='walk')walkingSamples++;else restingSamples++;}
  const positions=snapshots.map(s=>s.position);
  for(let i=0;i<positions.length;i++){const p=positions[i],q=previous[i];if(![p.x,p.y,p.z].every(Number.isFinite)||p.x<-.01||p.x>8.01||p.z<-.01||p.z>8.01)outOfBounds++;
   maxStepDistance=Math.max(maxStepDistance,Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z));for(let j=0;j<i;j++){const d=Math.hypot(p.x-positions[j].x,p.z-positions[j].z);minSpacing=Math.min(minSpacing,d);if(d<.75999)spacingViolations++;}}
  previous=positions;
 }
 const totals=points.reduce((s,_,i)=>{const d=manager.snapshot(i).diagnostics;return {completed:s.completed+d.completed,yielded:s.yielded+d.yielded,blocked:s.blocked+d.blocked};},{completed:0,yielded:0,blocked:0});
 return {profile,count,steps,spacingViolations,walkingSamples,restingSamples,simulatedSeconds:steps*.02,graphNodes:graph.nodes.length,averageTickMs:tickMs/steps,peakTickMs,minSpacing:Number.isFinite(minSpacing)?minSpacing:null,maxStepDistance,outOfBounds,...totals};
}
