import physics from '../movement-physics.js';
import {runGardenValidation} from '../ai/ai-garden-validation.mjs';
const result=runGardenValidation({physics});
console.table(result.rows.map(r=>({profile:r.profile,count:r.count,passed:r.passed,outOfBounds:r.outOfBounds,spacingViolations:r.spacingViolations,maxStepDistance:r.maxStepDistance.toFixed(4),walkPercent:(100*r.walkingSamples/(r.count*r.steps)).toFixed(1),completed:r.completed,blocked:r.blocked,yielded:r.yielded})));
console.log('Passed '+result.passed+'/'+result.cases+' synthetic cases');
if(result.passed!==result.cases)process.exitCode=1;
