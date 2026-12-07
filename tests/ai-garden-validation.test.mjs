import test from 'node:test';
import assert from 'node:assert/strict';
import physics from '../movement-physics.js';
import {runGardenValidation} from '../ai/ai-garden-validation.mjs';
test('small synthetic validation matrix reports every case and sample',()=>{const r=runGardenValidation({physics,counts:[1,3],profiles:['calm','mixed'],steps:300,now:()=>0});assert.equal(r.cases,4);assert.equal(r.passed,4);for(const row of r.rows){assert.equal(row.walkingSamples+row.restingSamples,row.count*300);assert.equal(row.outOfBounds,0);}});
test('invalid matrix parameters rejected',()=>{assert.throws(()=>runGardenValidation({physics,counts:[2]}));assert.throws(()=>runGardenValidation({physics,profiles:['unknown']}));assert.throws(()=>runGardenValidation({physics,steps:3001}));});
