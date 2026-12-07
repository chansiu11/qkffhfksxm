import physics from '../movement-physics.js';
import {runGardenBenchmark} from '../ai/ai-garden-benchmark.mjs';
console.table([1,3,6,9,12].flatMap(count=>[
 {layout:'baseline',...runGardenBenchmark({physics,count})},
 {layout:'spread/stagger',...runGardenBenchmark({physics,count,spread:true,stagger:240})}
]));
