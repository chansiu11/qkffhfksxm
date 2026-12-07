import test from 'node:test';
import assert from 'node:assert/strict';
import {createCurveStudy,createFrameMeter} from '../ai/ai-animation-study.mjs';
test('study interpolates and clamps visual values',()=>{const f=createCurveStudy([{prediction:-1},{prediction:2}]);assert.deepEqual(f(.5),{reference:.5,learned:.5});assert.equal(f(2).learned,1);assert.equal(f(-1).learned,0);});
test('meter uses bounded recent samples and separates interval from work',()=>{const m=createFrameMeter(2);m.add(20,5);m.add(10,2);m.add(10,4);assert.deepEqual(m.read(),{fps:100,frameMs:10,workMs:3,samples:2});m.clear();assert.equal(m.read().samples,0);});
test('invalid samples ignored or rejected',()=>{assert.throws(()=>createCurveStudy([{prediction:NaN},{prediction:1}]));const m=createFrameMeter();m.add(NaN,1);m.add(0,1);m.add(10,-1);assert.equal(m.read().samples,0);});
