import test from 'node:test';
import assert from 'node:assert/strict';
import {createGardenTrace} from '../ai/ai-garden-trace.mjs';
import {createGardenReport,gardenReportCsv} from '../ai/ai-garden-report.mjs';
test('exports only synthetic trace fields and retains chronological transitions',()=>{
 const t=createGardenTrace();t.observe('a',{mode:'walk',position:{x:5,y:0,z:2}},0);t.observe('a',{mode:'rest',diagnostics:{reason:'yield'}},2);t.observe('a',{mode:'rest',diagnostics:{reason:'yield'}},3);
 const r=createGardenReport(t,['a'],3);
 assert.deepEqual(r.mannequins,[{number:1,state:'yield',walkSeconds:2,restSeconds:1,recentTransitions:[{state:'walk',seconds:0},{state:'yield',seconds:2}]}]);
 assert.equal(gardenReportCsv(r),'npc,state,walk_seconds,rest_seconds,recent_transition_count\r\n1,yield,2.000,1.000,2\r\n');
});
test('empty and reset traces export safely',()=>{
 const t=createGardenTrace();t.observe('a',{mode:'walk'},0);t.clear();
 const r=createGardenReport(t,['a'],0);assert.equal(r.mannequins.length,0);assert.equal(gardenReportCsv(r).trim(),'npc,state,walk_seconds,rest_seconds,recent_transition_count');
});
test('report cannot change internal trace',()=>{
 const t=createGardenTrace();t.observe('a',{mode:'walk'},0);
 const r=createGardenReport(t,['a'],0);r.mannequins[0].recentTransitions[0].state='bad';assert.equal(t.read('a').events[0].label,'walk');
});
