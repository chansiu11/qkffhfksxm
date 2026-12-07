// Rate limit delivery of educational progress and checkpoint messages.
// Training computations and final model selection are unchanged.
export function createTrainingMessageGate({post,now=()=>performance.now(),progressMs=100,checkpointMs=1000}={}){
 if(typeof post!=='function'||typeof now!=='function'||![progressMs,checkpointMs].every(n=>Number.isFinite(n)&&n>=0))throw Error('invalid message gate');
 let lastProgress=-Infinity,lastCheckpoint=-Infinity,closed=false;
 return {
 progress(message){if(closed)return false;const t=now();if(t-lastProgress<progressMs)return false;lastProgress=t;post(message);return true;},
 checkpoint(message){if(closed)return false;const t=now();if(t-lastCheckpoint<checkpointMs)return false;lastCheckpoint=t;post(message);return true;},
 finish(message){if(closed)return false;closed=true;post(message);return true;}
 };
}
