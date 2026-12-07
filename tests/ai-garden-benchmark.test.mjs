import test from 'node:test';
import assert from 'node:assert/strict';
import physics from '../movement-physics.js';
import {runGardenBenchmark} from '../ai/ai-garden-benchmark.mjs';
test('twelve neutral garden mannequins remain finite, within bounds and separated',()=>{
 const r=runGardenBenchmark({physics,count:12,steps:1500});
 assert.equal(r.outOfBounds,0);assert.ok(r.minSpacing>=.75999);assert.ok(r.maxStepDistance<.1);assert.ok(r.completed>0);
});
test('single mannequin benchmark handles no pairwise distances',()=>{
 const r=runGardenBenchmark({physics,count:1,steps:500});assert.equal(r.minSpacing,null);assert.equal(r.outOfBounds,0);assert.ok(r.completed>0);
});
