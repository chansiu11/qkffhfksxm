import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePointsState,describePointsState,pointsStateFromScores,formatPointsState} from '../ai/ai-points-state.mjs';
test('valid state and display',()=>{const s=describePointsState({remaining:3,scoreDifference:1,points:2});assert.equal(s.ownScore,3);assert.equal(s.otherScore,2);assert.equal(s.played,5);assert.equal(s.progress,5/8);assert.match(formatPointsState(s),/3 : 2/);});
test('reject impossible parity and invalid numeric fields',()=>{for(const input of [{remaining:4,scoreDifference:1,points:2},{remaining:8,scoreDifference:2,points:2},{remaining:0,scoreDifference:0,points:2},{remaining:4,scoreDifference:0,points:5},{remaining:4,scoreDifference:0,points:NaN}])assert.throws(()=>normalizePointsState(input));});
test('score totals round-trip',()=>{for(let a=0;a<8;a++)for(let b=0;b<8-a;b++){const s=pointsStateFromScores({ownScore:a,otherScore:b,points:2});assert.equal(s.ownScore,a);assert.equal(s.otherScore,b);assert.equal(s.remaining,8-a-b);}assert.throws(()=>pointsStateFromScores({ownScore:4,otherScore:4,points:2}));});
