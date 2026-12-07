import test from 'node:test';
import assert from 'node:assert/strict';
import physics from '../movement-physics.js';
import {createWalker} from '../ai/ai-movement.mjs';
const point=(x,z=0)=>({x,y:.035,z});
const flat={surfaceBelow:()=>0,move:(a,b)=>({position:{...b}})};
test('walker follows corners without teleportation',()=>{
 const w=createWalker({position:point(0),physics});
 w.setPath([point(0),point(2),point(2,2)]);
 let before={...w.state.position};
 for(let i=0;i<400&&w.state.status==='walking';i++){
  w.tick(.02,flat);
  assert.ok(Math.hypot(w.state.position.x-before.x,w.state.position.z-before.z)<=.049);
  before={...w.state.position};
 }
 assert.equal(w.state.status,'arrived');
 assert.ok(Math.hypot(w.state.position.x-2,w.state.position.z-2)<.11);
});
test('walker stops at changed geometry',()=>{
 const w=createWalker({position:point(0),physics});
 w.setPath([point(2)]);
 const mesh={...flat,move:(a,b)=>b.x>.5?{wall:true,position:a}:{position:b}};
 for(let i=0;i<200;i++)w.tick(.02,mesh);
 assert.equal(w.state.status,'blocked');
 assert.ok(w.state.position.x<=.5);
});
test('walker stops at missing ground',()=>{
 const w=createWalker({position:point(0),physics});
 w.setPath([point(2)]);
 const mesh={...flat,surfaceBelow:x=>x>.5?NaN:0};
 for(let i=0;i<200;i++)w.tick(.02,mesh);
 assert.equal(w.state.status,'blocked');
 assert.ok(w.state.position.x<=.5);
});
test('yaw turns gradually and idle stays idle',()=>{
 const w=createWalker({position:point(0),physics});
 w.tick(.02,flat);assert.equal(w.state.status,'idle');
 w.setPath([point(2)]);w.tick(.02,flat);
 assert.ok(w.state.yaw>0&&w.state.yaw<=.07600001);
 w.setPath([]);assert.equal(w.state.animation,'idle');
});
