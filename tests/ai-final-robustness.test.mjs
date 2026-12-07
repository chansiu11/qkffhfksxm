import test from 'node:test';
import assert from 'node:assert/strict';
import {previewPixelRatio,createPreviewFrameClock} from '../ai/ai-preview-quality.mjs';
import {validateWalkModel} from '../ai/ai-model-store.mjs';
import {createCurveStudy} from '../ai/ai-animation-study.mjs';
test('unknown quality keys and backward timestamps are safe',()=>{
 assert.equal(previewPixelRatio('constructor',2),1);
 assert.equal(previewPixelRatio('__proto__',2),1);
 const c=createPreviewFrameClock();c.tick(100);assert.equal(c.tick(80).dt,0);assert.equal(c.tick(120).dt,.02);
});
test('sparse educational model arrays are rejected',()=>{
 const m={version:1,kind:'synthetic-walk-curve',layers:[1,8,8,1],weights:[Array.from({length:8},()=>[0]),Array.from({length:8},()=>Array(8).fill(0)),[Array(8).fill(0)]],biases:[Array(8).fill(0),Array(8).fill(0),[0]],initialLoss:1,finalLoss:.2,history:[{epoch:1,loss:.2}]};
 assert.ok(validateWalkModel(m));
 delete m.weights[0][0];assert.throws(()=>validateWalkModel(m));
 m.weights[0][0]=[0];delete m.biases[0][0];assert.throws(()=>validateWalkModel(m));
});
test('sparse or null curve points rejected',()=>{assert.throws(()=>createCurveStudy([null,{prediction:1}]));assert.throws(()=>createCurveStudy(Array(2)));});
