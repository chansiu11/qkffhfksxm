import test from 'node:test';
import assert from 'node:assert/strict';
import {createAmbientManager} from '../ai/ai-manager.mjs';
function createNPC(){let elapsed=0;return {snapshot:()=>({mode:'rest',elapsed}),tick:dt=>{elapsed+=dt;return {mode:'walk',elapsed};}};}
test('fixed stepping independent of frame subdivision',()=>{const a=createAmbientManager({createNPC}),b=createAmbientManager({createNPC});a.add('a');b.add('a');a.tick(.04);b.tick(.01);b.tick(.03);assert.deepEqual(a.snapshot('a'),b.snapshot('a'));});
test('large frame delays bounded',()=>{const a=createAmbientManager({createNPC});a.add('a');assert.equal(a.tick(2),5);assert.ok(a.stats().dropped>1.8);assert.ok(a.stats().elapsed<=.101);});
test('pause, resume, remove and reset',()=>{const a=createAmbientManager({createNPC});a.add('a');a.setPaused(true);assert.equal(a.tick(.1),0);assert.equal(a.stats().resting,1);a.setPaused(false);a.tick(.02);assert.equal(a.stats().walking,1);assert.ok(a.remove('a'));assert.equal(a.stats().count,0);a.clear();assert.equal(a.stats().elapsed,0);});
test('duplicate IDs and agent limits rejected',()=>{const a=createAmbientManager({createNPC,maxAgents:1});a.add('a');assert.throws(()=>a.add('a'));assert.throws(()=>a.add('b'));});
