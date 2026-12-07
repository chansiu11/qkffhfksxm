import {compareStoredCurves,formatCurveQuality} from './ai-curve-quality.mjs';
import {validatePointsModel} from './ai-points-strategy.mjs';
import {createTrainingCoordinator,trainingSummary} from './ai-training-coordinator.mjs';
import {modelRecord,createCheckpointQueue} from './ai-cloud-store.mjs';
import {drawWalkComparison} from './ai-walk-comparison.mjs';
import {validateWalkModel,parseWalkModel,saveLocalModel,loadLocalModel,deleteLocalModel,visualPaceEnabled,setVisualPaceEnabled} from './ai-model-store.mjs';
import {drawLoss} from './ai-loss-chart.mjs';
// UI access reuses existing admin state; local storage is not a security boundary.
export function mountAdminAI({doc=document,win=window,WorkerClass=Worker,storage=()=>localStorage,workerUrl=new URL('./ai-training-worker.mjs',import.meta.url),pointsWorkerUrl=new URL('./ai-points-strategy-worker.mjs',import.meta.url),schedule=(fn,ms)=>setTimeout(fn,ms),cancelSchedule=id=>clearTimeout(id)}={}){
 const host=doc.querySelector('#crosshair-settings > div');
if(host&&!doc.getElementById('admin-ai-settings')){
 const section=doc.createElement('details');section.hidden=true;section.className='mt-5 border-t border-white/20 pt-3 text-white';section.id='admin-ai-settings';
 section.innerHTML='<summary class="cursor-pointer font-bold">AI</summary><pre data-training-overview class="mt-2 text-sm whitespace-pre-wrap" aria-live="polite"></pre><p data-repeat-metrics class="mt-2 text-sm" aria-live="polite">완료 및 저장 확인 주기: 0</p><p class="text-xs">학습 시작 한 번으로 걷기 곡선과 가상 포인트 학습을 순서대로 실행합니다.</p><p class="mt-2 text-sm text-slate-300">실험용 딥러닝 · 가상 걷기 속도 곡선 학습. 실제 경기 데이터는 수집하지 않습니다.</p><label class="block mt-2">학습 반복 횟수 <input data-epochs type="number" min="1" max="500" value="120" class="bg-[#0b131d] border border-white/25 p-2 w-24"></label><label class="block mt-2"><input type="checkbox" data-auto checked> 중지할 때까지 자동 반복 (주기별 걷기 500회 / 가상 포인트 20,000회)</label><p class="text-xs">첫 주기는 저장 모델에서 이어서 학습하고, 저장 완료 후 다른 초기값으로 새 독립 학습 주기를 시작합니다. 중지 버튼으로 전체 학습을 중단할 수 있습니다. 체크 해제 시 걷기 학습만 입력 횟수대로 실행합니다.</p><div class="flex gap-2 flex-wrap mt-3"><button type="button" data-start class="border border-white/30 p-2">학습 시작</button><button type="button" data-resume class="border border-white/30 p-2">이어서 학습</button><button type="button" data-best class="border border-white/30 p-2">최저 오차 모델 선택</button><button type="button" data-stop class="border border-white/30 p-2">중지</button><button type="button" data-local-save class="border border-white/30 p-2">기기에 저장</button><button type="button" data-local-load class="border border-white/30 p-2">저장 모델 불러오기</button><button type="button" data-delete class="border border-white/30 p-2">저장 모델 삭제</button><button type="button" data-export class="border border-white/30 p-2">JSON 내보내기</button><button type="button" data-import class="border border-white/30 p-2">JSON 불러오기</button><input data-file type="file" accept=".json,application/json" hidden></div><progress max="100" value="0" class="w-full mt-3"></progress><canvas width="480" height="160" style="width:100%;height:auto" aria-label="학습 오차 그래프"></canvas><p class="mt-2 text-sm">목표와 예측 걷기 곡선 비교 (회색: 목표 / 민트: 예측)</p><canvas data-comparison width="480" height="160" style="width:100%;height:auto" aria-label="걷기 곡선 비교"></canvas><p data-quality class="mt-2 text-sm text-slate-300"></p><p role="status" class="mt-2 text-sm">대기 중</p><p><a href="./ai/animation-study.html" target="_blank" rel="noopener" class="text-[#38e2c7]">걷기 애니메이션 비교 실험실</a></p><p><a href="./ai/strategy-study.html" target="_blank" rel="noopener" class="text-[#38e2c7]">가상 경기 전략 학습 실험실</a></p><div class="flex gap-2 flex-wrap mt-3"><button type="button" data-cloud-latest class="border border-white/30 p-2">Firebase 최신 모델</button><button type="button" data-cloud-best class="border border-white/30 p-2">Firebase 최고 모델</button><button type="button" data-strategy-open class="border border-white/30 p-2">전략 학습 및 자동 저장 열기</button></div><p data-cloud-status class="mt-2 text-sm" aria-live="polite"></p><button type="button" data-cloud-check class="mt-2 border border-white/30 p-2">Firebase 저장 상태 검증</button><pre data-cloud-check-result class="mt-2 text-xs whitespace-pre-wrap" aria-live="polite"></pre><button type="button" data-curve-check class="mt-2 border border-white/30 p-2">걷기 모델 성능 비교</button><pre data-curve-result class="mt-2 text-xs whitespace-pre-wrap" aria-live="polite"></pre><small>가상 곡선 201개 지점의 오차를 선형 기준과 비교합니다. 실제 대전 능력 평가는 아닙니다.</small><div class="mt-3"><button type="button" data-visual-toggle class="border border-white/30 p-2">걷기 애니메이션 보정 전환</button><p data-visual-status class="text-sm" aria-live="polite"></p><small>이 기기의 오프라인 걷기 재생 속도만 보정합니다. 보정 해제 시 기존 애니메이션으로 복귀하며 모델은 삭제되지 않습니다.</small></div><iframe data-strategy-frame title="가상 포인트 전략 학습" hidden style="width:100%;height:620px;border:1px solid #527484"></iframe><small>Firebase 자동 저장은 관리자 연결 및 데이터베이스 규칙 설정이 필요합니다. 기기에도 저장할 수 있습니다. 오프라인 NPC의 걷기 애니메이션 재생 속도에만 적용되며, 실제 이동이나 경기 판단은 바뀌지 않습니다.</small>';
 host.append(section);
 const q=s=>section.querySelector(s),start=q('[data-start]'),stop=q('[data-stop]'),save=q('[data-local-save]'),load=q('[data-local-load]'),remove=q('[data-delete]'),exp=q('[data-export]'),imp=q('[data-import]'),file=q('[data-file]'),status=q('[role=status]'),progress=q('progress'),epochs=q('[data-epochs]'),canvas=q('canvas'),comparison=q('[data-comparison]'),resume=q('[data-resume]'),bestButton=q('[data-best]'),quality=q('[data-quality]');
 let worker=null,model=null,bestModel=null,history=[],generation=0,lease=null,combined=false,freshCycle=false,cycle=0,repeatTimer=null,saveTimer=null,loopToken=0,localSaveOK=true,saveController=null,confirmedCycles=0;
 const pointsKey='abstract-points-strategy-v1';
 const bestWalkKey='ambient-walk-curve-best-v1',bestPointsKey='abstract-points-strategy-best-v1';
 function preserveBest(key,candidate,validate,score){const s=storage();let prior;try{const raw=s.getItem(key);if(raw)prior=validate(JSON.parse(raw));}catch{}const best=prior&&score(prior)<=score(candidate)?prior:candidate;s.setItem(key,JSON.stringify(best));return best;}
 const pointLoss=m=>1-(m.after.wins+.5*m.after.ties)/m.after.episodes;
 const auto=q('[data-auto]');
 const overview=q('[data-training-overview]'),repeatMetrics=q('[data-repeat-metrics]');
 function updateRepeatMetrics(){repeatMetrics.textContent='완료 및 저장 확인 주기: '+confirmedCycles+' · '+(combined?'현재 주기: '+(cycle+1):'자동 반복 대기/중지');}
 const coordinator=createTrainingCoordinator({onChange:s=>{overview.textContent=trainingSummary(s);}});
 win.educationalTrainingCoordinator=coordinator;overview.textContent=trainingSummary(coordinator.snapshot());
 function noteWalk(m){coordinator.model('walking',{version:m.version,iterations:m.history.at(-1).epoch,score:m.finalLoss});}
 const admin=()=>win.gameBugReports?.isAdmin()===true;
 const visualToggle=q('[data-visual-toggle]'),visualStatus=q('[data-visual-status]');
 function updateVisual(){if(!admin()){visualStatus.textContent='';return;}try{const enabled=visualPaceEnabled(storage()),saved=loadLocalModel(storage());visualToggle.textContent=enabled?'걷기 보정 끄기':'걷기 보정 켜기';visualStatus.textContent=(enabled?'보정 켜짐':'보정 꺼짐')+' · '+(saved?'기기 저장 모델 v'+saved.version+' / '+saved.history.at(-1).epoch+'회':'저장 모델 없음');}catch(e){visualStatus.textContent='기기 모델 확인 실패';}}
 visualToggle.onclick=()=>{if(!admin())return;try{const s=storage();setVisualPaceEnabled(s,!visualPaceEnabled(s));updateVisual();}catch(e){visualStatus.textContent='설정 저장 실패: '+e.message;}};
 const cloudStatus=q('[data-cloud-status]'),cloudLatest=q('[data-cloud-latest]'),cloudBest=q('[data-cloud-best]'),strategyOpen=q('[data-strategy-open]'),strategyFrame=q('[data-strategy-frame]');
 const curveCheck=q('[data-curve-check]'),curveResult=q('[data-curve-result]');
 curveCheck.onclick=()=>{if(!admin()||worker||combined)return;try{curveResult.textContent=formatCurveQuality(compareStoredCurves(storage()));}catch{curveResult.textContent='기기 저장소 확인 실패';}};
 const cloudCheck=q('[data-cloud-check]'),cloudCheckResult=q('[data-cloud-check-result]');let checking=false,checkToken=0;
 const cloudReady=()=>admin()&&typeof win.gameBugReports?.publishAIModel==='function';
 const queue=createCheckpointQueue({enabled:cloudReady,publish:(...args)=>win.gameBugReports.publishAIModel(...args),report:m=>{cloudStatus.textContent=m;coordinator.storage('walking',m);}});
 const pointsQueue=createCheckpointQueue({enabled:cloudReady,publish:(...args)=>win.gameBugReports.publishAIModel(...args),report:m=>{coordinator.storage('abstractStrategy',m);}});
 function notePoints(m){coordinator.model('abstractStrategy',{version:m.version,iterations:m.episodes,score:1-(m.after.wins+.5*m.after.ties)/m.after.episodes});}
 function savePoints(latest,best=latest){
  const m=validatePointsModel(latest);let b=validatePointsModel(best);
  notePoints(m);
  try{b=preserveBest(bestPointsKey,b,validatePointsModel,pointLoss);storage().setItem(pointsKey,JSON.stringify(m));coordinator.storage('abstractStrategy','기기 저장 완료');}catch(e){localSaveOK=false;coordinator.storage('abstractStrategy','기기 저장 실패: '+e.message);}
  if(cloudReady()){coordinator.storage('abstractStrategy','Firebase 저장 요청 중');pointsQueue.put('abstractStrategy',m,b);}
 }
 function beginPoints(){
  if(!admin()||worker)return;
  let previous=null;
  try{const raw=freshCycle?null:storage().getItem(pointsKey);if(raw)previous=validatePointsModel(JSON.parse(raw));}catch(e){combined=false;status.textContent='가상 포인트 저장 모델 확인 실패: '+e.message;buttons();return;}
  const offset=previous?.episodes??0,n=20000-offset;
  if(n<100){if(previous)savePoints(previous);status.textContent='두 학습 완료 · 저장 확인 중';void nextCycle();return;}
  lease=coordinator.acquire('abstractStrategy',n);if(lease===null){combined=false;status.textContent='다른 학습이 진행 중입니다.';buttons();return;}
  generation++;
  try{worker=new WorkerClass(pointsWorkerUrl,{type:'module'});}catch(e){finish('error');status.textContent='가상 포인트 Worker 실행 실패';return;}
  const active=worker;buttons();status.textContent='가상 포인트 학습 시작';if(previous)savePoints(previous);
  worker.onmessage=({data})=>{if(active!==worker)return;if(!admin()){sync();return;}try{
   if(data.type==='training-progress'){coordinator.progress(lease,data.completed-offset);status.textContent='주기 '+(cycle+1)+' · 가상 포인트 학습 '+data.completed+'/20000회';}
   else if(data.type==='checkpoint'){coordinator.progress(lease,data.latest.episodes-offset);savePoints(data.latest,data.best);}
   else if(data.type==='done'){savePoints(data.model,data.best);finish('completed');status.textContent='두 학습 완료 · 저장 확인 중';void nextCycle();}
   else if(data.type==='error'){finish('error');status.textContent='가상 포인트 학습 실패: '+data.message;}
  }catch(e){finish('error');status.textContent='가상 포인트 학습 실패: '+e.message;}};
  worker.onerror=()=>{if(active!==worker)return;finish('error');status.textContent='가상 포인트 Worker 오류';};
  try{worker.postMessage({type:'train',episodes:n,previous,seed:17+cycle*7919});}catch(e){finish('error');status.textContent='학습 요청 실패: '+e.message;}
 }
 function cloudSave(latest,best){try{best=preserveBest(bestWalkKey,validateWalkModel(best),validateWalkModel,m=>m.finalLoss);saveLocalModel(storage(),latest);coordinator.storage('walking','기기 저장 완료');updateVisual();}catch(e){localSaveOK=false;cloudStatus.textContent='기기 저장 실패: '+e.message;}if(cloudReady()){cloudStatus.textContent='Firebase 저장 요청 중';coordinator.storage('walking','Firebase 저장 요청 중');queue.put('walking',latest,best);}}
 async function cloudLoad(slot){if(!cloudReady()||worker)return;const token=++generation;try{const m=await win.gameBugReports.loadAIModel('walking',slot);if(!admin()||token!==generation||worker)return;if(!m){cloudStatus.textContent='Firebase에 저장된 모델 없음';return;}bestModel=null;show(m,'Firebase 모델 불러오기 완료');saveLocalModel(storage(),m);updateVisual();cloudStatus.textContent='Firebase '+slot+' 모델 불러오기 완료';}catch(e){if(admin()&&token===generation)cloudStatus.textContent='Firebase 불러오기 실패: '+e.message;}}
 cloudLatest.onclick=()=>void cloudLoad('latest');cloudBest.onclick=()=>void cloudLoad('best');strategyOpen.onclick=()=>{if(!admin())return;strategyFrame.hidden=!strategyFrame.hidden;if(strategyFrame.hidden)coordinator.cancel('abstractStrategy');strategyFrame.src=strategyFrame.hidden?'about:blank':'./ai/strategy-study.html';};
 async function checkCloud(){if(!admin()||worker||combined||checking||coordinator.snapshot().active||typeof win.gameBugReports?.loadAIModel!=='function')return;const token=++checkToken;checking=true;buttons();cloudCheckResult.textContent='저장 모델 읽기 검사 중…';try{const checks=[['walking','latest','걷기 최신','ambient-walk-curve-v1'],['walking','best','걷기 최고',bestWalkKey],['abstractStrategy','latest','포인트 최신',pointsKey],['abstractStrategy','best','포인트 최고',bestPointsKey]];const results=await Promise.all(checks.map(async([kind,slot,label,key])=>{try{const remote=await win.gameBugReports.loadAIModel(kind,slot);if(!remote)return label+': 서버 모델 없음';const record=modelRecord(kind,remote);let comparison='기기 모델 없음';try{const raw=storage().getItem(key);if(raw)comparison=modelRecord(kind,JSON.parse(raw)).payload===record.payload?'기기와 일치':'기기와 다른 모델';}catch{comparison='기기 모델 확인 실패';}return label+': 읽기 및 형식 검증 성공 · '+record.iterations+'회 · '+comparison;}catch{return label+': 읽기/검증 실패';}}));if(token===checkToken&&admin())cloudCheckResult.textContent=results.join('\n');}finally{if(token===checkToken){checking=false;buttons();}}}
 cloudCheck.onclick=()=>void checkCloud();
 function buttons(){const locked=!admin(),busy=!!worker||combined||checking;start.disabled=locked||busy;bestButton.disabled=locked||busy||!bestModel;resume.disabled=locked||busy||!model||(model.history.at(-1).epoch>=500);stop.disabled=locked||(!worker&&!combined);save.disabled=exp.disabled=locked||busy||!model;load.disabled=remove.disabled=imp.disabled=locked||busy;cloudLatest.disabled=cloudBest.disabled=!cloudReady()||busy;curveCheck.disabled=locked||busy;cloudCheck.disabled=locked||busy||typeof win.gameBugReports?.loadAIModel!=='function';strategyOpen.disabled=locked||busy;auto.disabled=locked||busy;visualToggle.disabled=locked;updateVisual();updateRepeatMetrics();}
 function finish(state='stopped'){if(state!=='completed'){combined=false;loopToken++;saveController?.abort();saveController=null;if(repeatTimer!==null)cancelSchedule(repeatTimer);repeatTimer=null;if(saveTimer!==null)cancelSchedule(saveTimer);saveTimer=null;}worker?.terminate();worker=null;if(lease!==null){coordinator.finish(lease,state);lease=null;}buttons();}
 async function nextCycle(){
  if(!combined||!admin())return;
  const token=loopToken;
  buttons();
  const controller=new AbortController();saveController=controller;
  saveTimer=schedule(()=>controller.abort(),15000);
  const stored=(await Promise.all([queue.flush({signal:controller.signal}),pointsQueue.flush({signal:controller.signal})])).every(Boolean)&&!controller.signal.aborted;
  if(token!==loopToken||!combined||!admin())return;
  saveController=null;if(saveTimer!==null)cancelSchedule(saveTimer);saveTimer=null;
  if(!stored||!localSaveOK){finish('error');status.textContent='자동 저장 미완료 · 반복 중지 (기기/Firebase 저장 상태 확인 후 다시 시작)';return;}
  confirmedCycles++;updateRepeatMetrics();
  status.textContent='주기 '+(cycle+1)+' · 두 학습 완료 · 저장 완료 · 다음 주기 준비';
  repeatTimer=schedule(()=>{repeatTimer=null;if(token!==loopToken||!combined||!admin())return;cycle++;begin(false,true,true);},1000);
 }
 function show(m,message){model=validateWalkModel(m);noteWalk(model);history=[{epoch:0,loss:model.initialLoss},...model.history];drawLoss(canvas,history);drawWalkComparison(comparison,model);progress.value=100;status.textContent=message+' · 검증 오차 '+model.initialLoss.toFixed(6)+' → '+model.finalLoss.toFixed(6);buttons();}
 function sync(){section.hidden=!admin();if(!admin()){checkToken++;checking=false;cloudCheckResult.textContent='';curveResult.textContent='';queue.clear();pointsQueue.clear();coordinator.reset();cloudStatus.textContent='';strategyFrame.hidden=true;strategyFrame.src='about:blank';generation++;confirmedCycles=0;finish();model=null;bestModel=null;quality.textContent='';history=[];file.value='';section.open=false;progress.value=0;status.textContent='대기 중';drawLoss(canvas,history);drawWalkComparison(comparison,null);}buttons();}
 function begin(continuing,runBoth=false,fresh=false){if(!admin()||worker||checking||(continuing&&!model)||(!fresh&&combined))return;if(runBoth&&coordinator.snapshot().active){status.textContent='다른 학습이 진행 중입니다.';finish('error');return;}if(runBoth&&!fresh){cycle=0;confirmedCycles=0;loopToken++;strategyFrame.hidden=true;strategyFrame.src='about:blank';}freshCycle=fresh;localSaveOK=true;const continuous=auto.checked===true;let previous=continuing?model:null;
  if(continuous&&!continuing&&!fresh){try{previous=loadLocalModel(storage())??model;}catch(e){status.textContent='저장 모델 확인 실패: '+e.message;return;}}
  const offset=previous?.history.at(-1).epoch??0;if(runBoth&&offset===500){if(coordinator.snapshot().active){status.textContent='다른 학습이 진행 중입니다.';return;}show(previous,'걷기 학습 완료');combined=true;cloudSave(previous,previous);beginPoints();return;}const n=continuous?500-offset:Number(epochs.value);if(!Number.isInteger(n)||n<1||n>500||offset+n>500){status.textContent=continuous?'누적 500회 완료 · 새 학습은 자동 모드 해제 후 시작':'1~500 사이의 정수 및 누적 한도를 확인하세요.';return;}
  lease=coordinator.acquire('walking',n);if(lease===null){status.textContent='다른 학습이 진행 중입니다.';return;}
  combined=runBoth;generation++;bestModel=null;quality.textContent='';history=previous?[{epoch:0,loss:previous.initialLoss},...previous.history]:[];drawLoss(canvas,history);progress.value=0;
  try{worker=new WorkerClass(workerUrl,{type:'module'});}catch(e){status.textContent='Worker 실행 실패';finish('error');return;}
  const active=worker;buttons();status.textContent='학습 중 · 주기 '+(cycle+1);if(previous)cloudSave(previous,previous);
  worker.onmessage=({data})=>{if(active!==worker)return;if(!admin()){sync();return;}if(data.type==='progress'){coordinator.progress(lease,data.epoch);history.push({epoch:data.totalEpoch??data.epoch,loss:data.loss});drawLoss(canvas,history);progress.value=data.epoch/data.epochs*100;status.textContent=(combined?'주기 '+(cycle+1)+' · ':'')+'학습 '+data.epoch+'/'+data.epochs+' · 누적 '+(data.totalEpoch??data.epoch)+' · 검증 오차 '+data.loss.toFixed(6);quality.textContent='학습 오차 '+data.trainLoss.toFixed(6)+' · 최저 검증 오차 '+data.bestLoss.toFixed(6);}else if(data.type==='checkpoint'){model=validateWalkModel(data.latest);bestModel=validateWalkModel(data.best);noteWalk(model);cloudSave(model,bestModel);}else if(data.type==='done'){try{bestModel=validateWalkModel(data.summary.bestModel);show(data.model,'학습 완료');cloudSave(model,bestModel);const q=data.summary;quality.textContent='최저 검증 오차 '+q.bestLoss.toFixed(6)+' ('+q.bestEpoch+'회) · 해당 모델 학습 오차 '+q.trainLoss.toFixed(6)+' · 별도 평가 오차 '+q.testLoss.toFixed(6)+' · 마지막 모델 평가 오차 '+q.finalTestLoss.toFixed(6);const next=combined;finish('completed');if(next)beginPoints();}catch(e){status.textContent=e.message;finish('error');}}else if(data.type==='error'){status.textContent='학습 실패: '+data.message;finish('error');}};
  worker.onerror=()=>{if(active!==worker)return;status.textContent='학습 Worker 오류';finish('error');};
  try{worker.postMessage({type:'train',epochs:n,previous,seed:7+cycle*7919});}catch(e){finish('error');status.textContent='학습 요청 실패: '+e.message;}
 }
 start.onclick=()=>begin(false,auto.checked===true);resume.onclick=()=>begin(true);
 bestButton.onclick=()=>{if(!admin()||worker||!bestModel)return;show(bestModel,'최저 검증 오차 모델 선택 · 이 시점부터 이어서 학습 가능');};
 stop.onclick=()=>{if(!admin())return;const kind=coordinator.snapshot().active;finish();if(kind==='walking'&&model)show(model,'학습 중지 · 마지막 유효 모델 유지');else status.textContent='학습 중지 · 마지막 유효 모델 유지';};
 save.onclick=()=>{if(!admin()||!model||worker)return;try{saveLocalModel(storage(),model);coordinator.storage('walking','기기 저장 완료');updateVisual();status.textContent='이 브라우저에 저장 완료';}catch(e){status.textContent='저장 실패: '+e.message;}};
 load.onclick=()=>{if(!admin()||worker)return;generation++;try{const m=loadLocalModel(storage());if(m){bestModel=null;quality.textContent='';show(m,'저장 모델 불러오기 완료');}else status.textContent='저장된 모델 없음';}catch(e){status.textContent='불러오기 실패: '+e.message;}};
 remove.onclick=()=>{if(!admin()||worker)return;generation++;try{deleteLocalModel(storage());updateVisual();status.textContent='기기 저장 모델 삭제 완료';}catch(e){status.textContent='삭제 실패: '+e.message;}};
 exp.onclick=()=>{if(!admin()||!model||worker)return;const url=URL.createObjectURL(new Blob([JSON.stringify(model)],{type:'application/json'}));const a=doc.createElement('a');a.href=url;a.download='walk-curve-model.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 imp.onclick=()=>{if(admin()&&!worker)file.click();};
 file.onchange=async()=>{const f=file.files?.[0];file.value='';if(!admin()||worker||!f)return;const token=++generation;try{if(f.size>65536)throw Error('64KB 파일 제한');const m=parseWalkModel(await f.text());if(admin()&&!worker&&token===generation){bestModel=null;quality.textContent='';show(m,'JSON 모델 불러오기 완료');}}catch(e){if(admin()&&token===generation)status.textContent='불러오기 실패: '+e.message;}};
 doc.addEventListener('game-admin-state-change',sync);win.addEventListener?.('pagehide',()=>{queue.clear();pointsQueue.clear();finish('stopped');});sync();
}
}
if(typeof document!=='undefined')mountAdminAI();
