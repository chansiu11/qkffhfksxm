// Educational reinforcement learning in a fictional abstract points contest.
// No game objects, combat actions, player data, movement or match APIs.
const ROUNDS=8, MAX_POINTS=4, DIFFS=17, ACTIONS=3;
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
 const won=random()<(.25+.22*a);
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
export function trainPointsStrategy({episodes=6000,seed=17}={}){
 if(!Number.isInteger(episodes)||episodes<100||episodes>20000)throw Error('학습 횟수는 100~20000회입니다.');
 const random=rng(seed),q=new Float64Array(tableSize),before=evaluate(q),history=[];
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
  if(n%interval===0||n===episodes)history.push({episode:n,...evaluate(q)});
 }
 return {version:1,kind:'abstract-points-strategy',episodes,q:Array.from(q),before,after:evaluate(q),history};
}
export function choosePointsStrategy(model,{remaining,scoreDifference,points}){
 if(!model||model.kind!=='abstract-points-strategy'||model.version!==1||!Array.isArray(model.q)||model.q.length!==tableSize||!model.q.every(Number.isFinite))throw Error('올바른 전략 모델이 아닙니다.');
 if(!Number.isInteger(remaining)||remaining<1||remaining>8||!Number.isInteger(scoreDifference)||Math.abs(scoreDifference)>8-remaining||!Number.isInteger(points)||points<0||points>MAX_POINTS)throw Error('가상 경기 상황이 올바르지 않습니다.');
 const a=greedy(model.q,remaining,scoreDifference,points);
 return {action:a,label:STRATEGY_ACTIONS[a],cost:a,values:STRATEGY_ACTIONS.slice(0,Math.min(2,points)+1).map((label,a)=>({label,value:model.q[index(remaining,scoreDifference,points,a)]}))};
}
