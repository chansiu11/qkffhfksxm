// Lifecycle bookkeeping for ambient, non-combat mannequins.
const resting=['waiting','resting','blocked','yielding','no-route'];
const allowed={waiting:['walking','no-route'],walking:['resting','blocked','yielding'],resting:['walking','no-route'],blocked:['walking','no-route'],yielding:['walking','no-route'],'no-route':['walking']};
export const AMBIENT_LABELS=Object.freeze({waiting:'대기',walking:'산책',resting:'휴식',blocked:'이동 중단',yielding:'양보', 'no-route':'경로 없음'});
export function createAmbientLifecycle({limit=24}={}){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid lifecycle history limit');
 let state='waiting',since=0,last=0,count=0;
 const events=[{state,timeMs:0}];
 const durations=Object.fromEntries(Object.keys(allowed).map(k=>[k,0]));
 function advance(timeMs){
  if(!Number.isFinite(timeMs)||timeMs<last)throw Error('invalid lifecycle clock');
  durations[state]+=timeMs-last;last=timeMs;
 }
 function transition(next,timeMs){
  if(next!==state&&!allowed[state].includes(next))throw Error('invalid ambient transition');
  advance(timeMs);
  if(next===state)return false;
  state=next;since=timeMs;count++;events.push({state,timeMs});
  if(events.length>limit)events.shift();return true;
 }
 function summary(){
  return {state,mode:resting.includes(state)?'rest':'walk',durationMs:last-since,transitionCount:count};
 }
 function snapshot(){return {...summary(),durationsMs:{...durations},events:events.map(e=>({...e}))};}
 return {advance,transition,summary,snapshot};
}
