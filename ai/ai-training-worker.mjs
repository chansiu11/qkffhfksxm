import {trainWalkCurve} from './ai-learning.mjs';
self.onmessage=({data})=>{if(data?.type!=='train')return;try{const model=trainWalkCurve({epochs:data.epochs,previous:data.previous??null,onProgress:value=>self.postMessage({type:'progress',...value})});self.postMessage({type:'done',model});}catch(e){self.postMessage({type:'error',message:e.message});}};
