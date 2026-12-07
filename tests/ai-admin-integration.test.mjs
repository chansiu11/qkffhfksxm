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
 class WorkerClass{constructor(){workers.push(this);}postMessage(data){this.request=data;}terminate(){this.terminated=true;}complete(){handleTrainingMessage(this.request,data=>this.onmessage?.({data}));}}
 const opts={doc,win:{gameBugReports:{isAdmin:()=>admin}},WorkerClass,storage:()=>storage,workerUrl:'test-worker'};
 mountAdminAI(opts);
 return {q:s=>section.querySelector(s),section,storage,workers,grant(v){admin=v;listener();},remount:()=>mountAdminAI(opts)};
}
test('admin menu hidden and controls disabled before authorization',()=>{const f=fixture();assert.equal(f.section.hidden,true);assert.equal(f.q('[data-start]').disabled,true);f.q('[data-start]').click();assert.equal(f.workers.length,0);f.grant(true);assert.equal(f.section.hidden,false);assert.equal(f.q('[data-start]').disabled,false);f.remount();assert.equal(f.section.hidden,false);});
test('training, best selection, local save, logout and restore',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='10';f.q('[data-start]').click();assert.equal(f.q('[data-stop]').disabled,false);f.workers[0].complete();assert.equal(f.q('progress').value,100);assert.equal(f.q('[data-best]').disabled,false);f.q('[data-best]').click();f.q('[data-local-save]').click();const m=loadLocalModel(f.storage);assert.ok(m.history.length>0);f.grant(false);assert.equal(f.q('[data-resume]').disabled,true);f.grant(true);f.q('[data-local-load]').click();assert.equal(f.q('[data-resume]').disabled,false);f.q('[data-epochs]').value='5';f.q('[data-resume]').click();assert.deepEqual(f.workers[1].request.previous,m);f.workers[1].complete();assert.equal(f.q('progress').value,100);});
test('logout and stop ignore stale worker messages',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='5';f.q('[data-start]').click();const w=f.workers[0];f.grant(false);assert.equal(w.terminated,true);w.complete();assert.equal(f.q('progress').value,0);assert.equal(f.q('[data-local-save]').disabled,true);f.grant(true);f.q('[data-start]').click();const w2=f.workers[1];f.q('[data-stop]').click();w2.complete();assert.equal(w2.terminated,true);assert.equal(f.q('[data-local-save]').disabled,true);});
test('invalid epoch is rejected by both menu and worker',()=>{const f=fixture();f.grant(true);f.q('[data-epochs]').value='501';f.q('[data-start]').click();assert.equal(f.workers.length,0);const messages=[];handleTrainingMessage({type:'train',epochs:501},m=>messages.push(m));assert.equal(messages[0].type,'error');});
