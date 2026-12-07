import {test} from 'node:test';
import * as api from '../ai/ai-pathfinding.mjs';
function runTests(api){
  const {buildNavigation,findPath}=api;
  const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
  const bounds={minX:0,maxX:3,minZ:0,maxZ:2};
  const makeMesh=(floor,wall=()=>false)=>({surfaceBelow(x,z,top,bottom){const y=floor(x,z);return y>=bottom&&y<=top?y:NaN;},move(a,b){return wall(a,b)?{wall:true,position:a}:{position:{x:b.x,y:b.y,z:b.z}};}});
  const seed={x:0,y:.035,z:0};
  const flat=buildNavigation({mesh:makeMesh(()=>0),seeds:[seed],bounds});
  assert(flat.nodes.length===35,'flat grid');
  assert(findPath(flat,0,flat.nodes.length-1)?.length>1,'A* path');
  assert(findPath(flat,0,999)===null,'invalid target');
  const gap=buildNavigation({mesh:makeMesh(x=>x>.9&&x<1.6?NaN:0),seeds:[seed],bounds});
  assert(gap.nodes.every(n=>n.x<=.5),'no crossing gap');
  const wall=buildNavigation({mesh:makeMesh(()=>0,(a,b)=>(a.x<1.25&&b.x>=1.25)||(b.x<1.25&&a.x>=1.25)),seeds:[seed],bounds});
  assert(wall.nodes.every(n=>n.x<=1),'no crossing wall');
  const step=buildNavigation({mesh:makeMesh(x=>x>=1?.2:0),seeds:[seed],bounds});
  assert(step.nodes.some(n=>n.x===3&&Math.abs(n.y-.235)<.001),'small step reachable');
  const cliff=buildNavigation({mesh:makeMesh(x=>x>=1?1:0),seeds:[seed],bounds});
  assert(cliff.nodes.every(n=>n.x<1),'large step blocked');
  const limit=buildNavigation({mesh:makeMesh(()=>0),seeds:[seed],bounds,maxNodes:3});
  assert(limit.truncated&&limit.nodes.length===3,'bounded build');
  const islands=buildNavigation({mesh:makeMesh(x=>x>.9&&x<1.6?NaN:0),seeds:[seed,{x:3,y:.035,z:0}],bounds});
  const far=islands.nodes.find(n=>n.x===3);
  assert(far&&findPath(islands,0,far.id)===null,'disconnected regions');
  return '9 assertions passed';
}
test('NPC navigation: synthetic geometry',()=>runTests(api));
