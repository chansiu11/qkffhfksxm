import {validateWalkModel} from './ai-model-store.mjs';
// Educational deep learning demo: a 1→8→8→1 neural network learns
// a synthetic smooth walking-speed curve. No player, map or combat data.
export function trainWalkCurve({epochs=120,seed=7,previous=null,onProgress=()=>{}}={}){
 if(!Number.isInteger(epochs)||epochs<1||epochs>500)throw Error('invalid epochs');
 const prior=previous===null?null:validateWalkModel(previous);
 const offset=prior?.history.at(-1).epoch??0;
 if(offset+epochs>500)throw Error('누적 학습은 500회까지 가능합니다.');
 let s=(seed+offset)>>>0;
 const rand=()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};
 const matrix=(rows,cols)=>Array.from({length:rows},()=>Array.from({length:cols},()=> (rand()-.5)*.8));
 const w=prior?.weights??[matrix(8,1),matrix(8,8),matrix(1,8)],b=prior?.biases??[Array(8).fill(0),Array(8).fill(0),[0]];
 const forward=x=>{const a=[[x]];for(let l=0;l<3;l++)a.push(w[l].map((row,i)=>{const z=row.reduce((v,q,j)=>v+q*a[l][j],b[l][i]);return l===2?z:Math.tanh(z);}));return a;};
 const goal=x=>x*x*(3-2*x);
 const samples=Array.from({length:48},(_,i)=>i/47);
 const validation=Array.from({length:24},(_,i)=>(i+.5)/24);
 const loss=()=>validation.reduce((v,x)=>v+(forward(x)[3][0]-goal(x))**2,0)/validation.length;
 const initialLoss=prior?.initialLoss??loss();const history=prior?[...prior.history]:[];
 for(let epoch=1;epoch<=epochs;epoch++){
  const xs=[...samples];for(let i=xs.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[xs[i],xs[j]]=[xs[j],xs[i]];}
  for(const x of xs){
   const a=forward(x);const d=[null,null,[2*(a[3][0]-goal(x))]];
   for(let l=1;l>=0;l--)d[l]=a[l+1].map((v,i)=>(1-v*v)*d[l+1].reduce((sum,q,j)=>sum+q*w[l+1][j][i],0));
   for(let l=0;l<3;l++)for(let i=0;i<w[l].length;i++){for(let j=0;j<w[l][i].length;j++)w[l][i][j]-=.025*d[l][i]*a[l][j];b[l][i]-=.025*d[l][i];}
  }
  if((offset+epoch)%5===0||epoch===epochs){const value=loss();history.push({epoch:offset+epoch,loss:value});if(history.length>101)history.splice(0,history.length-101);onProgress({epoch,epochs,totalEpoch:offset+epoch,loss:value});}
 }
 return {version:1,kind:'synthetic-walk-curve',layers:[1,8,8,1],weights:w,biases:b,initialLoss,finalLoss:loss(),history};
}
