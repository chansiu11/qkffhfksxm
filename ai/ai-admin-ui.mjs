import {drawWalkComparison} from './ai-walk-comparison.mjs';
import {validateWalkModel,parseWalkModel,saveLocalModel,loadLocalModel,deleteLocalModel} from './ai-model-store.mjs';
import {drawLoss} from './ai-loss-chart.mjs';
// UI access reuses existing admin state; local storage is not a security boundary.
export function mountAdminAI({doc=document,win=window,WorkerClass=Worker,storage=()=>localStorage,workerUrl=new URL('./ai-training-worker.mjs',import.meta.url)}={}){
 const host=doc.querySelector('#crosshair-settings > div');
if(host&&!doc.getElementById('admin-ai-settings')){
 const section=doc.createElement('details');section.hidden=true;section.className='mt-5 border-t border-white/20 pt-3 text-white';section.id='admin-ai-settings';
 section.innerHTML='<summary class="cursor-pointer font-bold">AI</summary><p class="mt-2 text-sm text-slate-300">실험용 딥러닝 · 가상 걷기 속도 곡선 학습. 실제 경기 데이터는 수집하지 않습니다.</p><label class="block mt-2">학습 반복 횟수 <input data-epochs type="number" min="1" max="500" value="120" class="bg-[#0b131d] border border-white/25 p-2 w-24"></label><div class="flex gap-2 flex-wrap mt-3"><button type="button" data-start class="border border-white/30 p-2">학습 시작</button><button type="button" data-resume class="border border-white/30 p-2">이어서 학습</button><button type="button" data-best class="border border-white/30 p-2">최저 오차 모델 선택</button><button type="button" data-stop class="border border-white/30 p-2">중지</button><button type="button" data-local-save class="border border-white/30 p-2">기기에 저장</button><button type="button" data-local-load class="border border-white/30 p-2">저장 모델 불러오기</button><button type="button" data-delete class="border border-white/30 p-2">저장 모델 삭제</button><button type="button" data-export class="border border-white/30 p-2">JSON 내보내기</button><button type="button" data-import class="border border-white/30 p-2">JSON 불러오기</button><input data-file type="file" accept=".json,application/json" hidden></div><progress max="100" value="0" class="w-full mt-3"></progress><canvas width="480" height="160" style="width:100%;height:auto" aria-label="학습 오차 그래프"></canvas><p class="mt-2 text-sm">목표와 예측 걷기 곡선 비교 (회색: 목표 / 민트: 예측)</p><canvas data-comparison width="480" height="160" style="width:100%;height:auto" aria-label="걷기 곡선 비교"></canvas><p data-quality class="mt-2 text-sm text-slate-300"></p><p role="status" class="mt-2 text-sm">대기 중</p><p><a href="./ai/animation-study.html" target="_blank" rel="noopener" class="text-[#38e2c7]">걷기 애니메이션 비교 실험실</a></p><p><a href="./ai/strategy-study.html" target="_blank" rel="noopener" class="text-[#38e2c7]">가상 경기 전략 학습 실험실</a></p><small>저장 모델은 이 브라우저에만 남습니다. 오프라인 NPC의 걷기 애니메이션 재생 속도에만 적용되며, 실제 이동이나 경기 판단은 바뀌지 않습니다.</small>';
 host.append(section);
 const q=s=>section.querySelector(s),start=q('[data-start]'),stop=q('[data-stop]'),save=q('[data-local-save]'),load=q('[data-local-load]'),remove=q('[data-delete]'),exp=q('[data-export]'),imp=q('[data-import]'),file=q('[data-file]'),status=q('[role=status]'),progress=q('progress'),epochs=q('[data-epochs]'),canvas=q('canvas'),comparison=q('[data-comparison]'),resume=q('[data-resume]'),bestButton=q('[data-best]'),quality=q('[data-quality]');
 let worker=null,model=null,bestModel=null,history=[],generation=0;
 const admin=()=>win.gameBugReports?.isAdmin()===true;
 function buttons(){const locked=!admin();start.disabled=locked||!!worker;bestButton.disabled=locked||!!worker||!bestModel;resume.disabled=locked||!!worker||!model||(model.history.at(-1).epoch>=500);stop.disabled=locked||!worker;save.disabled=exp.disabled=locked||!!worker||!model;load.disabled=remove.disabled=imp.disabled=locked||!!worker;}
 function finish(){worker?.terminate();worker=null;buttons();}
 function show(m,message){model=validateWalkModel(m);history=[{epoch:0,loss:model.initialLoss},...model.history];drawLoss(canvas,history);drawWalkComparison(comparison,model);progress.value=100;status.textContent=message+' · 검증 오차 '+model.initialLoss.toFixed(6)+' → '+model.finalLoss.toFixed(6);buttons();}
 function sync(){section.hidden=!admin();if(!admin()){generation++;finish();model=null;bestModel=null;quality.textContent='';history=[];file.value='';section.open=false;progress.value=0;status.textContent='대기 중';drawLoss(canvas,history);drawWalkComparison(comparison,null);}buttons();}
 function begin(continuing){if(!admin()||worker||(continuing&&!model))return;const n=Number(epochs.value);if(!Number.isInteger(n)||n<1||n>500){status.textContent='1~500 사이의 정수를 입력하세요.';return;}
  const previous=continuing?model:null;
  const offset=previous?.history.at(-1).epoch??0;if(offset+n>500){status.textContent='누적 학습은 500회까지 가능합니다.';return;}
  generation++;bestModel=null;quality.textContent='';history=previous?[{epoch:0,loss:previous.initialLoss},...previous.history]:[];drawLoss(canvas,history);progress.value=0;
  try{worker=new WorkerClass(workerUrl,{type:'module'});}catch(e){status.textContent='Worker 실행 실패';buttons();return;}
  const active=worker;buttons();status.textContent='학습 중';
  worker.onmessage=({data})=>{if(active!==worker)return;if(!admin()){sync();return;}if(data.type==='progress'){history.push({epoch:data.totalEpoch??data.epoch,loss:data.loss});drawLoss(canvas,history);progress.value=data.epoch/data.epochs*100;status.textContent='학습 '+data.epoch+'/'+data.epochs+' · 누적 '+(data.totalEpoch??data.epoch)+' · 검증 오차 '+data.loss.toFixed(6);quality.textContent='학습 오차 '+data.trainLoss.toFixed(6)+' · 최저 검증 오차 '+data.bestLoss.toFixed(6);}else if(data.type==='done'){try{bestModel=validateWalkModel(data.summary.bestModel);show(data.model,'학습 완료');const q=data.summary;quality.textContent='최저 검증 오차 '+q.bestLoss.toFixed(6)+' ('+q.bestEpoch+'회) · 해당 모델 학습 오차 '+q.trainLoss.toFixed(6)+' · 별도 평가 오차 '+q.testLoss.toFixed(6)+' · 마지막 모델 평가 오차 '+q.finalTestLoss.toFixed(6);}catch(e){status.textContent=e.message;}finish();}else if(data.type==='error'){status.textContent='학습 실패: '+data.message;finish();}};
  worker.onerror=()=>{if(active!==worker)return;status.textContent='학습 Worker 오류';finish();};
  try{worker.postMessage({type:'train',epochs:n,previous});}catch(e){finish();status.textContent='학습 요청 실패: '+e.message;}
 }
 start.onclick=()=>begin(false);resume.onclick=()=>begin(true);
 bestButton.onclick=()=>{if(!admin()||worker||!bestModel)return;show(bestModel,'최저 검증 오차 모델 선택 · 이 시점부터 이어서 학습 가능');};
 stop.onclick=()=>{if(!admin())return;finish();if(model)show(model,'학습 중지 · 이전 완료 모델 유지');else status.textContent='학습 중지';};
 save.onclick=()=>{if(!admin()||!model||worker)return;try{saveLocalModel(storage(),model);status.textContent='이 브라우저에 저장 완료';}catch(e){status.textContent='저장 실패: '+e.message;}};
 load.onclick=()=>{if(!admin()||worker)return;generation++;try{const m=loadLocalModel(storage());if(m){bestModel=null;quality.textContent='';show(m,'저장 모델 불러오기 완료');}else status.textContent='저장된 모델 없음';}catch(e){status.textContent='불러오기 실패: '+e.message;}};
 remove.onclick=()=>{if(!admin()||worker)return;generation++;try{deleteLocalModel(storage());status.textContent='기기 저장 모델 삭제 완료';}catch(e){status.textContent='삭제 실패: '+e.message;}};
 exp.onclick=()=>{if(!admin()||!model||worker)return;const url=URL.createObjectURL(new Blob([JSON.stringify(model)],{type:'application/json'}));const a=doc.createElement('a');a.href=url;a.download='walk-curve-model.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 imp.onclick=()=>{if(admin()&&!worker)file.click();};
 file.onchange=async()=>{const f=file.files?.[0];file.value='';if(!admin()||worker||!f)return;const token=++generation;try{if(f.size>65536)throw Error('64KB 파일 제한');const m=parseWalkModel(await f.text());if(admin()&&!worker&&token===generation){bestModel=null;quality.textContent='';show(m,'JSON 모델 불러오기 완료');}}catch(e){if(admin()&&token===generation)status.textContent='불러오기 실패: '+e.message;}};
 doc.addEventListener('game-admin-state-change',sync);sync();
}
}
if(typeof document!=='undefined')mountAdminAI();
