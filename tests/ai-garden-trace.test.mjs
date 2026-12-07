import test from 'node:test';
import assert from 'node:assert/strict';
import {createGardenTrace} from '../ai/ai-garden-trace.mjs';
test('records state changes and durations without duplicate events',()=>{
 const t=createGardenTrace();t.observe('a',{mode:'rest',diagnostics:{reason:'initial'}},0);t.observe('a',{mode:'walk'},1);t.observe('a',{mode:'walk'},2);t.observe('a',{mode:'rest',diagnostics:{reason:'yield'}},3);
 assert.deepEqual(t.read('a'),{label:'yield',duration:0,seconds:{walk:2,rest:1},events:[{label:'initial',time:0},{label:'walk',time:1},{label:'yield',time:3}]});
});
test('trace bounded, independent and resettable',()=>{
 const t=createGardenTrace({limit:2});t.observe('a',{mode:'walk'},0);t.observe('b',{mode:'rest'},0);t.observe('a',{mode:'rest'},1);t.observe('a',{mode:'walk'},2);
 assert.equal(t.read('a').events.length,2);assert.equal(t.read('b').events.length,1);const r=t.read('a');r.events[0].label='changed';assert.equal(t.read('a').events[0].label,'rest');t.clear();assert.equal(t.read('a'),null);
});
test('out of order or invalid samples ignored',()=>{const t=createGardenTrace();t.observe('a',{mode:'walk'},3);t.observe('a',{mode:'rest'},2);t.observe('a',{mode:'rest'},NaN);assert.equal(t.read('a').label,'walk');});
