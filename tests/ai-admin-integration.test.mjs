import {handlePointsTraining} from '../ai/ai-points-strategy-worker.mjs';
import {trainPointsStrategy} from '../ai/ai-points-strategy.mjs';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAdminAI} from '../ai/ai-admin-ui.mjs';
import {handleTrainingMessage} from '../ai/ai-training-worker.mjs';
import {loadLocalModel} from '../ai/ai-model-store.mjs';
function fixture(){
 let admin=false,section,listener,workers=[];
 const elements=new Map(),data=new Map();
 function node(){return {disabled:false,value:'',textContent:'',getContext:()=>null,click(){this.onclick?.();}};}
 const host={append(n){section=n;}};
 const doc={querySelector:()=>host,getElementById:()=>section,createElement(){const n=node();n.querySelector=s=>{if(!elements.has(s))elements.set(s,node());return elements.get(s);};return n;},addEventListener(_,fn){listener=fn;}};
 const storage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k)};
 class WorkerClass{constructor(){workers.push(this);}postMessage(data){this.request=data;}terminate(){this.terminated=true;}complete(){(this.request.episodes===undefined?handleTrainingMessage:handlePointsTraining)(this.request,data=>this.onmessage?.({data}));}}
 const opts={doc,win:{gameBugReports:{isAdmin:()=>admin}},WorkerClass,storage:()=>storage,workerUrl:'test-worker'};
 mountAdminAI(opts);
 return {q:s=>section.querySelector(s),section,storage,workers,grant(v){admin=v;listener();},remount:()=>mountAdminAI(opts)};
}
test('admin menu hidden and controls disabled before authorization',()=>{const f=fixture();assert.equal(f.section.hidden,true);assert.equal(f.q('[data-start]').disabled,true);f.q('[data-start]').click();assert.equal(f.workers.length,0);f.grant(true);assert.equal(f.section.hidden,false);assert.equal(f.q('[data-start]').disabled,false);f.remount();assert.equal(f.section.hidden,false);});
test('training, best selection, local save, logout and restore',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='10';f.q('[data-start]').click();assert.equal(f.q('[data-stop]').disabled,false);f.workers[0].complete();assert.equal(f.q('progress').value,100);assert.equal(f.q('[data-best]').disabled,false);f.q('[data-best]').click();f.q('[data-local-save]').click();const m=loadLocalModel(f.storage);assert.ok(m.history.length>0);f.grant(false);assert.equal(f.q('[data-resume]').disabled,true);f.grant(true);f.q('[data-local-load]').click();assert.equal(f.q('[data-resume]').disabled,false);f.q('[data-epochs]').value='5';f.q('[data-resume]').click();assert.deepEqual(f.workers[1].request.previous,m);f.workers[1].complete();assert.equal(f.q('progress').value,100);});
test('logout and stop ignore stale worker messages',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='5';f.q('[data-start]').click();const w=f.workers[0];f.grant(false);assert.equal(w.terminated,true);w.complete();assert.equal(f.q('progress').value,0);assert.equal(f.q('[data-local-save]').disabled,true);f.grant(true);f.q('[data-start]').click();const w2=f.workers[1];f.q('[data-stop]').click();w2.complete();assert.equal(w2.terminated,true);assert.equal(f.q('[data-local-save]').disabled,true);});
test('invalid epoch is rejected by both menu and worker',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='501';f.q('[data-start]').click();assert.equal(f.workers.length,0);const messages=[];handleTrainingMessage({type:'train',epochs:501},m=>messages.push(m));assert.equal(messages[0].type,'error');});

test('single automatic start resumes both independent studies in sequence',()=>{const f=fixture();f.grant(true);f.q('[data-auto]').checked=true;const walk=trainWalkCurve({epochs:499});f.storage.setItem('ambient-walk-curve-v1',JSON.stringify(walk));const p=trainPointsStrategy({episodes:100});p.episodes=19900;p.history.at(-1).episode=19900;f.storage.setItem('abstract-points-strategy-v1',JSON.stringify(p));f.q('[data-start]').click();assert.equal(f.workers[0].request.epochs,1);f.workers[0].complete();assert.equal(f.workers[1].request.episodes,100);f.workers[1].complete();assert.equal(loadLocalModel(f.storage).history.at(-1).epoch,500);assert.equal(JSON.parse(f.storage.getItem('abstract-points-strategy-v1')).episodes,20000);assert.match(f.q('[role=status]').textContent,/두 학습 완료/);});
test('stop during first study prevents automatic second study',()=>{const f=fixture();f.grant(true);f.q('[data-auto]').checked=true;f.q('[data-start]').click();f.q('[data-stop]').click();f.workers[0].complete();assert.equal(f.workers.length,1);});
