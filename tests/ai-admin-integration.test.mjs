import {handlePointsTraining} from '../ai/ai-points-strategy-worker.mjs';
import {trainPointsStrategy} from '../ai/ai-points-strategy.mjs';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAdminAI} from '../ai/ai-admin-ui.mjs';
import {handleTrainingMessage} from '../ai/ai-training-worker.mjs';
import {loadLocalModel} from '../ai/ai-model-store.mjs';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({publish,load}={}){
 let admin=false,section,listener,workers=[];
 const elements=new Map(),data=new Map();
 function node(){return {disabled:false,value:'',textContent:'',getContext:()=>null,click(){this.onclick?.();}};}
 const host={append(n){section=n;}};
 const doc={querySelector:()=>host,getElementById:()=>section,createElement(){const n=node();n.querySelector=s=>{if(!elements.has(s))elements.set(s,node());return elements.get(s);};return n;},addEventListener(_,fn){listener=fn;}};
 const storage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k)};
 class WorkerClass{constructor(){workers.push(this);}postMessage(data){this.request=data;}terminate(){this.terminated=true;}complete(){(this.request.episodes===undefined?handleTrainingMessage:handlePointsTraining)(this.request,data=>this.onmessage?.({data}));}}
 const timers=new Map();let timerId=0;const opts={doc,win:{gameBugReports:{isAdmin:()=>admin,...(publish?{publishAIModel:publish}:{}),...(load?{loadAIModel:load}:{})}},WorkerClass,storage:()=>storage,workerUrl:'test-worker',schedule:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},cancelSchedule:id=>timers.delete(id)};
 mountAdminAI(opts);
 return {q:s=>section.querySelector(s),section,storage,workers,timers,runNext(){const entry=[...timers].find(([,t])=>t.ms===1000);if(entry){timers.delete(entry[0]);entry[1].fn();}},grant(v){admin=v;listener();},remount:()=>mountAdminAI(opts)};
}
test('admin menu hidden and controls disabled before authorization',()=>{const f=fixture();assert.equal(f.section.hidden,true);assert.equal(f.q('[data-start]').disabled,true);f.q('[data-start]').click();assert.equal(f.workers.length,0);f.grant(true);assert.equal(f.section.hidden,false);assert.equal(f.q('[data-start]').disabled,false);f.remount();assert.equal(f.section.hidden,false);});
test('training, best selection, local save, logout and restore',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='10';f.q('[data-start]').click();assert.equal(f.q('[data-stop]').disabled,false);f.workers[0].complete();assert.equal(f.q('progress').value,100);assert.equal(f.q('[data-best]').disabled,false);f.q('[data-best]').click();f.q('[data-local-save]').click();const m=loadLocalModel(f.storage);assert.ok(m.history.length>0);f.grant(false);assert.equal(f.q('[data-resume]').disabled,true);f.grant(true);f.q('[data-local-load]').click();assert.equal(f.q('[data-resume]').disabled,false);f.q('[data-epochs]').value='5';f.q('[data-resume]').click();assert.deepEqual(f.workers[1].request.previous,m);f.workers[1].complete();assert.equal(f.q('progress').value,100);});
test('logout and stop ignore stale worker messages',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='5';f.q('[data-start]').click();const w=f.workers[0];f.grant(false);assert.equal(w.terminated,true);w.complete();assert.equal(f.q('progress').value,0);assert.equal(f.q('[data-local-save]').disabled,true);f.grant(true);f.q('[data-start]').click();const w2=f.workers[1];f.q('[data-stop]').click();w2.complete();assert.equal(w2.terminated,true);assert.equal(f.q('[data-local-save]').disabled,true);});
test('invalid epoch is rejected by both menu and worker',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='501';f.q('[data-start]').click();assert.equal(f.workers.length,0);const messages=[];handleTrainingMessage({type:'train',epochs:501},m=>messages.push(m));assert.equal(messages[0].type,'error');});

test('single automatic start resumes both independent studies in sequence',async()=>{const f=fixture();f.grant(true);f.q('[data-auto]').checked=true;const walk=trainWalkCurve({epochs:499});f.storage.setItem('ambient-walk-curve-v1',JSON.stringify(walk));const p=trainPointsStrategy({episodes:100});p.episodes=19900;p.history.at(-1).episode=19900;f.storage.setItem('abstract-points-strategy-v1',JSON.stringify(p));f.q('[data-start]').click();assert.equal(f.workers[0].request.epochs,1);f.workers[0].complete();assert.equal(f.workers[1].request.episodes,100);f.workers[1].complete();assert.equal(loadLocalModel(f.storage).history.at(-1).epoch,500);assert.equal(JSON.parse(f.storage.getItem('abstract-points-strategy-v1')).episodes,20000);assert.match(f.q('[role=status]').textContent,/두 학습 완료/);await settle();assert.ok([...f.timers.values()].some(t=>t.ms===1000));f.runNext();assert.equal(f.workers[2].request.epochs,500);assert.equal(f.workers[2].request.previous,null);assert.equal(f.workers[2].request.seed,7926);f.q('[data-stop]').click();assert.equal(f.workers[2].terminated,true);});
test('stop during first study prevents automatic second study',()=>{const f=fixture();f.grant(true);f.q('[data-auto]').checked=true;f.q('[data-start]').click();f.q('[data-stop]').click();f.workers[0].complete();assert.equal(f.workers.length,1);});

