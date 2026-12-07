// Shared lifecycle for the two independent educational training tasks.
// Never observes live matches or controls game entities.
const kinds=['walking','abstractStrategy'];
const fresh=()=>({state:'idle',completed:0,total:0,modelVersion:null,iterations:0,score:null,storage:'미저장'});
export function createTrainingCoordinator({onChange=()=>{}}={}){
 let active=null,serial=0,rows=Object.fromEntries(kinds.map(k=>[k,fresh()]));
 const check=k=>{if(!kinds.includes(k))throw Error('알 수 없는 학습 종류');};
 const snapshot=()=>({active:active?.kind??null,tasks:Object.fromEntries(kinds.map(k=>[k,{...rows[k]}]))});
 const emit=()=>onChange(snapshot());
 function acquire(kind,total){
  check(kind);if(active)return null;if(!Number.isInteger(total)||total<1||total>(kind==='walking'?500:20000))throw Error('잘못된 학습 횟수');
  const token=++serial;active={kind,token};Object.assign(rows[kind],{state:'training',completed:0,total});emit();return token;
 }
 function progress(token,completed){if(active?.token!==token||!Number.isFinite(completed))return false;const row=rows[active.kind];row.completed=Math.max(row.completed,Math.min(row.total,Math.max(0,Math.floor(completed))));emit();return true;}
 function finish(token,state='completed'){if(active?.token!==token)return false;if(!['completed','stopped','error'].includes(state))throw Error('잘못된 상태');const row=rows[active.kind];row.state=state;if(state==='completed')row.completed=row.total;active=null;emit();return true;}
 function model(kind,{version,iterations,score}){check(kind);if(version!==1||!Number.isInteger(iterations)||iterations<1||iterations>(kind==='walking'?500:20000)||!Number.isFinite(score)||score<0||score>1000)throw Error('잘못된 모델 정보');Object.assign(rows[kind],{modelVersion:version,iterations,score});emit();}
 function storage(kind,message){check(kind);rows[kind].storage=String(message).slice(0,180);emit();}
 function cancel(kind){check(kind);if(active?.kind===kind)finish(active.token,'stopped');}
 function reset(){active=null;rows=Object.fromEntries(kinds.map(k=>[k,fresh()]));emit();}
 return {acquire,progress,finish,model,storage,cancel,reset,snapshot};
}
export function trainingSummary(s){
 const labels={idle:'대기',training:'학습 중',completed:'완료',stopped:'중지',error:'오류'};
 return ['walking','abstractStrategy'].map(k=>{const r=s.tasks[k];return (k==='walking'?'걷기 곡선':'가상 포인트 전략')+' · '+labels[r.state]+' · '+r.completed+'/'+r.total+' · 모델 '+(r.modelVersion===null?'없음':'v'+r.modelVersion+' / '+r.iterations+'회 / 오차 '+r.score.toFixed(5))+' · '+r.storage;}).join('\n');
}
