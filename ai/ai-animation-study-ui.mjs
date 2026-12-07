import {loadLocalModel,parseWalkModel} from './ai-model-store.mjs';
import {sampleWalkCurve} from './ai-walk-comparison.mjs';
import {createWalkAnimation} from './ai-animation.mjs';
import {createCurveStudy,createFrameMeter} from './ai-animation-study.mjs';
const $=s=>document.querySelector(s),canvas=$('#stage'),ctx=canvas.getContext('2d'),status=$('#status'),file=$('#file'),meter=createFrameMeter();
let study=null,paused=false,elapsed=0,last=0,lastMetrics=0,generation=0,animateA=createWalkAnimation(),animateB=createWalkAnimation();
function setModel(m){study=createCurveStudy(sampleWalkCurve(m));elapsed=0;animateA=createWalkAnimation();animateB=createWalkAnimation();status.textContent='모델 불러오기 완료 · '+m.history.at(-1).epoch+'회 · 검증 오차 '+m.finalLoss.toFixed(6);}
$('#local').onclick=()=>{generation++;try{const m=loadLocalModel(localStorage);if(!m)throw Error('저장된 모델 없음');setModel(m);}catch(e){status.textContent=e.message;}};
$('#import').onclick=()=>file.click();
file.onchange=async()=>{const f=file.files?.[0];file.value='';if(!f)return;const token=++generation;try{if(f.size>65536)throw Error('64KB 제한');const m=parseWalkModel(await f.text());if(token===generation)setModel(m);}catch(e){if(token===generation)status.textContent=e.message;}};
$('#pause').onclick=()=>{paused=!paused;$('#pause').textContent=paused?'계속':'일시정지';meter.clear();};
function mannequin(x,pose,color,label,value){
 const y=154-pose.bob*100;ctx.lineCap='round';ctx.lineWidth=10;
 function limb(px,py,len,angle){ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+Math.sin(angle)*len,py+Math.cos(angle)*len);ctx.stroke();}
 ctx.strokeStyle='#b7c5d0';limb(x-11,y+25,67,pose.leftLeg);limb(x+11,y+25,67,pose.rightLeg);
 ctx.strokeStyle=color;limb(x-22,y-24,49,pose.leftArm);limb(x+22,y-24,49,pose.rightArm);
 ctx.fillStyle=color;ctx.fillRect(x-20,y-35,40,66);ctx.fillStyle='#e3bc9b';ctx.beginPath();ctx.arc(x,y-56,17,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#eef5fa';ctx.font='bold 18px system-ui';ctx.textAlign='center';ctx.fillText(label,x,38);ctx.font='15px system-ui';ctx.fillText(value.toFixed(3),x,270);
}
function frame(now){
 if(document.hidden){last=0;requestAnimationFrame(frame);return;}
 const interval=last?now-last:0;last=now;const begin=performance.now(),dt=paused?0:Math.min(.05,interval/1000);elapsed+=dt;
 const phase=(elapsed%6)/3,x=phase<=1?phase:2-phase;
 const v=study?study(x):{reference:x*x*(3-2*x),learned:0};
 ctx.clearRect(0,0,720,320);ctx.strokeStyle='#486274';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(360,20);ctx.lineTo(360,300);ctx.stroke();
 mannequin(180,animateA(dt,v.reference*1.5),'#a3b7c9','수학적 기준',v.reference);
 if(study)mannequin(540,animateB(dt,v.learned*1.5),'#5ed6bd','학습 모델',v.learned);else{ctx.fillStyle='#c5d3df';ctx.font='16px system-ui';ctx.textAlign='center';ctx.fillText('모델을 불러오세요',540,160);}
 if(!paused&&interval>0)meter.add(interval,performance.now()-begin);
 if(now-lastMetrics>500){lastMetrics=now;const m=meter.read();$('#metrics').textContent=paused?'일시정지': 'FPS '+m.fps.toFixed(1)+' · 평균 프레임 '+m.frameMs.toFixed(2)+' ms · JS/그리기 호출 '+m.workMs.toFixed(2)+' ms';}
 requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange',()=>{last=0;meter.clear();});requestAnimationFrame(frame);
