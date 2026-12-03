import {limitHavenStep} from './haven-walk-area.mjs';
// Runtime for the optimized Ascent glTF geometry.
export function createAscentMeshWorld(T, model, { radius = .32, height = 1.72, offset = [0, 0, 0], render = true, map } = {}) {
const v = (x, y, z) => new T.Vector3(x, y, z);
const box = () => new T.Box3();
function build(items) {
  const bounds = box();
  for (const item of items) bounds.union(item.bounds);
  if (items.length <= 12) return { bounds, items };
  const size = bounds.getSize(v());
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  items.sort((a, b) => a.center[axis] - b.center[axis]);
  const middle = items.length >> 1;
  return { bounds, children: [build(items.slice(0, middle)), build(items.slice(middle))] };
}
function visit(node, bounds, accept) {
  if (!node.bounds.intersectsBox(bounds)) return;
  if (node.items) {
    for (const item of node.items) if (item.bounds.intersectsBox(bounds)) accept(item);
  } else {
    for (const child of node.children) visit(child, bounds, accept);
  }
}
const geometryTrees = new WeakMap();
const triangle = new T.Triangle();
function readTriangle(geometry, offset, target) {
  const positions = geometry.attributes.position;
  const index = geometry.index;
  const vertex = i => index ? index.getX(i) : i;
  target.a.fromBufferAttribute(positions, vertex(offset));
  target.b.fromBufferAttribute(positions, vertex(offset + 1));
  target.c.fromBufferAttribute(positions, vertex(offset + 2));
}
function geometryTree(geometry) {
  if (geometryTrees.has(geometry)) return geometryTrees.get(geometry);
  const count = geometry.index?.count ?? geometry.attributes.position.count;
  const entries = [];
  const tri = new T.Triangle();
  for (let offset = 0; offset + 2 < count; offset += 3) {
    readTriangle(geometry, offset, tri);
    const bounds = box().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
    entries.push({ offset, bounds, center: bounds.getCenter(v()) });
  }
  const tree = build(entries);
  geometryTrees.set(geometry, tree);
  return tree;
}
const wiringMesh = /^(?:AScaffold_0_Wiring|oasis_electrical_wire|SwitchRoom_0_Wire|Wire_|wireShape)/i;
// Match named prop families, never generic floor, stone, tile or wall meshes.
const floorProps = /^(?:Puddle_|Bomb_Site_Outline|Rug_(?:FloorRectangle|Draped|Large|RubberMat)|Papers?_Ground|Paper_AssortedPictures|Plant_(?:Grass|GroundLeaves|Bush[AB]|CornerA|WallFillerA)|Grass_Small|Flower_Orange|Foliage_(?:Flowers|Shrubbery|SmallBush)|Rocks_(?:GroundAlpha|MediumChunk[AB])|TrashBag_LargeGround|Wires_CableCover|Decal_Card|BombsiteB_PlatformDecal)/i;
const looseDebris = /^(?:A?Rubble_(?:BrokenTiles|Brick[AB](?:$|[0-9_.-])|ConcreteDebris|ConcreteSml|RoofDebris|StoneTile)|Floor_TowerDebris|Gravel_.*Pebbles|Debris_.*(?:Chip|Fragment)|Rock_BrokenRockChunky)/i;
function isFloorDecoration(mesh,bounds) {
  // GLTFLoader puts multi-material primitives below the named prop node.
  for(let node=mesh;node && node!==model;node=node.parent){
    const name=node.name.replace(/_\d+_/g,'_');
    if(map==='ascent' && /^(?:Rubble_ConcreteDebris|AScaffold_WoodPanelBNoCollision)/i.test(name))return true;
    if(floorProps.test(name))return true;
    if(looseDebris.test(name)&&bounds.max.y-bounds.min.y<=.42)return true;
  }
  return false;
}
const wiringMaterial = /^Wires(?:Dark)?_/i;
function eachTriangle(worldBounds, accept, ignoreWiring = false) {
  visit(world, worldBounds, entry => {
    const localBounds = box().copy(worldBounds).applyMatrix4(entry.inverse);
    const { geometry, matrixWorld, material, name } = entry.mesh;
    if (ignoreWiring && (wiringMesh.test(name) || entry.floorDecoration)) return;
    visit(geometryTree(geometry), localBounds, item => {
      if (ignoreWiring) {
        const group = Array.isArray(material) && geometry.groups.find(({start,count}) =>
          item.offset >= start && item.offset < start + count);
        const part = Array.isArray(material) ? material[group?.materialIndex] : material;
        if (wiringMaterial.test(part?.name ?? '')) return;
      }
      readTriangle(geometry, item.offset, triangle);
      triangle.a.applyMatrix4(matrixWorld);
      triangle.b.applyMatrix4(matrixWorld);
      triangle.c.applyMatrix4(matrixWorld);
      accept(triangle,entry);
    });
  });
}

const start = v(), end = v(), normal = v(), point = v(), near = v(), axisPoint = v();
const hitNormal = v(), delta = v(), planeHit = v();
const vertical = v(0, 1, 0);
let world, sampledDepth;
function capsuleContact(tri,entry) {
  tri.getNormal(normal);
  if (!normal.lengthSq()) return;
  // On the walking surface, resolve shallow plank seams upward. Keep the
  // ordinary side and underside contacts when approaching from below.
  const onDeck=entry.deck && start.y-radius>=entry.bounds.max.y-.14;
  // Closest pair for a vertical segment and triangle: face crossing, endpoint,
  // or triangle edge. Testing both sides also covers thin, reversed faces.
  function candidate(onAxis, onTriangle) {
    delta.subVectors(onAxis, onTriangle);
    const distance = delta.length();
    if (radius - distance <= sampledDepth) return;
    if(onDeck && delta.y>0){
      const lift=onTriangle.y+Math.sqrt(Math.max(0,radius*radius-delta.x*delta.x-delta.z*delta.z))-onAxis.y;
      if(lift>sampledDepth){sampledDepth=lift;hitNormal.copy(vertical);}
      return;
    }
    sampledDepth = radius - distance;
    if (distance > 1e-7) hitNormal.copy(delta).multiplyScalar(1 / distance);
    else {
      hitNormal.copy(normal);
      if (delta.subVectors(start, tri.a).dot(normal) < 0) hitNormal.negate();
    }
  }
  const dy = end.y - start.y;
  if (Math.abs(normal.y) > 1e-8) {
    const along = delta.subVectors(tri.a, start).dot(normal) / normal.y;
    if (along >= 0 && along <= dy) {
      planeHit.copy(start).addScaledVector(vertical, along);
      if (tri.containsPoint(planeHit)) candidate(planeHit, planeHit);
    }
  }
  candidate(start, tri.closestPointToPoint(start, point));
  candidate(end, tri.closestPointToPoint(end, point));
  function edge(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const horizontal = dx * dx + dz * dz;
    if (horizontal > 1e-12) {
      const t = T.MathUtils.clamp(((start.x - a.x) * dx + (start.z - a.z) * dz) / horizontal, 0, 1);
      near.copy(a).lerp(b, t);
    } else {
      near.copy(a);
      near.y = T.MathUtils.clamp(start.y, Math.min(a.y, b.y), Math.max(a.y, b.y));
    }
    axisPoint.set(start.x, T.MathUtils.clamp(near.y, start.y, end.y), start.z);
    candidate(axisPoint, near);
  }
  edge(tri.a, tri.b);
  edge(tri.b, tri.c);
  edge(tri.c, tri.a);
}
function resolve(position) {
  let floor = false, wall = false, ceiling = false, overlap = false;
  const bounds = box();
  for (let i = 0; i < 6; i++) {
    start.copy(position).addScaledVector(vertical, radius);
    end.copy(position).addScaledVector(vertical, height - radius);
    bounds.set(start, end).expandByScalar(radius);
    sampledDepth = 0.0001;
    eachTriangle(bounds, capsuleContact, true);
    if (sampledDepth <= 0.0001) break;
    overlap = true;
    floor ||= hitNormal.y > .55;
    wall ||= Math.abs(hitNormal.y) <= .55;
    ceiling ||= hitNormal.y < -.55;
    position.addScaledVector(hitNormal, sampledDepth + .0002);
  }
  return { floor, wall, ceiling, overlap };
}
function surfaceBelow(x, z, top, bottom) {
  const ray = new T.Ray(v(x, top, z), v(0, -1, 0));
  const bounds = box().set(v(x-.001, bottom, z-.001), v(x+.001, top, z+.001));
  let result = -Infinity;
  eachTriangle(bounds, tri => {
    if (Math.abs(tri.getNormal(normal).y) <= .55) return;
    if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, point) && point.y >= bottom) {
      result = Math.max(result, point.y);
    }
  }, true);
  return result;
}

