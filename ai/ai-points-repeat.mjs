import {trainPointsStrategy,createPointsPolicy} from './ai-points-strategy.mjs';
import {pointsSuccessProbability} from './ai-points-rules.mjs';
import {POINTS_CAPACITY,POINTS_ROUNDS} from './ai-points-state.mjs';
// Only the independent synthetic resource-allocation experiment.
const seeds=[17,173,1729,4099,6553],holdoutSeeds=[83171,193939,777731];
function rng(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
export function evaluateHeldOutPoints(model,{gamesPerSeed=500}={}){
 if(!Number.isInteger(gamesPerSeed)||gamesPerSeed<1||gamesPerSeed>2000)throw Error('invalid evaluation count');
 const policy=createPointsPolicy(model);
 return holdoutSeeds.map(seed=>{
  const random=rng(seed);let wins=0,ties=0,losses=0,total=0;
  for(let i=0;i<gamesPerSeed;i++){
   let remaining=POINTS_ROUNDS,scoreDifference=0,points=2;
   while(remaining){
    const a=policy({remaining,scoreDifference,points});
    scoreDifference+=random()<pointsSuccessProbability(a)?1:-1;
    points=Math.min(POINTS_CAPACITY,points-a+1);remaining--;
   }
   wins+=Number(scoreDifference>0);ties+=Number(scoreDifference===0);losses+=Number(scoreDifference<0);total+=scoreDifference;
  }
  return {seed,games:gamesPerSeed,wins,ties,losses,meanDifference:total/gamesPerSeed};
 });
}
export function repeatPointsStudy({episodes=1000,runs=3,onProgress=()=>{}}={}){
 if(!Number.isInteger(runs)||runs<2||runs>5||!Number.isInteger(episodes)||episodes<100||episodes*runs>20000)throw Error('2~5회 반복, 총 학습 20000회 이하');
 const trials=[];let selected=null,selectedRun=0;
 const score=m=>m.after.wins+.5*m.after.ties;
 for(let i=0;i<runs;i++){
  let candidate;
  const last=trainPointsStrategy({episodes,seed:seeds[i],onCheckpoint:c=>{candidate=c.best;onProgress({completed:i*episodes+c.latest.episodes,total:episodes*runs,run:i+1,runs});}});
  const chosen=candidate??last;
  trials.push({run:i+1,seed:seeds[i],iterations:chosen.episodes,validationScore:score(chosen)/chosen.after.episodes});
  if(!selected||score(chosen)>score(selected)){selected=chosen;selectedRun=i+1;}
 }
 // Report-only holdout: never used to choose the model or modify its stored score.
 const holdout=evaluateHeldOutPoints(selected);
 return {model:selected,best:selected,report:{runs,episodes,total:runs*episodes,selectedRun,trials,holdout}};
}
export function formatRepeatedStudy(r){
 const pct=n=>(100*n).toFixed(1)+'%';
 const sum=r.holdout.reduce((a,h)=>({games:a.games+h.games,wins:a.wins+h.wins,ties:a.ties+h.ties,losses:a.losses+h.losses}),{games:0,wins:0,ties:0,losses:0});
 return ['독립 반복 '+r.runs+'회 · 총 '+r.total+'경기 학습',...r.trials.map(t=>t.run+'번 · 검증 점수 '+pct(t.validationScore)+' · 모델 '+t.iterations+'회'),'선택 모델: '+r.selectedRun+'번 (검증 점수 기준)','별도 평가 '+sum.games+'경기 · 승 '+pct(sum.wins/sum.games)+' / 무 '+pct(sum.ties/sum.games)+' / 패 '+pct(sum.losses/sum.games)].join('\n');
}
