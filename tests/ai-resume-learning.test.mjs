import test from 'node:test';
import assert from 'node:assert/strict';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import {validateWalkModel} from '../ai/ai-model-store.mjs';
import {sampleWalkCurve} from '../ai/ai-walk-comparison.mjs';
test('resume preserves original model and cumulative epochs',()=>{const a=trainWalkCurve({epochs:10});const before=JSON.stringify(a);const b=trainWalkCurve({epochs:15,previous:a});assert.equal(JSON.stringify(a),before);assert.equal(b.history.at(-1).epoch,25);assert.equal(b.initialLoss,a.initialLoss);assert.deepEqual(b.history.slice(0,a.history.length),a.history);assert.notDeepEqual(b.weights,a.weights);assert.ok(Number.isFinite(b.finalLoss));assert.deepEqual(validateWalkModel(b),b);});
test('resume cumulative limit enforced',()=>{const a=trainWalkCurve({epochs:5});assert.throws(()=>trainWalkCurve({epochs:500,previous:a}));});
test('curve comparison uses finite learned predictions',()=>{const a=trainWalkCurve({epochs:120});const p=sampleWalkCurve(a);assert.equal(p.length,51);assert.equal(p[0].target,0);assert.equal(p.at(-1).target,1);assert.ok(p.every(q=>Number.isFinite(q.prediction)));assert.ok(p.reduce((s,q)=>s+(q.target-q.prediction)**2,0)/p.length<.02);});
