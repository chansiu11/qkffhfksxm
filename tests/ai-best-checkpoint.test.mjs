import test from 'node:test';
import assert from 'node:assert/strict';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import {validateWalkModel} from '../ai/ai-model-store.mjs';
test('best checkpoint is valid and no worse than last epoch',()=>{let q;const m=trainWalkCurve({epochs:40,onSummary:s=>q=s});assert.ok(q.bestLoss<=m.finalLoss+1e-12);assert.deepEqual(validateWalkModel(q.bestModel),q.bestModel);assert.equal(q.bestModel.history.at(-1).epoch,q.bestEpoch);assert.ok([q.trainLoss,q.testLoss,q.finalTestLoss].every(Number.isFinite));});
test('resume retains input and can select previous checkpoint',()=>{const a=trainWalkCurve({epochs:10});const before=JSON.stringify(a);let q;const b=trainWalkCurve({epochs:15,previous:a,onSummary:s=>q=s});assert.equal(JSON.stringify(a),before);assert.equal(b.history.at(-1).epoch,25);assert.ok(q.bestEpoch>=10&&q.bestEpoch<=25);assert.ok(q.bestLoss<=Math.min(a.finalLoss,b.finalLoss)+1e-12);assert.deepEqual(validateWalkModel(q.bestModel),q.bestModel);});
test('progress reports finite training and validation losses',()=>{let n=0;trainWalkCurve({epochs:12,onProgress:p=>{n++;assert.ok([p.trainLoss,p.loss,p.bestLoss].every(Number.isFinite));assert.ok(p.bestLoss<=p.loss+1e-12);}});assert.equal(n,3);});
