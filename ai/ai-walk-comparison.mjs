import {validateWalkModel} from './ai-model-store.mjs';
// Standalone educational curve comparison, not a gameplay control policy.
export function sampleWalkCurve(model,count=51){
 const m=validateWalkModel(model);
 if(!Number.isInteger(count)||count<2||count>201)throw Error('invalid sample count');
 return Array.from({length:count},(_,i)=>{
  const x=i/(count-1);let a=[x];
  for(let l=0;l<3;l++)a=m.weights[l].map((row,j)=>{const z=row.reduce((v,w,k)=>v+w*a[k],m.biases[l][j]);return l===2?z:Math.tanh(z);});
  return {x,target:x*x*(3-2*x),prediction:a[0]};
 });
}
export function drawWalkComparison(canvas,model){
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const w=canvas.width,h=canvas.height;
 ctx.fillStyle='#0b131d';ctx.fillRect(0,0,w,h);
 ctx.font='12px sans-serif';ctx.fillStyle='#b7c5cf';ctx.fillText('정규화 속도',6,13);ctx.fillText('진행도',w-47,h-4);
 if(!model)return;
 const points=sampleWalkCurve(model);
 const low=Math.min(0,...points.map(p=>p.prediction)),high=Math.max(1,...points.map(p=>p.prediction)),range=high-low;
 const line=(key,color)=>{ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();points.forEach((p,i)=>{const x=24+p.x*(w-48),y=h-20-(p[key]-low)/range*(h-44);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();};
 line('target','#aebdc8');line('prediction','#38e2c7');ctx.fillStyle='#aebdc8';ctx.fillText('목표',w-110,13);ctx.fillStyle='#38e2c7';ctx.fillText('예측',w-62,13);
}
