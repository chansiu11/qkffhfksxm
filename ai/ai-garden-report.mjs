// Local, synthetic garden diagnostics; no map coordinates or player information.
export function createGardenReport(trace,ids,elapsed){
 if(!Array.isArray(ids)||ids.length>12||!Number.isFinite(elapsed)||elapsed<0)throw Error('invalid garden report');
 const mannequins=ids.map((id,i)=>{
  const r=trace.read(id);
  if(!r)return null;
  return {number:i+1,state:r.label,walkSeconds:r.seconds.walk,restSeconds:r.seconds.rest,recentTransitions:r.events.map(e=>({state:e.label,seconds:e.time}))};
 }).filter(Boolean);
 return {version:1,kind:'synthetic-garden-diagnostics',simulatedSeconds:elapsed,sampling:'render-frame',mannequins};
}
export function gardenReportCsv(report){
 const header='npc,state,walk_seconds,rest_seconds,recent_transition_count';
 return [header,...report.mannequins.map(n=>[n.number,n.state,n.walkSeconds.toFixed(3),n.restSeconds.toFixed(3),n.recentTransitions.length].join(','))].join('\r\n')+'\r\n';
}
