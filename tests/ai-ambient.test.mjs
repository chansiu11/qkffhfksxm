import test from 'node:test';
import assert from 'node:assert/strict';
import physics from '../movement-physics.js';
import {buildNavigation} from '../ai/ai-pathfinding.mjs';
import {createAmbientNPC} from '../ai/ai-ambient.mjs';
const position={x:0,y:.035,z:0};
const mesh={surfaceBelow:()=>0,move:(a,b)=>({position:{...b}})};
const graph=buildNavigation({mesh,seeds:[position],bounds:{minX:0,maxX:4,minZ:0,maxZ:4}});
test('ambient NPC autonomously walks and rests',()=>{
 const npc=createAmbientNPC({graph,mesh,position,physics,seed:9});
 let walked=false,rested=false;
 for(let i=0;i<1500;i++){const s=npc.tick(.02);if(s.mode==='walk')walked=true;if(walked&&s.mode==='rest')rested=true;assert.ok(s.position.x>=-.1&&s.position.x<=4.1&&s.position.z>=-.1&&s.position.z<=4.1);}
 assert.ok(walked&&rested);assert.ok(npc.history().some(e=>e.kind==='visited'));
});
test('same seed produces repeatable ambient movement',()=>{
 const a=createAmbientNPC({graph,mesh,position,physics,seed:12}),b=createAmbientNPC({graph,mesh,position,physics,seed:12});
 for(let i=0;i<300;i++)assert.deepEqual(a.tick(.02),b.tick(.02));
});
test('blocked NPC pauses without passing through new obstacle',()=>{
 const blocked={...mesh,move:(a,b)=>({wall:true,position:a})};
 const npc=createAmbientNPC({graph,mesh:blocked,position,physics,seed:2});
 for(let i=0;i<300;i++)npc.tick(.02);
 assert.deepEqual(npc.snapshot().position,position);
 assert.ok(npc.history().some(e=>e.kind==='blocked'));
});
test('incomplete graph rejected',()=>assert.throws(()=>createAmbientNPC({graph:{...graph,truncated:true},mesh,position,physics})));
