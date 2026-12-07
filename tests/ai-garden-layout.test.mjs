import test from 'node:test';
import assert from 'node:assert/strict';
import physics from '../movement-physics.js';
import {spreadGardenStarts} from '../ai/ai-garden-layout.mjs';
import {runGardenBenchmark} from '../ai/ai-garden-benchmark.mjs';
test('garden layout spreads twelve points reproducibly',()=>{
 const points=Array.from({length:81},(_,i)=>({x:i%9,y:0,z:Math.floor(i/9)}));
 const p=spreadGardenStarts(points,12);assert.equal(p.length,12);assert.deepEqual(p,spreadGardenStarts(points,12));
 for(let i=0;i<p.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(p[i].x-p[j].x,p[i].z-p[j].z)>=1.2);
});
test('small garden returns only available separated starts',()=>{assert.equal(spreadGardenStarts([{x:0,y:0,z:0},{x:.1,y:0,z:0}],12).length,1);});
test('distributed staggered garden improves fixed synthetic benchmark',()=>{
 const baseline=runGardenBenchmark({physics,count:12,steps:1500});
 const changed=runGardenBenchmark({physics,count:12,steps:1500,spread:true,stagger:240});
 assert.equal(changed.outOfBounds,0);assert.ok(changed.minSpacing>=.75999);
 assert.ok(changed.completed>baseline.completed);assert.ok(changed.yielded<baseline.yielded);
});
