import test from 'node:test';
import assert from 'node:assert/strict';
import {createVisualWalkRate} from '../ai/ai-visual-pace.mjs';
const model={version:1,kind:'synthetic-walk-curve',layers:[1,8,8,1],weights:[Array.from({length:8},()=>[0]),Array.from({length:8},()=>Array(8).fill(0)),[Array(8).fill(0)]],biases:[Array(8).fill(0),Array(8).fill(0),[.9]],initialLoss:1,finalLoss:.2,history:[{epoch:1,loss:.2}]};
test('no model or invalid model preserves visual rate',()=>{
 const f=createVisualWalkRate({readText:()=>null,now:()=>0});assert.equal(f(.6),.6);
 const g=createVisualWalkRate({readText:()=>'{',now:()=>0});assert.equal(g(.6),.6);
});
test('saved model adjusts cosmetic walk rate only within bound',()=>{
 const f=createVisualWalkRate({readText:()=>JSON.stringify(model),now:()=>0});
 assert.ok(f(.6)>.6);assert.ok(f(.6)<=.68);assert.equal(f(1.2),1.2);assert.equal(f(0),0);
});
test('local storage refresh reverts after deletion',()=>{
 let time=0,value=JSON.stringify(model);const f=createVisualWalkRate({readText:()=>value,now:()=>time});
 assert.ok(f(.6)>.6);value=null;time=1001;assert.equal(f(.6),.6);
});