test('stop while save confirmation is pending cancels the next cycle',async()=>{const f=fixture();f.grant(true);f.q('[data-auto]').checked=true;const walk=trainWalkCurve({epochs:500});f.storage.setItem('ambient-walk-curve-v1',JSON.stringify(walk));const p=trainPointsStrategy({episodes:100});p.episodes=20000;p.history.at(-1).episode=20000;f.storage.setItem('abstract-points-strategy-v1',JSON.stringify(p));f.q('[data-start]').click();f.q('[data-stop]').click();await settle();f.runNext();assert.equal(f.workers.length,0);assert.equal(f.timers.size,0);});

function completedStudies(f){
 const walk=trainWalkCurve({epochs:500});
 f.storage.setItem('ambient-walk-curve-v1',JSON.stringify(walk));
 const p=trainPointsStrategy({episodes:100});p.episodes=20000;p.history.at(-1).episode=20000;
 f.storage.setItem('abstract-points-strategy-v1',JSON.stringify(p));
 f.grant(true);f.q('[data-auto]').checked=true;
}
test('automatic repeat waits for both confirmed cloud writes',async()=>{
 const requests=[];
 const f=fixture({publish:(kind)=>new Promise(resolve=>requests.push({kind,resolve}))});
 completedStudies(f);f.q('[data-start]').click();
 assert.equal(requests.length,2);assert.equal(f.q('[data-stop]').disabled,false);
 assert.ok(![...f.timers.values()].some(t=>t.ms===1000));
 requests.find(r=>r.kind==='walking').resolve();await settle();
 assert.ok(![...f.timers.values()].some(t=>t.ms===1000));
 requests.find(r=>r.kind==='abstractStrategy').resolve();await settle();
 assert.ok([...f.timers.values()].some(t=>t.ms===1000));
 f.runNext();assert.equal(f.workers.length,1);f.q('[data-stop]').click();
});
test('failed cloud save stops repeat without deleting local models',async()=>{
 const f=fixture({publish:async()=>{throw Error('offline');}});
 completedStudies(f);f.q('[data-start]').click();await settle();
 assert.match(f.q('[role=status]').textContent,/자동 저장 미완료/);
 assert.equal(f.workers.length,0);assert.equal(f.timers.size,0);
 assert.equal(f.q('[data-start]').disabled,false);
 assert.equal(loadLocalModel(f.storage).history.at(-1).epoch,500);
 assert.equal(JSON.parse(f.storage.getItem('abstract-points-strategy-v1')).episodes,20000);
});
test('logout while cloud saves are pending prevents another cycle',async()=>{
 const requests=[];const f=fixture({publish:()=>new Promise(resolve=>requests.push(resolve))});
 completedStudies(f);f.q('[data-start]').click();f.grant(false);
 for(const resolve of requests)resolve();await settle();
 assert.equal(f.timers.size,0);assert.equal(f.workers.length,0);assert.equal(f.section.hidden,true);
});

test('repeated independent cycles confirm saves and release workers and timers',async()=>{
 const f=fixture({publish:async()=>{}});completedStudies(f);f.q('[data-start]').click();await settle();
 assert.match(f.q('[data-repeat-metrics]').textContent,/확인 주기: 1/);
 for(let i=0;i<3;i++){
  f.runNext();const w=f.workers.at(-1);assert.equal(w.request.epochs,500);w.complete();assert.equal(w.terminated,true);
  const p=f.workers.at(-1);assert.equal(p.request.episodes,20000);p.complete();assert.equal(p.terminated,true);
  await settle();assert.equal(f.timers.size,1);assert.match(f.q('[data-repeat-metrics]').textContent,new RegExp('확인 주기: '+(i+2)));
  assert.equal(f.workers.filter(w=>!w.terminated).length,0);
 }
 f.q('[data-stop]').click();assert.equal(f.timers.size,0);assert.equal(f.q('[data-start]').disabled,false);
});
test('save confirmation timeout stops loop even if cloud writes never resolve',async()=>{
 const requests=[];const f=fixture({publish:()=>new Promise(resolve=>requests.push(resolve))});completedStudies(f);f.q('[data-start]').click();
 const entry=[...f.timers].find(([,t])=>t.ms===15000);assert.ok(entry);f.timers.delete(entry[0]);entry[1].fn();await settle();
 assert.match(f.q('[role=status]').textContent,/자동 저장 미완료/);assert.equal(f.timers.size,0);assert.equal(f.q('[data-start]').disabled,false);
 for(const resolve of requests)resolve();await settle();assert.equal(f.workers.length,0);
});

test('read-only cloud check verifies saved model and reports absent slots',async()=>{const m=trainWalkCurve({epochs:5});const calls=[];const f=fixture({load:async(kind,slot)=>{calls.push([kind,slot]);return kind==='walking'&&slot==='latest'?m:null;}});f.grant(true);f.storage.setItem('ambient-walk-curve-v1',JSON.stringify(m));f.q('[data-cloud-check]').click();await settle();assert.equal(calls.length,4);assert.match(f.q('[data-cloud-check-result]').textContent,/걷기 최신: 읽기 및 형식 검증 성공 · 5회 · 기기와 일치/);assert.match(f.q('[data-cloud-check-result]').textContent,/포인트 최고: 서버 모델 없음/);assert.equal(f.workers.length,0);});
test('cloud check ignores stale response after logout',async()=>{const requests=[];const f=fixture({load:()=>new Promise(resolve=>requests.push(resolve))});f.grant(true);f.q('[data-cloud-check]').click();f.grant(false);for(const resolve of requests)resolve(null);await settle();assert.equal(f.q('[data-cloud-check-result]').textContent,'');assert.equal(f.section.hidden,true);});
