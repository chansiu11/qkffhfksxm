import physics from '../movement-physics.js';
import {runGardenBenchmark} from '../ai/ai-garden-benchmark.mjs';
console.table([1,3,6,9,12].map(count=>runGardenBenchmark({physics,count})));
