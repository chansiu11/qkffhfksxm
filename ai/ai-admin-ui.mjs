// Experimental settings panel. This grants no privileges; only the existing
// authenticated administrator state controls visibility and local training.
const host=document.querySelector('#crosshair-settings > div');
if(host){
 const section=document.createElement('details');section.hidden=true;section.className='mt-5 border-t border-white/20 pt-3 text-white';section.id='admin-ai-settings';
 section.innerHTML='<summary class="cursor-pointer font-bold">AI</summary><p class="mt-2 text-sm text-slate-300">실험용 딥러닝 · 가상 걷기 속도 곡선 학습. 실제 경기 데이터는 수집하지 않습니다.</p><label class="block mt-2">학습 반복 횟수 <input type="number" min="1" max="500" value="120" class="bg-[#0b131d] border border-white/25 p-2 w-24"></label><div class="flex gap-2 flex-wrap mt-3"><button type="button" data-start class="border border-white/30 p-2">학습 시작</button><button type="button" data-stop class="border border-white/30 p-2" disabled>중지</button><button type="button" data-save class="border border-white/30 p-2" disabled>모델 내보내기</button></div><progress max="100" value="0" class="w-full mt-3"></progress><p role="status" class="mt-2 text-sm">대기 중</p>';
 host.append(section);
 const start=section.querySelector('[data-start]'),stop=section.querySelector('[data-stop]'),save=section.querySelector('[data-save]'),status=section.querySelector('[role=status]'),progress=section.querySelector('progress'),epochs=section.querySelector('input');
 let worker=null,model=null;
 const admin=()=>window.gameBugReports?.isAdmin()===true;
 function finish(){worker?.terminate();worker=null;start.disabled=false;stop.disabled=true;}
 function sync(){section.hidden=!admin();if(!admin()){finish();model=null;save.disabled=true;section.open=false;progress.value=0;status.textContent='대기 중';}}
 start.onclick=()=>{if(!admin()||worker)return;const n=Number(epochs.value);if(!Number.isInteger(n)||n<1||n>500){status.textContent='1~500 사이의 정수를 입력하세요.';return;}
  model=null;save.disabled=true;progress.value=0;
  try{worker=new Worker(new URL('./ai-training-worker.mjs',import.meta.url),{type:'module'});}catch(e){status.textContent='Worker 실행 실패';return;}
  start.disabled=true;stop.disabled=false;status.textContent='학습 중';
  worker.onmessage=({data})=>{if(!admin()){sync();return;}if(data.type==='progress'){progress.value=data.epoch/data.epochs*100;status.textContent='학습 '+data.epoch+'/'+data.epochs+' · 오차 '+data.loss.toFixed(6);}else if(data.type==='done'){model=data.model;save.disabled=false;progress.value=100;status.textContent='학습 완료 · 검증 오차 '+model.initialLoss.toFixed(6)+' → '+model.finalLoss.toFixed(6);finish();}else if(data.type==='error'){status.textContent='학습 실패: '+data.message;finish();}};
  worker.onerror=()=>{status.textContent='학습 Worker 오류';finish();};
  worker.postMessage({type:'train',epochs:n});
 };
 stop.onclick=()=>{if(!admin())return;finish();status.textContent='학습 중지';};
 save.onclick=()=>{if(!admin()||!model)return;const url=URL.createObjectURL(new Blob([JSON.stringify(model)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='walk-curve-model.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 document.addEventListener('game-admin-state-change',sync);sync();
}
