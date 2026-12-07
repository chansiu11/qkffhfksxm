// Standalone animation study. This only changes a drawing's visual pose.
export function createCurveStudy(points){
 if(!Array.isArray(points)||points.length<2||points.length>201||!Array.from(points).every(p=>p&&Number.isFinite(p.prediction)))throw Error('invalid curve');
 const values=points.map(p=>Math.max(0,Math.min(1,p.prediction)));
 return function sample(t){
  const x=Math.max(0,Math.min(1,Number.isFinite(t)?t:0)),i=x*(values.length-1),a=Math.floor(i),b=Math.min(a+1,values.length-1);
  return {reference:x*x*(3-2*x),learned:values[a]+(values[b]-values[a])*(i-a)};
 };
}
export function createFrameMeter(cap=120){
 if(!Number.isInteger(cap)||cap<2||cap>600)throw Error('invalid sample window');
 let entries=[];
 function add(interval,work){if(Number.isFinite(interval)&&interval>0&&Number.isFinite(work)&&work>=0){entries.push({interval,work});if(entries.length>cap)entries.shift();}}
 function read(){
  if(!entries.length)return {fps:0,frameMs:0,workMs:0,samples:0};
  const n=entries.length,frameMs=entries.reduce((s,p)=>s+p.interval,0)/n;
  return {fps:1000/frameMs,frameMs,workMs:entries.reduce((s,p)=>s+p.work,0)/n,samples:n};
 }
 return {add,read,clear:()=>{entries=[];}};
}
