import test from 'node:test';
import assert from 'node:assert/strict';
import {previewPixelRatio,createPreviewFrameClock} from '../ai/ai-preview-quality.mjs';
test('quality settings bound drawing buffer resolution',()=>{
 assert.equal(previewPixelRatio('low',3),.75);assert.equal(previewPixelRatio('balanced',3),1);assert.equal(previewPixelRatio('high',3),1.5);assert.equal(previewPixelRatio('high',1),1);assert.equal(previewPixelRatio('unknown',NaN),1);
});
test('frame clock resets after hidden tab and caps simulation time',()=>{
 const c=createPreviewFrameClock();assert.deepEqual(c.tick(100),{interval:0,dt:0});assert.deepEqual(c.tick(120),{interval:20,dt:.02});assert.deepEqual(c.tick(1120),{interval:1000,dt:.05});c.reset();assert.deepEqual(c.tick(5000),{interval:0,dt:0});
});
