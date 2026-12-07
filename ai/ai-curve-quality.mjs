import {sampleWalkCurve} from './ai-walk-comparison.mjs';
import {validateWalkModel} from './ai-model-store.mjs';
// Read-only quality report for a synthetic scalar curve. No match data.
export function evaluateCurveQuality(model){
 const m=validateWalkModel(model),samples=sampleWalkCurve(m,201);
 const squared=samples.map(s=>(s.prediction-s.target)**2);
 const mse=squared.reduce((a,b)=>a+b,0)/samples.length;
 const maxError=Math.sqrt(Math.max(...squared));
 const baseline=samples.reduce((a,s)=>a+(s.x-s.target)**2,0)/samples.length;
 return {epochs:m.history.at(-1).epoch,mse,maxError,baseline,betterThanLinear:mse<baseline};
}
export function compareStoredCurves(storage){
 const slots=[['최신','ambient-walk-curve-v1'],['최고','ambient-walk-curve-best-v1']];
 return slots.map(([label,key])=>{
  try{const raw=storage.getItem(key);return {label,result:raw?evaluateCurveQuality(JSON.parse(raw)):null};}
  catch{return {label,result:null,error:true};}
 });
}
export function formatCurveQuality(rows){
 return rows.map(({label,result:r,error})=>label+': '+(error?'모델 검증 실패':!r?'저장 모델 없음':r.epochs+'회 · 평균 제곱 오차 '+r.mse.toFixed(8)+' · 최대 절대 오차 '+r.maxError.toFixed(6)+' · 선형 기준 대비 '+(r.betterThanLinear?'개선':'개선되지 않음'))).join('\n');
}
