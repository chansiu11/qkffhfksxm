// Plot training loss for the educational walk-curve demonstration.
export function lossPoints(history,width=480,height=160){
 const data=history.filter(p=>Number.isFinite(p.epoch)&&p.epoch>=0&&Number.isFinite(p.loss)&&p.loss>=0);
 if(!data.length)return [];
 const maxEpoch=Math.max(1,...data.map(p=>p.epoch)),maxLoss=Math.max(1e-9,...data.map(p=>p.loss));
 return data.map(p=>[24+p.epoch/maxEpoch*(width-48),height-20-p.loss/maxLoss*(height-40)]);
}
export function drawLoss(canvas,history){
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const w=canvas.width,h=canvas.height,points=lossPoints(history,w,h);
 ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b131d';ctx.fillRect(0,0,w,h);
 ctx.strokeStyle='#617381';ctx.beginPath();ctx.moveTo(24,20);ctx.lineTo(24,h-20);ctx.lineTo(w-24,h-20);ctx.stroke();
 ctx.fillStyle='#aebdc8';ctx.font='12px sans-serif';ctx.fillText('오차',4,14);ctx.fillText('반복',w-32,h-4);
 if(!points.length)return;
 ctx.strokeStyle='#38e2c7';ctx.lineWidth=2;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
 ctx.fillStyle='#38e2c7';for(const [x,y] of [points[0],points.at(-1)]){ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();}
}
