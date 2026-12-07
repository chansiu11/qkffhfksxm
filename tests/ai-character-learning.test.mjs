import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersonality,createMovementMemory} from '../ai/ai-character.mjs';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
test('seeded personalities',()=>{assert.deepEqual(createPersonality(7),createPersonality(7));assert.notDeepEqual(createPersonality(7),createPersonality(8));});
test('memory bounded and expires',()=>{const m=createMovementMemory({limit:2,ttl:100});const p={x:1,y:2,z:3};m.remember('visited',p,0);m.remember('blocked',p,10);m.remember('rested',p,20);assert.equal(m.read(25).length,2);assert.equal(m.read(121).length,0);});
test('neural network reduces synthetic validation loss',()=>{const m=trainWalkCurve();assert.ok(m.finalLoss<m.initialLoss);assert.ok(m.finalLoss<.02);assert.deepEqual(m.layers,[1,8,8,1]);});
