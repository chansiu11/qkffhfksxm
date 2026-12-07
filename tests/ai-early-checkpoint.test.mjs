import test from 'node:test';
import assert from 'node:assert/strict';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import {validateWalkModel} from '../ai/ai-model-store.mjs';
test('first valid epoch and interval checkpoint are saved without changing final model',()=>{const rows=[];const m=trainWalkCurve({epochs:30,onCheckpoint:c=>rows.push(c)});assert.deepEqual(rows.map(c=>c.latest.history.at(-1).epoch),[1,25]);for(const c of rows){assert.deepEqual(validateWalkModel(c.latest),c.latest);assert.deepEqual(validateWalkModel(c.best),c.best);}assert.equal(m.history.at(-1).epoch,30);assert.deepEqual(m,trainWalkCurve({epochs:30}));});
