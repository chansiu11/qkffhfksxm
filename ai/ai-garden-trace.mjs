// Read-only visual diagnostics for the standalone garden mannequins.
export function createGardenTrace({limit=48}={}){
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('invalid trace limit');
 const records=new Map();
 function observe(id,snapshot,time){
  if(!Number.isFinite(time)||time<0||!snapshot)return;
  const mode=snapshot.mode==='walk'?'walk':'rest';
  const d=snapshot.diagnostics||{};
  const reason=mode==='walk'?'walk':(['initial','arrived','blocked','yield'].includes(d.reason)?d.reason:'rest');
  const label=mode==='walk'?'walk':reason;
  let r=records.get(id);
  if(!r){r={label,since:time,last:time,events:[{label,time}],seconds:{walk:0,rest:0}};records.set(id,r);return;}
  if(time<r.last)return;
  r.seconds[r.label==='walk'?'walk':'rest']+=time-r.last;r.last=time;
  if(r.label!==label){r.label=label;r.since=time;r.events.push({label,time});if(r.events.length>limit)r.events.shift();}
 }
 function read(id){const r=records.get(id);if(!r)return null;return {label:r.label,duration:r.last-r.since,seconds:{...r.seconds},events:r.events.map(e=>({...e}))};}
 function clear(){records.clear();}
 return {observe,read,clear};
}
