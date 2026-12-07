import {normalizePointsState,POINTS_CAPACITY} from './ai-points-state.mjs';
import {pointsSuccessProbability} from './ai-points-rules.mjs';
import {createPointsPolicy} from './ai-points-strategy.mjs';
// Exact finite-horizon probabilities for this independent synthetic points contest.
// Does not consume actual matches, players or game state.
export function evaluatePointsPolicy(input,policy){
 const start=normalizePointsState(input),memo=new Map();
 function visit(remaining,diff,points){
  if(remaining===0)return {win:diff>0?1:0,tie:diff===0?1:0,loss:diff<0?1:0,meanDifference:diff};
  const key=remaining+':'+diff+':'+points;
  if(memo.has(key))return memo.get(key);
  const a=policy({remaining,scoreDifference:diff,points});
  if(!Number.isInteger(a)||a<0||a>Math.min(2,points))throw Error('invalid abstract policy');
  const p=pointsSuccessProbability(a),nextPoints=Math.min(POINTS_CAPACITY,points-a+1);
  const yes=visit(remaining-1,diff+1,nextPoints),no=visit(remaining-1,diff-1,nextPoints);
  const result=Object.fromEntries(['win','tie','loss','meanDifference'].map(k=>[k,p*yes[k]+(1-p)*no[k]]));memo.set(key,result);return result;
 }
 return visit(start.remaining,start.scoreDifference,start.points);
}
export function comparePointsPolicies(model,input){
 const learned=createPointsPolicy(model);
 return [
  {label:'학습 정책',...evaluatePointsPolicy(input,learned)},
  {label:'항상 절약',...evaluatePointsPolicy(input,()=>0)},
  {label:'항상 균형',...evaluatePointsPolicy(input,s=>Math.min(1,s.points))}
 ];
}
export function formatPolicyComparison(rows){
 const pct=n=>(n*100).toFixed(1)+'%';
 return rows.map(r=>r.label+' · 승 '+pct(r.win)+' / 무 '+pct(r.tie)+' / 패 '+pct(r.loss)+' · 평균 점수 차 '+r.meanDifference.toFixed(2)).join('\n');
}
