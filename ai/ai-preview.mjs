import {AMBIENT_PROFILES,resolveGardenProfile} from './ai-character.mjs';
import {AMBIENT_LABELS} from './ai-ambient-lifecycle.mjs';
import {createGardenReport,gardenReportCsv} from './ai-garden-report.mjs';
import {createGardenTrace} from './ai-garden-trace.mjs';
import {previewPixelRatio,createPreviewFrameClock} from './ai-preview-quality.mjs';
import {createFrameMeter} from './ai-animation-study.mjs';
import {spreadGardenStarts} from './ai-garden-layout.mjs';
import {createAmbientManager} from './ai-manager.mjs';
import {createAmbientNPC} from './ai-ambient.mjs';
import {buildNavigation} from './ai-pathfinding.mjs';
import {createWalkAnimation} from './ai-animation.mjs';
const T=window.THREE;
const quality=document.querySelector('#render-quality'),renderMetrics=document.querySelector('#render-metrics'),clock=createPreviewFrameClock(),meter=createFrameMeter();
let contextLost=false;
const status=document.querySelector('#status'),toggle=document.querySelector('#toggle'),reset=document.querySelector('#reset'),load=document.querySelector('#real-map');
const profile=document.querySelector('#npc-profile');
const count=document.querySelector('#npc-count'),metrics=document.querySelector('#npc-metrics'),details=document.querySelector('#npc-details');
const trace=createGardenTrace(),traceSelect=document.querySelector('#trace-select'),tracePanel=document.querySelector('#trace-panel'),traceText=document.querySelector('#trace-text'),jsonButton=document.querySelector('#trace-json'),csvButton=document.querySelector('#trace-csv');
const manager=createAmbientManager({createNPC:createAmbientNPC,maxAgents:12});
const scene=new T.Scene();scene.background=new T.Color(0x182733);
const renderer=new T.WebGLRenderer({antialias:false,powerPreference:'high-performance'});renderer.setPixelRatio(previewPixelRatio(quality.value,window.devicePixelRatio));renderer.outputEncoding=T.sRGBEncoding;document.querySelector('#view').append(renderer.domElement);
const camera=new T.PerspectiveCamera(55,1,.1,250);
scene.add(new T.HemisphereLight(0xffffff,0x526174,1.1));
const sun=new T.DirectionalLight(0xffffff,.85);sun.position.set(5,10,4);scene.add(sun);
const stage=new T.Group();scene.add(stage);let agents=[],mesh,graph,center={x:0,y:0,z:0},running=true,busy=false,mode='garden';
function disposeStage(){meter.clear();clock.reset();jsonButton.disabled=csvButton.disabled=true;trace.clear();traceSelect.replaceChildren();traceText.textContent='';manager.clear();for(const obj of [...stage.children]){stage.remove(obj);obj.traverse(n=>{n.geometry?.dispose();if(Array.isArray(n.material))n.material.forEach(m=>m.dispose());else n.material?.dispose();});}agents=[];}
function box(w,h,d,color){return new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));}
function avatar(color){
 const root=new T.Group(),body=new T.Group();root.add(body);
 const torso=box(.42,.53,.25,color);torso.position.y=1.12;body.add(torso);
 const head=new T.Mesh(new T.SphereGeometry(.17,12,8),new T.MeshStandardMaterial({color:0xe5bf9d}));head.position.y=1.59;body.add(head);
 const eye=box(.12,.035,.02,0x29323a);eye.position.set(0,1.61,.16);body.add(eye);
 function limb(x,y,w,len,d,c){const pivot=new T.Group();pivot.position.set(x,y,0);const part=box(w,len,d,c);part.position.y=-len/2;pivot.add(part);body.add(pivot);return pivot;}
 const ll=limb(-.12,.83,.16,.79,.18,0x34495e),rl=limb(.12,.83,.16,.79,.18,0x34495e),la=limb(-.31,1.36,.13,.52,.15,color),ra=limb(.31,1.36,.13,.52,.15,color);
 return {root,body,ll,rl,la,ra,animate:createWalkAnimation()};
}
function setAgents(points){
 const palette=[0x5ed6bd,0xf0a65b,0x82a8ff];
 points.forEach((p,i)=>{const a=avatar(palette[i%palette.length]);stage.add(a.root);a.id='npc-'+i;a.profile=mode==='garden'?resolveGardenProfile(profile.value,i):'natural';manager.add(a.id,{graph,mesh,position:p,physics:window.GameMovement,seed:13+i*19,initialRestMs:mode==='garden'?i*240:0,profile:a.profile});a.previous={...p};a.root.position.set(p.x,p.y,p.z);agents.push(a);const option=document.createElement('option');option.value=a.id;option.textContent='NPC '+(i+1)+' · '+AMBIENT_PROFILES[a.profile];traceSelect.append(option);trace.observe(a.id,manager.snapshot(a.id),0);});
}
function garden(){
 disposeStage();mode='garden';center={x:0,y:0,z:0};camera.position.set(9,11,12);camera.lookAt(0,0,0);
 const floor=box(12,.15,12,0x405568);floor.position.y=-.075;stage.add(floor);
 const grid=new T.GridHelper(12,24,0x9caab8,0x607687);grid.position.y=.003;stage.add(grid);
 const obstacles=[{x:0,z:0,w:2,d:2},{x:-3,z:2,w:1.1,d:2}];
 for(const o of obstacles){const b=box(o.w,1,o.d,0x8194a0);b.position.set(o.x,.5,o.z);stage.add(b);}
 function free(x,z){return Math.abs(x)<=5.5&&Math.abs(z)<=5.5&&!obstacles.some(o=>Math.abs(x-o.x)<=o.w/2+.38&&Math.abs(z-o.z)<=o.d/2+.38);}
 mesh={surfaceBelow(x,z,top,bottom){return free(x,z)&&bottom<=0&&top>=0?0:NaN;},move(a,b){const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.08));for(let i=1;i<=n;i++){if(!free(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return {wall:true,position:a};}return {position:{...b}};}};
 const points=[{x:-4,y:.035,z:-4},{x:4,y:.035,z:-4},{x:4,y:.035,z:4}];
 graph=buildNavigation({mesh,seeds:points,bounds:{minX:-5.5,maxX:5.5,minZ:-5.5,maxZ:5.5}});
 const wanted=Number(count.value);const chosen=spreadGardenStarts(graph.nodes.filter(n=>Math.abs(n.x)<=5&&Math.abs(n.z)<=5),wanted);setAgents(chosen);jsonButton.disabled=csvButton.disabled=!chosen.length;count.disabled=profile.disabled=false;status.textContent='테스트 정원 · 이동 그래프 '+graph.nodes.length+'개';
}
async function actual(){
 if(busy)return;busy=true;load.disabled=reset.disabled=toggle.disabled=count.disabled=profile.disabled=true;status.textContent='어센트 모델 불러오는 중…';
 try{
  const [{loadMapBuffer},{createAscentMeshWorld},{ascentGeometryQueries},{withAscentGeometry,ASCENT_MODEL_OFFSET}]=await Promise.all([import('../map-model-loader.mjs'),import('../ascent-mesh-world.mjs'),import('../ascent-geometry-queries.mjs'),import('../ascent-room-ground.mjs')]);
  const buffer=await loadMapBuffer('ascent');const {scene:model}=await new Promise((ok,fail)=>new T.GLTFLoader().parse(buffer,'',ok,fail));
  const world=createAscentMeshWorld(T,model,{map:'ascent',offset:ASCENT_MODEL_OFFSET,radius:.38,render:true});
  const queries=ascentGeometryQueries(T,world);
  const legacy={maps:{ascent:{}},gates:{},interactives:{}};
  const spawn=withAscentGeometry(legacy,queries).spawnPoint('ascent','attack',0);
  if(!spawn)throw Error('유효한 시작 위치 없음');
  const [x,z,y]=spawn,p={x,y,z};
  // Only a small local walking area; never builds a full match navigation graph.
  const g=buildNavigation({mesh:queries,seeds:[p],bounds:{minX:x-4,maxX:x+4,minZ:z-4,maxZ:z+4},maxNodes:500});
  if(g.truncated||g.nodes.length<6)throw Error('이동 구역 검증 실패: '+g.nodes.length);
  const start=g.nodes[0];disposeStage();mesh=queries;graph=g;mode='ascent';stage.add(world.visuals);center={x:start.x,y:start.y,z:start.z};
  camera.position.set(center.x+8,center.y+12,center.z+9);camera.lookAt(center.x,center.y,center.z);
  setAgents([{x:start.x,y:start.y,z:start.z}]);status.textContent='어센트 시작점 주변 · '+g.nodes.length+'개 이동 노드 · NPC 1명';
 }catch(e){garden();status.textContent='어센트 테스트 실패 · '+e.message;}finally{busy=false;load.disabled=reset.disabled=toggle.disabled=false;count.disabled=profile.disabled=mode==='ascent';}
}
function resize(){const view=document.querySelector('#view');renderer.setSize(Math.max(1,view.clientWidth),Math.max(1,view.clientHeight));camera.aspect=Math.max(1,view.clientWidth)/Math.max(1,view.clientHeight);camera.updateProjectionMatrix();}
window.addEventListener('resize',resize);
if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(resize);observer.observe(document.querySelector('#view'));}
resize();garden();
quality.onchange=()=>{renderer.setPixelRatio(previewPixelRatio(quality.value,window.devicePixelRatio));resize();meter.clear();clock.reset();};
document.addEventListener('visibilitychange',()=>{clock.reset();meter.clear();});
renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;status.textContent='WebGL 연결 끊김 · 복구 대기';clock.reset();meter.clear();});
renderer.domElement.addEventListener('webglcontextrestored',()=>{contextLost=false;clock.reset();meter.clear();status.textContent='WebGL 복구 완료';});
toggle.onclick=()=>{running=!running;manager.setPaused(!running);toggle.textContent=running?'일시정지':'계속';};reset.onclick=garden;load.onclick=actual;count.onchange=profile.onchange=()=>{if(!busy&&mode==='garden')garden();};
let lastMetrics=0;
const labels={walk:'산책',rest:'휴식',initial:'출발 대기',arrived:'산책 완료 후 휴식',blocked:'이동 실패 후 휴식',yield:'양보 후 휴식'};
function updateTrace(){if(!tracePanel.open)return;const r=trace.read(traceSelect.value);traceText.textContent=r?['현재: '+labels[r.label]+' ('+r.duration.toFixed(1)+'초)','누적 산책 '+r.seconds.walk.toFixed(1)+'초 · 휴식 '+r.seconds.rest.toFixed(1)+'초','최근 상태 전환',...r.events.slice(-12).reverse().map(e=>e.time.toFixed(2)+'초 · '+labels[e.label])].join('\n'):'기록 없음';}
function exportGarden(format){if(mode!=='garden'||busy||!agents.length)return;const report=createGardenReport(trace,agents.map(a=>a.id),manager.stats().elapsed);const csv=format==='csv',body=csv?gardenReportCsv(report):JSON.stringify(report,null,2);const url=URL.createObjectURL(new Blob([body],{type:csv?'text/csv;charset=utf-8':'application/json'}));const a=document.createElement('a');a.href=url;a.download='garden-diagnostics.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
jsonButton.onclick=()=>exportGarden('json');csvButton.onclick=()=>exportGarden('csv');
traceSelect.onchange=updateTrace;tracePanel.addEventListener('toggle',updateTrace);
function updateDetails(){if(!details.open)return;const lines=agents.map((a,i)=>{const s=manager.snapshot(a.id),d=s.diagnostics;return 'NPC '+(i+1)+' · '+AMBIENT_PROFILES[a.profile]+' · '+(AMBIENT_LABELS[s.behavior?.state]??(s.mode==='walk'?'이동':'휴식'))+' · '+((s.behavior?.durationMs??0)/1000).toFixed(1)+'초 · 전환 '+(s.behavior?.transitionCount??0)+' · 완료 '+d.completed+' · 막힘 '+d.blocked+' · 양보 '+d.yielded+' · 연속 중단 '+d.consecutive;});details.querySelector('pre').textContent=lines.join('\n');}
details.addEventListener('toggle',updateDetails);
function frame(now){
 if(document.hidden||contextLost){clock.reset();requestAnimationFrame(frame);return;}
 const {interval,dt}=clock.tick(now),begin=performance.now();
 const steps=running&&!busy?manager.tick(dt):0;
 const simTime=steps?manager.stats().elapsed:0;
 if(steps)for(const a of agents){
  const s=manager.snapshot(a.id);trace.observe(a.id,s,simTime);const p=s.position,speed=Math.hypot(p.x-a.previous.x,p.z-a.previous.z)/(steps*.02);
  const pose=a.animate(steps*.02,speed);a.root.position.set(p.x,p.y,p.z);a.root.rotation.y=s.yaw;a.body.position.y=pose.bob;a.ll.rotation.x=pose.leftLeg;a.rl.rotation.x=pose.rightLeg;a.la.rotation.x=pose.leftArm;a.ra.rotation.x=pose.rightArm;a.previous={...p};
 }
 const refreshMetrics=now-lastMetrics>500;
 if(refreshMetrics){lastMetrics=now;const s=manager.stats();metrics.textContent='NPC '+s.count+'명 · 이동 '+s.walking+' · 휴식 '+s.resting+' · 누적 시뮬레이션 '+s.elapsed.toFixed(1)+'초';updateDetails();updateTrace();}
 renderer.render(scene,camera);
 if(interval>0&&!busy)meter.add(interval,performance.now()-begin);
 if(refreshMetrics){const m=meter.read();renderMetrics.textContent='FPS '+m.fps.toFixed(1)+' · 평균 프레임 '+m.frameMs.toFixed(2)+' ms · JS/렌더 호출 '+m.workMs.toFixed(2)+' ms · 드로우콜 '+renderer.info.render.calls+' · 픽셀 비율 '+renderer.getPixelRatio().toFixed(2);}
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
