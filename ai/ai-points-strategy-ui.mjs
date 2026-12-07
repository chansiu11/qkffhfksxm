import {trainPointsStrategy,choosePointsStrategy} from './ai-points-strategy.mjs';
const $=id=>document.getElementById(id);
let model=null;
function showDecision(){
 if(!model)return;
 try{const result=choosePointsStrategy(model,{remaining:Number($('remaining').value),scoreDifference:Number($('difference').value),points:Number($('points').value)});
 $('decision').textContent='선택: '+result.label+' · 소비 포인트 '+result.cost+'\n'+result.values.map(v=>v.label+': '+v.value.toFixed(3)).join('\n');
 }catch(e){$('decision').textContent=e.message;}
}
$('train').onclick=()=>{
 const episodes=Number($('episodes').value);
 $('train').disabled=true;$('status').textContent='학습 중…';
 setTimeout(()=>{try{
 model=trainPointsStrategy({episodes});
 const fmt=r=>'승 '+(100*r.wins/r.episodes).toFixed(1)+'% / 무 '+(100*r.ties/r.episodes).toFixed(1)+'% / 패 '+(100*r.losses/r.episodes).toFixed(1)+'%';
 $('results').textContent='초기 정책: '+fmt(model.before)+'\n학습 정책: '+fmt(model.after)+'\n평가 경기: '+model.after.episodes+'회\n\n학습 기록\n'+model.history.map(h=>h.episode+'회 · '+fmt(h)).join('\n');
 $('status').textContent='학습 완료 · '+model.episodes+'회';$('save').disabled=$('choose').disabled=false;showDecision();
 }catch(e){$('status').textContent=e.message;}finally{$('train').disabled=false;}},0);
};
$('choose').onclick=showDecision;
$('save').onclick=()=>{if(!model)return;const url=URL.createObjectURL(new Blob([JSON.stringify(model)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='abstract-points-strategy.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
