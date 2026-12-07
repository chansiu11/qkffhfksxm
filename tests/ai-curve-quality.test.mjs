import test from 'node:test';
import assert from 'node:assert/strict';
import {trainWalkCurve} from '../ai/ai-learning.mjs';
import {evaluateCurveQuality,compareStoredCurves,formatCurveQuality} from '../ai/ai-curve-quality.mjs';
test('quality report is finite, read-only and compares against linear baseline',()=>{const m=trainWalkCurve({epochs:30});const before=JSON.stringify(m),r=evaluateCurveQuality(m);assert.equal(r.epochs,30);assert.ok(Number.isFinite(r.mse)&&r.mse>=0);assert.ok(r.maxError>=Math.sqrt(r.mse));assert.ok(r.baseline>0);assert.equal(r.betterThanLinear,r.mse<r.baseline);assert.equal(JSON.stringify(m),before);});
test('quality report handles missing and invalid models',()=>{const rows=compareStoredCurves({getItem:k=>k.includes('best')?'{}':null});assert.match(formatCurveQuality(rows),/최신: 저장 모델 없음/);assert.match(formatCurveQuality(rows),/최고: 모델 검증 실패/);});