function renderBatches(entries) {
  const buckets = new Map();
  for (const entry of entries) {
    const {center, mesh} = entry;
    const key = [center.x, center.y, center.z].map(value => Math.floor(value / 18)).join(',');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(mesh);
  }
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { sky: { value: scene.background } },
    vertexShader: `
      attribute vec3 color;
      varying vec3 tint;
      varying vec3 viewPosition;
      void main() {
        tint = color;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        viewPosition = p.xyz;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      uniform vec3 sky;
      varying vec3 tint;
      varying vec3 viewPosition;
      void main() {
        vec3 n = normalize(cross(dFdx(viewPosition), dFdy(viewPosition)));
        vec3 worldUp = vec3(viewMatrix * vec4(0.0, 1.0, 0.0, 0.0));
        float light = 1.0 + 0.32 * max(0.0, dot(worldUp, n));
        float fog = smoothstep(100.0, 185.0, -viewPosition.z);
        gl_FragColor = vec4(mix(pow(tint, vec3(0.62)) * light, sky, fog), 1.0);
        #include <encodings_fragment>
      }
    `,
    extensions: { derivatives: true }
  });
  const group = new T.Group();
  const worldVertex = v();
  for (const meshes of buckets.values()) {
    const vertexCount = meshes.reduce((n, mesh) => n + mesh.geometry.attributes.position.count, 0);
    const triangleElements = meshes.reduce((n, mesh) =>
      n + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count), 0);
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Uint8Array(vertexCount * 3);
    const indices = vertexCount <= 65536 ? new Uint16Array(triangleElements)
      : new Uint32Array(triangleElements);
    let vertexOffset = 0, indexOffset = 0;
    for (const mesh of meshes) {
      const source = mesh.geometry.attributes.position;
      const index = mesh.geometry.index;
      const baseTint = mesh.material.color ?? new T.Color(.42, .40, .37);
      const brightest = Math.max(baseTint.r, baseTint.g, baseTint.b);
      const darkest = Math.min(baseTint.r, baseTint.g, baseTint.b);
      const siteOutline = /^Bomb_Site_Outline/i.test(mesh.name);
      let tint = baseTint;
      if (/^Kingdom_0_LowerPowerUnit_6(?:_|$)/i.test(mesh.name) &&
          mesh.material.name === 'Kingdom_0_M0_LowerPowerUnit_MI_NV') {
        tint = new T.Color(.24, .24, .24);
      } else if (!siteOutline && darkest >= .78 && brightest - darkest < .08) {
        tint = new T.Color(.49, .50, .51);
      }
      for (let i = 0; i < source.count; i++) {
        worldVertex.fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld);
        const offset = (vertexOffset + i) * 3;
        worldVertex.toArray(positions, offset);
        colors[offset] = Math.round(Math.max(.018, Math.min(1, tint.r)) * 255);
        colors[offset + 1] = Math.round(Math.max(.018, Math.min(1, tint.g)) * 255);
        colors[offset + 2] = Math.round(Math.max(.018, Math.min(1, tint.b)) * 255);
      }
      const count = index?.count ?? source.count;
      for (let i = 0; i < count; i++) indices[indexOffset + i] = vertexOffset + (index ? index.getX(i) : i);
      vertexOffset += source.count;
      indexOffset += count;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3, true));
    geometry.setIndex(new T.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    group.add(new T.Mesh(geometry, material));
  }
  return group;
}


