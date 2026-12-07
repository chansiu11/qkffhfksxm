import test from 'node:test';
import assert from 'node:assert/strict';
import {createCheckpointQueue} from '../ai/ai-cloud-store.mjs';
test('flush waits for pending final save and returns success',async()=>{const resolvers=[];const q=createCheckpointQueue({publish:()=>new Promise(r=>resolvers.push(r))});q.put('first');q.put('final');let done=false;const p=q.flush().then(ok=>{done=true;return ok;});assert.equal(done,false);resolvers.shift()();await Promise.resolve();assert.equal(done,false);resolvers.shift()();assert.equal(await p,true);});
test('flush reports failed final save',async()=>{const q=createCheckpointQueue({publish:async()=>{throw Error('offline');}});q.put('final');assert.equal(await q.flush(),false);});

test('aborted flush releases its waiter while allowing the save to finish',async()=>{let complete;const q=createCheckpointQueue({publish:()=>new Promise(r=>{complete=r;})});q.put('valid');const controller=new AbortController();const aborted=q.flush({signal:controller.signal});controller.abort();assert.equal(await aborted,false);const later=q.flush();complete();assert.equal(await later,true);});
