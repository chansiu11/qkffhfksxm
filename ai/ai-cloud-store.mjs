import {validateWalkModel} from './ai-model-store.mjs';
import {validatePointsModel} from './ai-points-strategy.mjs';
export function modelRecord(kind,model){
 const m=kind==='walking'?validateWalkModel(model):kind==='abstractStrategy'?validatePointsModel(model):null;
 if(!m)throw Error('지원하지 않는 모델');
 const score=kind==='walking'?m.finalLoss:1-(m.after.wins+.5*m.after.ties)/m.after.episodes;
 const payload=JSON.stringify(m);
 if(payload.length>131072)throw Error('모델 크기 제한');
 return {version:1,score,iterations:kind==='walking'?m.history.at(-1).epoch:m.episodes,payload};
}
export function readRecord(kind,r){
 if(!r||r.version!==1||typeof r.payload!=='string'||r.payload.length>131072)throw Error('저장 모델 없음 또는 잘못된 형식');
 const parsed=JSON.parse(r.payload),canonical=modelRecord(kind,parsed);
 if(canonical.iterations!==r.iterations||Math.abs(canonical.score-r.score)>1e-8||!Number.isFinite(r.score))throw Error('모델 정보 불일치');
 return JSON.parse(canonical.payload);
}
export function createModelCloud({api,db,authorized}){
 const ref=(kind,slot)=>{if(!['walking','abstractStrategy'].includes(kind)||!['latest','best'].includes(slot))throw Error('잘못된 저장 경로');if(!authorized())throw Error('관리자 권한 필요');return api.ref(db,'aiModels/'+kind+'/'+slot);};
 return {
 async publish(kind,latest,best=latest){
  const l=modelRecord(kind,latest),b=modelRecord(kind,best);
  await api.set(ref(kind,'latest'),{...l,updatedAt:api.serverTimestamp()});
  await api.runTransaction(ref(kind,'best'),current=>!authorized()?undefined:(!current||!Number.isFinite(current.score)||b.score<current.score)?{...b,updatedAt:api.serverTimestamp()}:undefined,{applyLocally:false});
 },
 async load(kind,slot='latest'){const snap=await api.get(ref(kind,slot));if(!authorized())throw Error('관리자 권한 필요');return snap.exists()?readRecord(kind,snap.val()):null;}
 };
}
// Keep at most one in-flight and one pending checkpoint per UI.
export function createCheckpointQueue({publish,report=()=>{},enabled=()=>true}){
 let pending=null,busy=false,ok=true,waiters=[];
 function settle(result){for(const resolve of waiters.splice(0))resolve(result);}
 async function drain(){if(busy)return;busy=true;try{while(pending&&enabled()){const task=pending;pending=null;try{await publish(...task);ok=true;if(enabled())report('Firebase 자동 저장 완료');}catch(e){ok=false;if(enabled())report('Firebase 저장 실패 · 로컬 모델 유지 ('+(e.code||e.message)+')');}}}finally{busy=false;if(!enabled()){pending=null;ok=false;}settle(ok);}}
 return {put(...task){if(!enabled())return;pending=task;void drain();},flush({signal}={}){if(signal?.aborted)return Promise.resolve(false);if(!busy&&!pending)return Promise.resolve(ok);return new Promise(resolve=>{function complete(result){signal?.removeEventListener('abort',abort);resolve(result);}function abort(){const i=waiters.indexOf(complete);if(i>=0)waiters.splice(i,1);complete(false);}waiters.push(complete);signal?.addEventListener('abort',abort,{once:true});});},clear(){pending=null;settle(false);}};
}
