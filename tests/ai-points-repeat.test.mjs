import test from 'node:test';
import assert from 'node:assert/strict';
import {repeatPointsStudy,evaluateHeldOutPoints} from '../ai/ai-points-repeat.mjs';
test('independent trials select by validation and report separate evaluation',()=>{let progress=[];const r=repeatPointsStudy({episodes:100,runs:2,onProgress:p=>progress.push(p)});assert.equal(r.report.total,200);assert.equal(progress.at(-1).completed,200);assert.equal(r.report.trials.length,2);assert.equal(r.report.trials[r.report.selectedRun-1].validationScore,Math.max(...r.report.trials.map(t=>t.validationScore)));assert.equal(r.model.episodes,100);for(const h of r.report.holdout)assert.equal(h.wins+h.ties+h.losses,500);assert.deepEqual(evaluateHeldOutPoints(r.model),r.report.holdout);});
test('batch limits',()=>{assert.throws(()=>repeatPointsStudy({episodes:10000,runs:3}));assert.throws(()=>repeatPointsStudy({episodes:100,runs:1}));});
