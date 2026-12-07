import test from 'node:test';
import assert from 'node:assert/strict';
import {createAmbientLifecycle} from '../ai/ai-ambient-lifecycle.mjs';
test('waiting, walking and resting preserve legacy modes',()=>{const l=createAmbientLifecycle();l.transition('walking',100);l.transition('resting',350);l.advance(500);const s=l.snapshot();assert.equal(s.mode,'rest');assert.equal(s.durationsMs.waiting,100);assert.equal(s.durationsMs.walking,250);assert.equal(s.durationMs,150);assert.equal(s.transitionCount,2);});
test('blocked and yielding have explicit states',()=>{const l=createAmbientLifecycle();l.transition('walking',10);l.transition('blocked',20);assert.equal(l.summary().mode,'rest');l.transition('walking',30);l.transition('yielding',40);assert.equal(l.summary().state,'yielding');});
test('bounded history and invalid transitions',()=>{const l=createAmbientLifecycle({limit:2});assert.throws(()=>l.transition('blocked',1));l.transition('no-route',1);l.transition('no-route',2);l.transition('walking',3);assert.equal(l.snapshot().events.length,2);assert.throws(()=>l.advance(2));assert.equal(l.summary().transitionCount,2);});
