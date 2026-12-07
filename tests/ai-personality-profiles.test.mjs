import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersonality,resolveGardenProfile} from '../ai/ai-character.mjs';
test('mixed profile is deterministic and unknown profiles fall back',()=>{assert.deepEqual(Array.from({length:6},(_,i)=>resolveGardenProfile('mixed',i)),['calm','curious','steady','calm','curious','steady']);assert.equal(resolveGardenProfile('toString',0),'natural');assert.deepEqual(createPersonality(42),createPersonality(42,'natural'));});
test('preset traits stay in existing ranges',()=>{for(let seed=0;seed<100;seed++)for(const p of ['natural','calm','curious','steady']){const t=createPersonality(seed,p);assert.ok(t.pace>=.75&&t.pace<=1.15);assert.ok(t.curiosity>=0&&t.curiosity<=1);assert.ok(t.patience>=0&&t.patience<=1);assert.ok(t.turnRate>=2.5&&t.turnRate<=4);assert.ok(Object.isFrozen(t));}});
test('calm and curious differ in rest tendency',()=>{const a=createPersonality(7,'calm'),b=createPersonality(7,'curious');assert.ok(a.patience>b.patience);assert.ok(a.curiosity<b.curiosity);assert.ok(a.pace<b.pace);});
