import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePointsPolicy,comparePointsPolicies} from '../ai/ai-points-evaluation.mjs';
import {trainPointsStrategy} from '../ai/ai-points-strategy.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
test('one remaining abstract turn has exact outcome probabilities',()=>{const s={remaining:1,scoreDifference:-1,points:2};const r=evaluatePointsPolicy(s,()=>1);close(r.win,0);close(r.tie,.47);close(r.loss,.53);close(r.meanDifference,-1.06);});
test('probabilities sum to one and invalid actions are rejected',()=>{const s={remaining:8,scoreDifference:0,points:2};const r=evaluatePointsPolicy(s,()=>0);close(r.win+r.tie+r.loss,1);close(r.meanDifference,-4);assert.throws(()=>evaluatePointsPolicy({...s,points:0},()=>2));});
test('learned and fixed policies share the same synthetic state',()=>{const m=trainPointsStrategy({episodes:100});const rows=comparePointsPolicies(m,{remaining:4,scoreDifference:0,points:2});assert.equal(rows.length,3);for(const r of rows)close(r.win+r.tie+r.loss,1);});
