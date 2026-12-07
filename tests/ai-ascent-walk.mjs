// Run from a complete repository checkout: node tests/ai-ascent-walk.mjs
import assert from 'node:assert/strict';
import {loadAscentGeometry} from '../server/ascent-geometry.js';
import legacy from '../config.js';
import physics from '../movement-physics.js';
import {withAscentGeometry} from '../ascent-room-ground.mjs';
import {buildNavigation,findPath} from '../ai/ai-pathfinding.mjs';
import {createWalker} from '../ai/ai-movement.mjs';
const mesh=await loadAscentGeometry(),ground=withAscentGeometry(legacy,mesh);
const spawn=ground.spawnPoint('ascent','attack',0);
assert.ok(spawn,'valid model spawn');
const [x,z,y]=spawn,position={x,y,z};
// Bounded local test near spawn; not a full-map bake.
const graph=buildNavigation({mesh,seeds:[position],bounds:{minX:x-5,maxX:x+5,minZ:z-5,maxZ:z+5},spacing:.5,maxNodes:1500});
assert.ok(graph.nodes.length>5,'walkable nodes near spawn');
assert.equal(graph.truncated,false);
const start=graph.nodes[0];
const sorted=[...graph.nodes].sort((a,b)=>Math.hypot(b.x-start.x,b.z-start.z)-Math.hypot(a.x-start.x,a.z-start.z));
let path;
for(const goal of sorted){path=findPath(graph,start.id,goal.id);if(path?.length>3)break;}
assert.ok(path?.length>3,'connected path');
const walker=createWalker({position:{x:start.x,y:start.y,z:start.z},physics});
walker.setPath(path);
for(let i=0;i<4000&&walker.state.status==='walking';i++)walker.tick(.02,mesh);
assert.equal(walker.state.status,'arrived');
console.log('Ascent local navigation and walk passed; nodes:',graph.nodes.length);
