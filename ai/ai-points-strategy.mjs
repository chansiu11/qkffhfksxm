import {pointsSuccessProbability} from './ai-points-rules.mjs';
import {normalizePointsState,POINTS_ROUNDS,POINTS_CAPACITY} from './ai-points-state.mjs';
// Educational reinforcement learning in a fictional abstract points contest.
// No game objects, combat actions, player data, movement or match APIs.
const ROUNDS=POINTS_ROUNDS, MAX_POINTS=POINTS_CAPACITY, DIFFS=17, ACTIONS=3;
export const STRATEGY_ACTIONS=['절약','균형','집중 투자'];
const index=(left,diff,points,action)=>(((left-1)*DIFFS+(diff+8))*(MAX_POINTS+1)+points)*ACTIONS+action;
const tableSize=ROUNDS*DIFFS*(MAX_POINTS+1)*ACTIONS;
function rng(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function greedy(q,left,diff,points){
 let best=0;
 for(let a=1;a<=Math.min(2,points);a++)if(q[index(left,diff,points,a)]>q[index(left,diff,points,best)])best=a;
 return best;
}
// The rules are intentionally synthetic: spending earns a probabilistic point,
// unused points carry forward and one point is restored after each turn.
function transition(left,diff,points,a,random){
 const won=random()<pointsSuccessProbability(a);
 return {left:left-1,diff:diff+(won?1:-1),points:Math.min(MAX_POINTS,points-a+1),reward:left===1?(diff+(won?1:-1)>0?1:diff+(won?1:-1)<0?-1:.15):0};
}
function evaluate(q,seed=991,episodes=1000){
 const random=rng(seed);let wins=0,ties=0,losses=0,total=0;
 for(let i=0;i<episodes;i++){
  let left=ROUNDS,diff=0,points=2;
  while(left){const a=greedy(q,left,diff,points);({left,diff,points}=transition(left,diff,points,a,random));}
  wins+=Number(diff>0);ties+=Number(diff===0);losses+=Number(diff<0);total+=diff;
 }
 return {episodes,wins,ties,losses,meanDifference:total/episodes};
}
export function trainPointsStrategy({episodes=6000,seed=17,previous=null,onCheckpoint=()=>{}}={}){
 if(!Number.isInteger(episodes)||episodes<100||episodes>20000)throw Error('학습 횟수는 100~20000회입니다.');
 const prior=previous?validatePointsModel(previous):null,offset=prior?.episodes??0;if(offset+episodes>20000)throw Error('누적 학습은 20000회까지 가능합니다.');
 const random=rng(seed+offset),q=prior?Float64Array.from(prior.q):new Float64Array(tableSize),before=prior?.before??evaluate(q),history=prior?[...prior.history]:[];
 let best=prior;
 const interval=Math.max(100,Math.floor(episodes/10));
 for(let n=1;n<=episodes;n++){
  let left=ROUNDS,diff=0,points=2;
  const epsilon=Math.max(.08,.65*(1-n/episodes));
  while(left){
   const a=random()<epsilon?Math.floor(random()*(Math.min(2,points)+1)):greedy(q,left,diff,points);
   const next=transition(left,diff,points,a,random),i=index(left,diff,points,a);
   const future=next.left?q[index(next.left,next.diff,next.points,greedy(q,next.left,next.diff,next.points))]:0;
   q[i]+=.10*(next.reward+.97*future-q[i]);
   ({left,diff,points}=next);
  }
  if(n%100===0||n===episodes){const after=evaluate(q);if(n%interval===0||n===episodes){history.push({episode:offset+n,...after});if(history.length>201)history.shift();}const checkpoint={version:1,kind:'abstract-points-strategy',episodes:offset+n,q:Array.from(q),before,after,history:[...history.filter(h=>h.episode<offset+n),{episode:offset+n,...after}].slice(-201)};if(!best||after.wins+.5*after.ties>best.after.wins+.5*best.after.ties)best=checkpoint;onCheckpoint({latest:checkpoint,best});}
 }
 return {version:1,kind:'abstract-points-strategy',episodes:offset+episodes,q:Array.from(q),before,after:evaluate(q),history};
}
export function createPointsPolicy(model){
 const m=validatePointsModel(model);
 return input=>{const {remaining,scoreDifference,points}=normalizePointsState(input);return greedy(m.q,remaining,scoreDifference,points);};
}
export function choosePointsStrategy(model,input){
 if(!model||model.kind!=='abstract-points-strategy'||model.version!==1||!Array.isArray(model.q)||model.q.length!==tableSize||!model.q.every(Number.isFinite))throw Error('올바른 전략 모델이 아닙니다.');
 const {remaining,scoreDifference,points}=normalizePointsState(input);
 const a=greedy(model.q,remaining,scoreDifference,points);
 return {action:a,label:STRATEGY_ACTIONS[a],cost:a,values:STRATEGY_ACTIONS.slice(0,Math.min(2,points)+1).map((label,a)=>({label,value:model.q[index(remaining,scoreDifference,points,a)]}))};
}

export function validatePointsModel(m){
 const score=r=>r&&r.episodes===1000&&['wins','ties','losses'].every(k=>Number.isInteger(r[k])&&r[k]>=0&&r[k]<=1000)&&r.wins+r.ties+r.losses===1000&&Number.isFinite(r.meanDifference)&&Math.abs(r.meanDifference)<=8;
 if(!m||m.version!==1||m.kind!=='abstract-points-strategy'||!Number.isInteger(m.episodes)||m.episodes<100||m.episodes>20000||!Array.isArray(m.q)||m.q.length!==tableSize||!Array.from(m.q).every(v=>Number.isFinite(v)&&Math.abs(v)<=1.01)||!score(m.before)||!score(m.after)||!Array.isArray(m.history)||m.history.length<1||m.history.length>201)throw Error('잘못된 가상 전략 모델');
 let last=0;for(const h of m.history){if(!score(h)||!Number.isInteger(h.episode)||h.episode<=last||h.episode>m.episodes)throw Error('잘못된 학습 기록');last=h.episode;}if(last!==m.episodes)throw Error('학습 기록 불일치');
 const clean=r=>({episodes:r.episodes,wins:r.wins,ties:r.ties,losses:r.losses,meanDifference:r.meanDifference});return {version:1,kind:m.kind,episodes:m.episodes,q:[...m.q],before:clean(m.before),after:clean(m.after),history:m.history.map(h=>({episode:h.episode,...clean(h)}))};
}
