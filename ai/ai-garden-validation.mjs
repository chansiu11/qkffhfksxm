import {runGardenBenchmark} from './ai-garden-benchmark.mjs';
// Read-only validation of isolated flat synthetic garden mannequins.
// No live match, real map, player or network input.
export function runGardenValidation({physics,counts=[1,3,6,9,12],profiles=['natural','calm','curious','steady','mixed'],steps=1500,now}={}){
 if(!Array.isArray(counts)||!counts.length||counts.length>5||new Set(counts).size!==counts.length||!counts.every(n=>[1,3,6,9,12].includes(n))||!Array.isArray(profiles)||!profiles.length||profiles.length>5||new Set(profiles).size!==profiles.length||!profiles.every(p=>['natural','calm','curious','steady','mixed'].includes(p))||!Number.isInteger(steps)||steps<1||steps>3000)throw Error('invalid validation matrix');
 const rows=[];
 for(const profile of profiles)for(const count of counts){
  const r=runGardenBenchmark({physics,count,profile,steps,spread:true,stagger:240,...(now?{now}:{})});
  const checks={bounds:r.outOfBounds===0,separation:r.spacingViolations===0,stepDistance:Number.isFinite(r.maxStepDistance)&&r.maxStepDistance<.1,sampleCount:r.walkingSamples+r.restingSamples===count*steps};
  rows.push({...r,checks,passed:Object.values(checks).every(Boolean)});
 }
 return {version:1,kind:'synthetic-garden-validation',cases:rows.length,passed:rows.filter(r=>r.passed).length,rows};
}
