import test from 'node:test';
import assert from 'node:assert/strict';
import physics from '../movement-physics.js';
import {buildNavigation} from '../ai/ai-pathfinding.mjs';
import {createAmbientNPC} from '../ai/ai-ambient.mjs';
import {createAmbientManager} from '../ai/ai-manager.mjs';
test('six garden mannequins maintain spacing on flat synthetic floor',()=>{
 const mesh={surfaceBelow:()=>0,move:(a,b)=>({position:{...b}})};
 const points=[{x:0,y:.035,z:0},{x:2,y:.035,z:0},{x:4,y:.035,z:0},{x:0,y:.035,z:3},{x:2,y:.035,z:3},{x:4,y:.035,z:3}];
 const graph=buildNavigation({mesh,seeds:points,bounds:{minX:0,maxX:5,minZ:0,maxZ:5}});
 const manager=createAmbientManager({createNPC:createAmbientNPC});points.forEach((position,i)=>manager.add(i,{graph,mesh,position,physics,seed:i*19+13}));
 let moved=false,min=Infinity;
 for(let k=0;k<2000;k++){manager.tick(.02);const ps=points.map((_,i)=>manager.snapshot(i).position);for(let i=0;i<ps.length;i++){if(Math.hypot(ps[i].x-points[i].x,ps[i].z-points[i].z)>.5)moved=true;for(let j=0;j<i;j++)min=Math.min(min,Math.hypot(ps[i].x-ps[j].x,ps[i].z-ps[j].z));}}
 assert.ok(moved);assert.ok(min>=.75999);
});
