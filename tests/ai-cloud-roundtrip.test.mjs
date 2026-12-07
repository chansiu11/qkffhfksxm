import test from 'node:test';
import assert from 'node:assert/strict';
import {createModelCloud} from '../ai/ai-cloud-store.mjs';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import {repeatPointsStudy} from '../ai/ai-points-repeat.mjs';
import {validatePointsModel} from '../ai/ai-points-strategy.mjs';
function mockCloud(){
 const records=new Map();let authorized=true;
 const api={ref:(_,p)=>p,serverTimestamp:()=>123,set:async(p,v)=>records.set(p,v),get:async p=>({exists:()=>records.has(p),val:()=>records.get(p)}),runTransaction:async(p,update)=>{const v=update(records.get(p));if(v!==undefined)records.set(p,v);}};
 return {records,revoke(){authorized=false;},client:createModelCloud({api,db:{},authorized:()=>authorized})};
}
test('walking and repeated educational models round-trip independently',async()=>{
 const f=mockCloud();let best;
 const walk=trainWalkCurve({epochs:10,onSummary:s=>best=s.bestModel});
 const points=repeatPointsStudy({episodes:100,runs:2}).model;
 await f.client.publish('walking',walk,best);await f.client.publish('abstractStrategy',points);
 assert.deepEqual(await f.client.load('walking','latest'),walk);
 assert.deepEqual(await f.client.load('walking','best'),best);
 assert.deepEqual(await f.client.load('abstractStrategy','latest'),validatePointsModel(points));
 assert.equal(f.records.size,4);
 f.revoke();await assert.rejects(f.client.load('walking'));await assert.rejects(f.client.publish('abstractStrategy',points));
});
test('invalid stored metadata is rejected',async()=>{
 const f=mockCloud();const walk=trainWalkCurve({epochs:5});await f.client.publish('walking',walk);
 f.records.get('aiModels/walking/latest').iterations=500;
 await assert.rejects(f.client.load('walking','latest'));
});