model.position.add(v(...offset));
model.updateMatrixWorld(true);
const entries = [];
model.traverseVisible(mesh => {
  if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
  if (/^(shared_SkyDome|Skybox_|ABombsite_0_KingdomDoorRollUp|Vista_|LightBlocker_|Sunray_|SM_Pitt_Water_|SM_Pitt_Dome_Glass)/i.test(mesh.name)) return;
  const { geometry, matrixWorld } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (geometry.boundingBox.isEmpty() || !matrixWorld.determinant()) return;
  const bounds = box().copy(geometry.boundingBox).applyMatrix4(matrixWorld);
  const deck=map==='ascent' && /^AScaffold_\d+_(?:Planks|PlatformBase|FloorRectangle)/i.test(mesh.name)
    && bounds.max.y-bounds.min.y<=.45 && Math.min(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)>.5;
  entries.push({ mesh, bounds, deck, floorDecoration:isFloorDecoration(mesh,bounds), center: bounds.getCenter(v()), inverse: matrixWorld.clone().invert() });
});
if (!entries.length) throw new Error('Ascent has no collision meshes');
world = build(entries);
const scene = { background: new T.Color(0x91a8bb).convertSRGBToLinear() };
// Visit only bounds crossed by the ray, nearest first. A nearby wall can
// eliminate entire branches before their triangle geometry is touched.
function rayEntry(ray, bounds) {
  if (bounds.containsPoint(ray.origin)) return 0;
  return ray.intersectBox(bounds, point) ? point.distanceTo(ray.origin) : Infinity;
}
function visitRay(node, ray, limit, accept) {
  if (rayEntry(ray, node.bounds) > limit()) return;
  if (node.items) {
    for (const item of node.items) {
      if (rayEntry(ray, item.bounds) <= limit()) accept(item);
    }
    return;
  }
  const [a,b] = node.children;
  const first = rayEntry(ray,a.bounds) <= rayEntry(ray,b.bounds) ? a : b;
  visitRay(first,ray,limit,accept);
  visitRay(first === a ? b : a,ray,limit,accept);
}
function hitDistance(origin, direction, limit) {
  const ray = new T.Ray(origin, direction);
  const localRay = new T.Ray();
  let closest = limit;
  visitRay(world,ray,()=>closest,entry=>{
    localRay.copy(ray).applyMatrix4(entry.inverse);
    const localScale = ray.at(1,near).applyMatrix4(entry.inverse).distanceTo(localRay.origin);
    const geometry = entry.mesh.geometry;
    function test(offset) {
      readTriangle(geometry,offset,triangle);
      if (localRay.intersectTriangle(triangle.a,triangle.b,triangle.c,false,point)) {
        closest = Math.min(closest,point.distanceTo(localRay.origin)/localScale);
      }
    }
    const tree = geometryTrees.get(geometry);
    if (tree) visitRay(tree,localRay,()=>closest*localScale,item=>test(item.offset));
    else {
      // Movement builds shared collision trees on demand. Avoid building an
      // entire tree synchronously during the first shot across the map.
      const count = geometry.index?.count ?? geometry.attributes.position.count;
      for (let offset=0;offset+2<count;offset+=3) test(offset);
    }
  });
  return closest;
}
function supportBelow(x, z, top, bottom) {
  let support = surfaceBelow(x, z, top, bottom);
  const reach = radius * .95;
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    support = Math.max(support, surfaceBelow(x + Math.cos(angle)*reach,
      z + Math.sin(angle)*reach, top, bottom));
  }
  return support;
}
// Continue the top edges of Haven's architectural wall faces upward. Start
// at the edge height so ground-level openings and passages remain usable.
const upperWallCells=new Map();
if(map==='haven'){
  const seen=new Set();
  for(const {mesh,bounds} of entries){
    if(!/^(?:Wall_|RockCliff_|Shell_)/i.test(mesh.name)||bounds.max.y-bounds.min.y<1.6)continue;
    const g=mesh.geometry,count=g.index?.count??g.attributes.position.count;
    for(let offset=0;offset+2<count;offset+=3){
      readTriangle(g,offset,triangle);
      for(const vertex of [triangle.a,triangle.b,triangle.c])vertex.applyMatrix4(mesh.matrixWorld);
      if(Math.abs(triangle.getNormal(normal).y)>.2)continue;
      const vertices=[triangle.a,triangle.b,triangle.c].sort((a,b)=>b.y-a.y);
      const [a,b,c]=vertices;
      if(a.y-b.y>.15||b.y-c.y<.4||a.y<bounds.max.y-.3)continue;
      const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
      if(len<.04)continue;
      const key=[a,b].map(p=>[p.x,p.y,p.z].map(n=>Math.round(n*100)).join(',')).sort().join('/');
      if(seen.has(key))continue;
      seen.add(key);
      const edge={x:a.x,z:a.z,y:Math.min(a.y,b.y),dx,dz,len};
      for(let x=Math.floor((Math.min(a.x,b.x)-radius)/4);x<=Math.floor((Math.max(a.x,b.x)+radius)/4);x++)
        for(let z=Math.floor((Math.min(a.z,b.z)-radius)/4);z<=Math.floor((Math.max(a.z,b.z)+radius)/4);z++){
          const cell=x+','+z;
          if(!upperWallCells.has(cell))upperWallCells.set(cell,[]);
          upperWallCells.get(cell).push(edge);
        }
    }
  }
}
function limitUpperWalls(before,next){
  const edges=upperWallCells.get(Math.floor(next.x/4)+','+Math.floor(next.z/4));
  if(!edges)return false;
  let blocked=false;
  for(const edge of edges){
    if(next.y+height<=edge.y)continue;
    const t=T.MathUtils.clamp(((next.x-edge.x)*edge.dx+(next.z-edge.z)*edge.dz)/edge.len,0,1);
    const x=edge.x+t*edge.dx,z=edge.z+t*edge.dz;
    const dx=next.x-x,dz=next.z-z,d=Math.hypot(dx,dz);
    if(d>=radius)continue;
    // Keep the capsule on its original side, including at an edge endpoint.
    const ox=before.x-x,oz=before.z-z;
    if(d<1e-7||dx*ox+dz*oz<0){next.x=before.x;next.z=before.z;}
    else {next.x=x+dx*radius/d;next.z=z+dz*radius/d;}
    blocked=true;
  }
  return blocked;
}
function resolveMovement(from, to, stepHeight = 0) {
  const position = from.clone();
  const steps = Math.max(1, Math.ceil(from.distanceTo(to) / (radius * .3)));
  const increment = to.clone().sub(from).multiplyScalar(1 / steps);
  let floor = false, wall = false, ceiling = false;
  for (let i = 0; i < steps; i++) {
    const before = position.clone();
    const target = position.clone().add(increment);
    if(map==='haven'){wall=limitUpperWalls(before,target)||wall;limitHavenStep(before,target);}
    const walking = stepHeight > 0 && Math.abs(increment.y) < .0001 &&
      Math.hypot(increment.x,increment.z) > .0001;
    if (walking) {
      const top = from.y + stepHeight;
      const support = supportBelow(target.x,target.z,top,before.y-.18);
      if (Number.isFinite(support)) {
        const raised = target.clone();
        raised.y = support+.0004;
        const hit = resolve(raised);
        if (!hit.wall && !hit.ceiling && raised.y <= top+.001 &&
            Math.hypot(raised.x-target.x,raised.z-target.z)<.02) {
          if(map==='haven'){wall=limitUpperWalls(before,raised)||wall;limitHavenStep(before,raised);}
          position.copy(raised);
          floor = true;
          continue;
        }
      }
    }
    position.copy(target);
    const hit = resolve(position);
    if(map==='haven'){wall=limitUpperWalls(before,position)||wall;limitHavenStep(before,position);}
    if (walking && position.y > before.y+.001) {
      position.copy(before);
      hit.wall = true;
    }
    floor ||= hit.floor;
    wall ||= hit.wall;
    ceiling ||= hit.ceiling;
  }
  return { position, floor, wall, ceiling };
}
return { hitDistance, resolveMovement, collisionMeshCount: entries.length, resolve, surfaceBelow, supportBelow, visuals: render ? renderBatches(entries) : null };
}
