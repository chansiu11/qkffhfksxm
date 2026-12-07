import test from 'node:test';
import assert from 'node:assert/strict';
import {personalSpaceMesh} from '../ai/ai-personal-space.mjs';
const p=(x,z=0,y=0)=>({x,y,z});
const flat={surfaceBelow:()=>0,move:(a,b)=>({position:b})};
test('personal space rejects crossing and allows separation',()=>{
 const mesh=personalSpaceMesh(flat,[p(1)]);
 assert.equal(mesh.move(p(0),p(2)).personalSpace,true);
 assert.equal(mesh.move(p(.5),p(0)).wall,undefined);
 assert.equal(mesh.move(p(.5),p(.6)).personalSpace,true);
});
test('different floors do not block',()=>{const mesh=personalSpaceMesh(flat,[p(1,0,3)]);assert.equal(mesh.move(p(0),p(2)).wall,undefined);});
test('geometry collisions are preserved',()=>{const original={wall:true,position:p(0)};const mesh=personalSpaceMesh({...flat,move:()=>original},[]);assert.equal(mesh.move(p(0),p(2)),original);});
