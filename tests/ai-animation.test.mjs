import test from 'node:test';
import assert from 'node:assert/strict';
import {createWalkAnimation} from '../ai/ai-animation.mjs';
test('walk cycle smoothly enters and leaves idle',()=>{const a=createWalkAnimation();assert.equal(a(.02,0).blend,0);const first=a(.02,1.5);assert.ok(first.blend>0&&first.blend<1);let p;for(let i=0;i<120;i++){p=a(.02,1.5);assert.ok(Math.abs(p.leftLeg+p.rightLeg)<1e-9);assert.ok(Math.abs(p.leftLeg)<=.55);}assert.ok(p.blend>.99);for(let i=0;i<120;i++)p=a(.02,0);assert.ok(p.blend<.001);});
test('invalid frame inputs do not corrupt pose',()=>{const p=createWalkAnimation()(NaN,Infinity);assert.ok(Object.values(p).every(Number.isFinite));});
