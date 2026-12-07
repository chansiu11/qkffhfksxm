import {repeatPointsStudy} from './ai-points-repeat.mjs';
import {trainPointsStrategy} from './ai-points-strategy.mjs';
import {createTrainingMessageGate} from './ai-training-message-gate.mjs';
// All work remains in the synthetic points worker, not the game update loop.
export function handlePointsTraining(data,post,now=()=>performance.now()){
 if(!['repeat','train'].includes(data?.type))return;
 const gate=createTrainingMessageGate({post,now});
 try{
  if(data.type==='repeat'){
   const result=repeatPointsStudy({episodes:data.episodes,runs:data.runs,onProgress:p=>gate.progress({type:'repeat-progress',...p})});
   gate.finish({type:'done',...result});
  }else{
   let best;
   const model=trainPointsStrategy({episodes:data.episodes,seed:data.seed??17,previous:data.previous??null,onCheckpoint:c=>{
    best=c.best;
    gate.progress({type:'training-progress',completed:c.latest.episodes});
    gate.checkpoint({type:'checkpoint',...c});
   }});
   gate.finish({type:'done',model,best});
  }
 }catch(e){gate.finish({type:'error',message:e.message});}
}
if(typeof self!=='undefined'&&typeof document==='undefined'&&typeof self.postMessage==='function')self.onmessage=({data})=>handlePointsTraining(data,m=>self.postMessage(m));
