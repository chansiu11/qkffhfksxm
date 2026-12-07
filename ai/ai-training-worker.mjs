import {trainWalkCurve} from './ai-learning.mjs';
// The worker only trains the educational synthetic scalar curve.
export function handleTrainingMessage(data,post){
 if(data?.type!=='train')return;
 try{let summary;const model=trainWalkCurve({epochs:data.epochs,seed:data.seed??7,previous:data.previous??null,onProgress:value=>post({type:'progress',...value}),onSummary:value=>{summary=value;},onCheckpoint:value=>post({type:'checkpoint',...value})});post({type:'done',model,summary});}catch(e){post({type:'error',message:e.message});}
}
if(typeof self!=='undefined'&&typeof self.postMessage==='function'&&typeof document==='undefined')self.onmessage=({data})=>handleTrainingMessage(data,value=>self.postMessage(value));
