import test from 'node:test';
import assert from 'node:assert/strict';
import {createRestDiagnostics} from '../ai/ai-rest-diagnostics.mjs';
test('repeated interruptions increase rest delay within cap',()=>{
 const d=createRestDiagnostics();d.record('blocked');assert.equal(d.restDelay(500),500);
 d.record('yield');assert.equal(d.restDelay(500),1000);
 for(let i=0;i<20;i++)d.record('blocked');assert.equal(d.restDelay(3000),8000);
});
test('completed walk resets interruption streak',()=>{
 const d=createRestDiagnostics();d.record('yield');d.record('blocked');d.record('arrived');
 assert.deepEqual(d.snapshot(),{blocked:1,yielded:1,completed:1,consecutive:0,reason:'arrived'});
 assert.equal(d.restDelay(500),500);
});
test('snapshot cannot mutate counters',()=>{
 const d=createRestDiagnostics();d.snapshot().blocked=100;assert.equal(d.snapshot().blocked,0);
});
