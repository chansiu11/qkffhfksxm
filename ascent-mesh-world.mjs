import './playable-maps.js';
import {insidePearl,insidePearlWalkway} from './pearl-editor-floor.mjs?v=fixed-perimeters';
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
const softVegetation = /^(?:Foliage_(?:Bush|MapleLeaf)|Kingdom_HedgeShrub|Pitt_AtkSpawnShrub|Plant_(?:BeachCabba+ge|HangingVine|CornerB|DesertPlant)|Flowers_|Tree_(?:ArborvitaeLeaves|BeechCanopyFoliage|CanopyFoliage)|Shell_TerrisAFoliage)/i;
const isLeafMaterial = name => leafMaterial.test((name ?? "").replace(/_\d+_/g,"_").replace(/_M\d+_/g,"_M_"));
const leafMaterial = /^(?:Pot_M_PlantAlpha_|Grass_M_Cards|Grass_Clump_M_|Foliage_M_|Plant_M_(?:BeachCabbage|DeadFlowers)|Flowers_M_)/i;
const decorativeSurface=/^(?:Wires?_|Grass_(?:Small|Chunk|Clump|Cracks|Bundle)|AGRound_Grass|Gravel_Pebbles|Prop_(?:TileBroken|TileRubble|VinesTechCables|AtkPathARubble)|Shell_(?:AtlasCable|DefPathSewerGrass)|(?:Prop_|Decal_|GroundDetail_)?(?:SandPatch|SandScatter|SandDecal|LooseSand|SandPile)|Tech_RebelExposedCable)/i;
const solidContainer=/crate|(?:^|_|[a-z])Box|container|sandbag/i;
 const smoothFloorMap=map==='ascent'||map==='haven'||map==='pearl'||map==='lotus';
 const compactMovementTree=map==='haven'||map==='pearl'||map==='lotus';
 const optimizedStaticMap=map==='haven'||map==='lotus';
function isFloorDecoration(mesh,bounds) {
  // GLTFLoader puts multi-material primitives below the named prop node.
  for(let node=mesh;node && node!==model;node=node.parent){
    if(node.userData?.lotusMovement==='passThrough')return true;
    if(map==='lotus' && /^Ascender_0_CableA(?:[._]|$)/i.test(node.name))return true;
    const name=node.name.replace(/_\d+_/g,'_');
    if(smoothFloorMap) {
      if(map==='ascent' && /^(?:Rubble_ConcreteDebris|AScaffold_WoodPanelBNoCollision)/i.test(name))return true;
      // Low, loose ground details must not become invisible movement bumps.
      const low=bounds.max.y-bounds.min.y<=.22;
      const loose=/(?:debris|rubble|pebble|gravel|cable|wiring|groundleaves|groundscatter|brokenbrick|brokentile|floortrim|floorseam|grounddecal)/i.test(name);
      if(low && loose && !/wall|stair|step|door|gate|column|pillar|foundation|platform|crate|box|ascender|rope/i.test(name))return true;
    }
    if(decorativeSurface.test(name)||wiringMesh.test(node.name))return true;
    if(map==='pearl' && /^Shell_AtkGroundAWaterLillie/i.test(name))return true;
    // Loose pavers around the three plants in the attacker spawn mosaic.
    if(map==='pearl' && /^Brick_StoneCinderBlock[AB]/i.test(name) &&
      bounds.min.x>=-55 && bounds.max.x<=-32 && bounds.min.z>=-6 && bounds.max.z<=19 &&
      bounds.min.y>=9.6 && bounds.max.y<=10.3)return true;
    if(softVegetation.test(name)||floorProps.test(name))return true;
    if(looseDebris.test(name))return true;
  }
  return false;
}
const wiringMaterial = /^Wires(?:Dark)?_/i;
const groundFaceNormal=v();
function eachTriangle(worldBounds, accept, ignoreWiring = false) {
  visit(ignoreWiring && movementWorld ? movementWorld : world, worldBounds, entry => {
    const localBounds = box().copy(worldBounds).applyMatrix4(entry.inverse);
    const { matrixWorld, material, name } = entry.mesh;
    const geometry=entry.stairs??entry.mesh.geometry;
    if (ignoreWiring && entry.floorDecoration && !entry.ascentGrassGround) return;
    visit(geometryTree(geometry), localBounds, item => {
      if (ignoreWiring && !entry.solidContainer && !entry.ascentGrassGround) {
        if(compactMovementTree && !Array.isArray(material)){
          if(entry.ignoreMovementMaterial)return;
        }else{
          const group = Array.isArray(material) && geometry.groups.find(({start,count}) =>
            item.offset >= start && item.offset < start + count);
          const part = Array.isArray(material) ? material[group?.materialIndex] : material;
          if (wiringMaterial.test(part?.name ?? '') || isLeafMaterial(part?.name)) return;
        }
      }
      readTriangle(geometry, item.offset, triangle);
      triangle.a.applyMatrix4(matrixWorld);
      triangle.b.applyMatrix4(matrixWorld);
      triangle.c.applyMatrix4(matrixWorld);
      // In A site, broad grass/soil surfaces are real ground, not grass cards.
      // Restore only near-horizontal faces of the selected ground mesh.
      if(ignoreWiring && entry.ascentGrassGround){
        triangle.getNormal(groundFaceNormal);
        if(Math.abs(groundFaceNormal.y)<=.55 || triangle.getArea()<=1e-8)return;
      }
      accept(triangle,entry);
    });
  });
}

const start = v(), end = v(), normal = v(), point = v(), near = v(), axisPoint = v();
const hitNormal = v(), delta = v(), planeHit = v();
const vertical = v(0, 1, 0);
let world, movementWorld, sampledDepth;
function capsuleContact(tri,entry) {
  tri.getNormal(normal);
  if (!normal.lengthSq()) return;
  // On the walking surface, resolve shallow plank seams upward. Keep the
  // ordinary side and underside contacts when approaching from below.
  const foot=start.y-radius;
  const onDeck=entry.deck && foot>=entry.bounds.max.y-.14;
  // Low edges of genuine floor panels behave like a smooth walking surface.
  // Never apply this to walls, crates, stairs or taller ledges.
  const onFloorSeam=smoothFloorMap && entry.floorPanel &&
    Math.max(tri.a.y,tri.b.y,tri.c.y)<=foot+.10;
  // Closest pair for a vertical segment and triangle: face crossing, endpoint,
  // or triangle edge. Testing both sides also covers thin, reversed faces.
  function candidate(onAxis, onTriangle) {
    delta.subVectors(onAxis, onTriangle);
    const distance = delta.length();
    if (radius - distance <= sampledDepth) return;
    if((onDeck || onFloorSeam) && delta.y>0){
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
function resolve(position, capsuleHeight = height) {
  let floor = false, wall = false, ceiling = false, overlap = false;
  const bounds = box();
  for (let i = 0; i < 6; i++) {
    start.copy(position).addScaledVector(vertical, radius);
    end.copy(position).addScaledVector(vertical, Math.max(2*radius,capsuleHeight) - radius);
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
const surfaceCache=new Map();
function surfaceBelow(x,z,top,bottom){
  if(!optimizedStaticMap)return computeSurfaceBelow(x,z,top,bottom);
  const key=x+':'+z+':'+top+':'+bottom;
  if(surfaceCache.has(key))return surfaceCache.get(key);
  const result=computeSurfaceBelow(x,z,top,bottom);
  if(surfaceCache.size>=1024)surfaceCache.delete(surfaceCache.keys().next().value);
  surfaceCache.set(key,result);
  return result;
}
function computeSurfaceBelow(x, z, top, bottom) {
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

function isMapLightEffect(mesh) {
  const effect = /lightshaft|lightcone|conelight|godray|sunray|lensflare|spotlightsprite|glowring|innerglow|(?:^|_)glow(?:_|$)|_spotlight_\d/i;
  return effect.test(mesh.name) || effect.test(mesh.material?.name || '') || /^Mat_Emissive_/i.test(mesh.material?.name || '');
}
function isPearlLightEffect(mesh) {
  const effect=/(?:light[_ .-]?shaft|light[_ .-]?cone|cone[_ .-]?light|god[_ .-]?ray|sun[_ .-]?ray|lens[_ .-]?flare|sprite[_ .-]?glow|glow[_ .-]?sprite|lampcluster[_ .-]?glow|stringlights[_ .-]?glow|(?:^|_)glow(?:_|$)|light[_ .-]?beam|light[_ .-]?halo)/i;
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  if(materials.length && materials.every(m=>effect.test(m?.name??'')))return true;
  for(let node=mesh;node&&node!==model;node=node.parent){if(effect.test(node.name))return true;}
  return isMapLightEffect(mesh);
}
// The optimized Pearl export represents several transparent effect surfaces
// as opaque pure red. Hide only those known effect materials, not red props.
function isPearlRedOverlay(mesh) {
  const overlay=/^(?:Water_M0_Sewer(?:StoneA|TileA|_Edge)_MI_(?:NV|V)|Water_M3_MI_V|M_Pitt_(?:Sewer_Splashes_(?:Top|Bottom)_SpriteStack_V|Fountain_SpriteStack_V)|DamageCracks_M0_B_MI_(?:NV|V)|Rift_Bombsite_plane_NV|Mat_bomb_marking_B_Inst_NV|TerrariumMister_M_Inst3_NV)$/i;
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  return materials.length>0 && materials.every(mat=>{
    const c=mat?.color;
    return overlay.test(mat?.name??'') && c && c.r>.9 && c.g<.06 && c.b<.06;
  });
}
function renderBatches(entries) {
  const buckets = new Map();
  for (const entry of entries) {
    const {center, mesh} = entry;
    if (isMapLightEffect(mesh) || (map==='pearl' && isPearlRedOverlay(mesh))) continue;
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
      varying float viewDepth;
      void main() {
        // Every triangle has a uniform baked tint.
        tint = pow(color, vec3(0.95));
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        viewDepth = -p.z;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      uniform vec3 sky;
      varying vec3 tint;
      varying float viewDepth;
      void main() {
        float fog = smoothstep(165.0, 250.0, viewDepth);
        gl_FragColor = vec4(mix(tint, sky, fog), 1.0);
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
    const batch=new T.Mesh(geometry,material);
    batch.matrixAutoUpdate=false;
    group.add(batch);
  }
  return group;
}


// Use the measured tread heights and centres to build a continuous walking
// surface. Keep the visible geometry and bullet intersections on the source mesh.
// Pair coincident tread edges in plan view, even across mesh/material seams.
// At each riser the two tread edges meet at their average height.
function staircaseSurfaces(entries){
  const edges=new Map(), links=[], marked=new Map(), vertexY=new Map();
  const pointKey=p=>Math.round(p.x*100)+','+Math.round(p.z*100);
  const levelKey=(p,y)=>pointKey(p)+':'+Math.round(y*100);
  const tri=new T.Triangle(),n=v();
  for(const entry of entries){
    if(entry.floorDecoration)continue;
    const {mesh}=entry,g=mesh.geometry;
    const named=/stair|step|stp_/i.test(mesh.name+' '+mesh.parent?.name);
    // Include architecture and floor pieces with unnamed stairs, but exclude
    // props such as stacked crates whose tops are meant to remain flat.
    if(!named&&!/floor|ground|shell|walkway|platform|pavement|path|deck/i.test(mesh.name+' '+mesh.parent?.name))continue;
    const count=g.index?.count??g.attributes.position.count;
    for(let i=0;i+2<count;i+=3){
      readTriangle(g,i,tri);
      const pts=[tri.a,tri.b,tri.c];
      for(const p of pts)p.applyMatrix4(mesh.matrixWorld);
      if(tri.getNormal(n).y<.99||Math.max(...pts.map(p=>p.y))-Math.min(...pts.map(p=>p.y))>.025)continue;
      for(let j=0;j<3;j++){
        const p=pts[j],q=pts[(j+1)%3],other=pts[(j+2)%3];
        const dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz);
        if(len<.38||len>18)continue;
        const pk=pointKey(p),qk=pointKey(q),key=pk<qk?pk+'/'+qk:qk+'/'+pk;
        const side=(dx*(other.z-p.z)-dz*(other.x-p.x))*(pk<qk?1:-1);
        const edge={entry,p:p.clone(),q:q.clone(),y:(p.y+q.y)/2,side,named};
        const list=edges.get(key)||[];
        for(const e of list){
          const rise=Math.abs(e.y-edge.y);
          if(rise<.045||rise>.46||e.side*side>=0)continue;
          links.push([e,edge]);
          for(const x of [e,edge]){
            let heights=marked.get(x.entry);if(!heights)marked.set(x.entry,heights=new Set());
            heights.add(Math.round(x.y*30));
          }
        }
        list.push(edge);edges.set(key,list);
      }
    }
  }
  const touched=new Set();
  for(const [a,b] of links){
    if(!a.named&&!b.named&&Math.max(marked.get(a.entry).size,marked.get(b.entry).size)<3)continue;
    for(const e of [a,b]){
      touched.add(e.entry);
      for(const p of [e.p,e.q])vertexY.set(levelKey(p,p.y),(a.y+b.y)/2);
    }
  }
  for(const e of touched){
    const copy=e.stairs??e.mesh.geometry.clone(),pos=copy.attributes.position,p=v();
    const original=e.mesh.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(original,i).applyMatrix4(e.mesh.matrixWorld);
      const y=vertexY.get(levelKey(p,p.y));if(y===undefined)continue;
      p.y=y;p.applyMatrix4(e.inverse);pos.setXYZ(i,p.x,p.y,p.z);
    }
    copy.computeBoundingBox();e.stairs=copy;e.bounds.union(box().copy(copy.boundingBox).applyMatrix4(e.mesh.matrixWorld));
  }
}
function stairCollision(mesh){
  if(!/stair|steps/i.test(mesh.name))return null;
  const g=mesh.geometry, levels=new Map(),tri=new T.Triangle();
  const count=g.index?.count??g.attributes.position.count;
  for(let i=0;i+2<count;i+=3){
    readTriangle(g,i,tri);
    for(const p of [tri.a,tri.b,tri.c])p.applyMatrix4(mesh.matrixWorld);
    if(Math.max(tri.a.y,tri.b.y,tri.c.y)-Math.min(tri.a.y,tri.b.y,tri.c.y)>.018)continue;
    const area=tri.getArea();if(area<.002)continue;
    const mid=tri.getMidpoint(v()),key=Math.round(mid.y*50);
    const level=levels.get(key)||{x:0,y:0,z:0,area:0};
    level.x+=mid.x*area;level.y+=mid.y*area;level.z+=mid.z*area;level.area+=area;levels.set(key,level);
  }
  const ordered=[...levels.values()].sort((a,b)=>a.y/a.area-b.y/b.area);
  for(const q of ordered){q.x/=q.area;q.y/=q.area;q.z/=q.area;}
  for(let i=1;i<ordered.length;i++){
    const a=ordered[i-1],b=ordered[i],dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y,d2=dx*dx+dz*dz;
    if(dy<.045||dy>.42||d2<.025||d2>2.25)continue;
    const slope={x:dy*dx/d2,z:dy*dz/d2,rise:dy};
    a.slope=slope;b.slope=slope;
  }
  if(!ordered.some(q=>q.slope))return null;
  const copy=g.clone(),pos=copy.attributes.position,inv=mesh.matrixWorld.clone().invert(),p=v();
  for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    const q=levels.get(Math.round(p.y*50));if(!q?.slope)continue;
    const h=q.slope;
    p.y+=T.MathUtils.clamp((p.x-q.x)*h.x+(p.z-q.z)*h.z,-h.rise/2,h.rise/2);
    p.applyMatrix4(inv);pos.setXYZ(i,p.x,p.y,p.z);
  }
  copy.computeBoundingBox();
  return copy;
}

// Split the B entrance facade at the jambs so only the doorway recedes.
function recessPearlDoor(mesh) {
  const door = mesh.name === 'Prop_0_DoorA002';
  if (!door && !/^Shell_0_BSiteK2BldgEntry(?:_\d+)?$/.test(mesh.name)) return;
  const g=mesh.geometry, inverse=mesh.matrixWorld.clone().invert(), vertices=[];
  const tri=new T.Triangle(), count=g.index?.count ?? g.attributes.position.count;
  let changed=false;
  for(let i=0;i<count;i+=3){
    readTriangle(g,i,tri);
    const face=[tri.a,tri.b,tri.c].map(p=>p.clone().applyMatrix4(mesh.matrixWorld));
    let polygons=[face];
    const facade=face.every(p=>Math.abs(p.z+47.5)<.08)
      && Math.min(...face.map(p=>p.x))<33.35 && Math.max(...face.map(p=>p.x))>30.65
      && Math.min(...face.map(p=>p.y))<5.7 && Math.max(...face.map(p=>p.y))>2.48;
    if(facade&&!door){
      for(const [axis,cut] of [['x',30.65],['x',30.9],['x',33.1],['x',33.35],['y',2.48],['y',2.55],['y',5.45],['y',5.7]]){
        polygons=polygons.flatMap(poly=>{
          if(!poly.some(p=>p[axis]<cut)||!poly.some(p=>p[axis]>cut))return [poly];
          const low=[],high=[];
          poly.forEach((p,j)=>{
            const q=poly[(j+1)%poly.length];
            if(p[axis]<=cut)low.push(p);
            if(p[axis]>=cut)high.push(p);
            if((p[axis]-cut)*(q[axis]-cut)<0){
              const edge=p.clone().lerp(q,(cut-p[axis])/(q[axis]-p[axis]));
              low.push(edge);high.push(edge);
            }
          });
          return [low,high];
        });
      }
    }
    for(const poly of polygons){
      const points=poly.map(p=>{
        const q=p.clone();
        if(door||facade){
          const inset=door?1:T.MathUtils.clamp(Math.min((p.x-30.65)/.25,(33.35-p.x)/.25,(p.y-2.48)/.07,(5.7-p.y)/.25),0,1);
          q.z-=.4*inset;
          if(inset>0)changed=true;
        }
        return q.applyMatrix4(inverse);
      });
      for(let j=1;j+1<points.length;j++)for(const p of [points[0],points[j],points[j+1]])vertices.push(p.x,p.y,p.z);
    }
  }
  if(changed){
    const adjusted=new T.BufferGeometry();
    adjusted.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    mesh.geometry=adjusted;
  }
}

model.position.add(v(...offset));
model.updateMatrixWorld(true);
const entries = [];
model.traverseVisible(mesh => {
  if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
  if (/^(shared_SkyDome|Skybox_|ABombsite_0_KingdomDoorRollUp|Vista_|LightBlocker_|Sunray_|SM_Pitt_Water_|SM_Pitt_Dome_Glass)/i.test(mesh.name)) return;
  // Haven and Pearl share the extended decorative light-effect filter.
  // Exclude effect-only meshes before building either visuals or collision.
  if((map==='haven'||map==='pearl') && isPearlLightEffect(mesh))return;
  if(map==='pearl')recessPearlDoor(mesh);
  const { geometry, matrixWorld } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (geometry.boundingBox.isEmpty() || !matrixWorld.determinant()) return;
  const bounds = box().copy(geometry.boundingBox).applyMatrix4(matrixWorld);
  const deck=map==='ascent' && /^AScaffold_\d+_(?:Planks|PlatformBase|FloorRectangle)/i.test(mesh.name)
    && bounds.max.y-bounds.min.y<=.45 && Math.min(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)>.5;
  let solid=false;
  for(let node=mesh;node && node!==model;node=node.parent){
    if(solidContainer.test(node.name)){solid=true;break;}
  }
  const stairs=stairCollision(mesh);
  if(stairs)bounds.union(box().copy(stairs.boundingBox).applyMatrix4(matrixWorld));
  const floorName=mesh.name+' '+(mesh.parent?.name??'');
  const floorPanel=smoothFloorMap && !solid && !stairs &&
    /floor|ground|pavement|walkway|planks|floorrectangle/i.test(floorName) &&
    !/wall|stair|steps|door|gate|pillar|column|ledge|crate|box/i.test(floorName);
  const ancestry=[];
  for(let node=mesh;node&&node!==model;node=node.parent)ancestry.push(node.name);
  const groundName=ancestry.join(' ');
  // A-site grass banks are authored walkable terrain, not decorative grass cards.
   // The AGRound_3_Grass mesh exceeds the old flatness threshold.
   const ascentSiteGrass=map==='ascent' && !solid &&
     ancestry.some(name=>/^AGRound_(?:\d+_)?Grass(?:[._-]\d+)?$/i.test(name));
   const ascentGrassGround=ascentSiteGrass || (map==='ascent' && !solid &&
    bounds.min.x<68 && bounds.max.x>30 && bounds.min.z<10 && bounds.max.z>-27 &&
    Math.min(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)>.65 &&
    bounds.max.y-bounds.min.y<.65 &&
    /(?:grass|turf|lawn|soil|groundleaves)/i.test(groundName+' '+(mesh.material?.name??'')) &&
    !/bush|shrub|tree|flower|grass.*(?:cards|clump)|wall|stair|crate|box/i.test(groundName));
  const stairEntry=map==='ascent' && !solid && /stair|steps|stp_/i.test(groundName);
  entries.push({ mesh, bounds, stairs, deck, floorPanel:floorPanel||ascentGrassGround, ascentGrassGround, stairEntry, solidContainer:solid, floorDecoration:!solid&&!ascentGrassGround&&isFloorDecoration(mesh,bounds), center: bounds.getCenter(v()), inverse: matrixWorld.clone().invert() });
});
if (!entries.length) throw new Error('Ascent has no collision meshes');
staircaseSurfaces(entries);
world = build(entries);
if(compactMovementTree){
  // Static decorations stay in the visual/source tree. Movement and support
  // queries traverse a smaller tree with the exact same collision triangles.
  const movementEntries=entries.filter(entry=>{
    const material=entry.mesh.material;
    entry.ignoreMovementMaterial=!Array.isArray(material) &&
      (wiringMaterial.test(material?.name??'')||isLeafMaterial(material?.name));
    return !entry.floorDecoration && (entry.solidContainer||!entry.ignoreMovementMaterial);
  });
  if(movementEntries.length)movementWorld=build(movementEntries);
}
// Map shader fog mixes in linear space before encodings_fragment.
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
function castSurface(origin, direction, limit, details=false) {
  const ray = new T.Ray(origin, direction);
  const localRay = new T.Ray();
  let closest = limit, hit=null;
  visitRay(world,ray,()=>closest,entry=>{
    localRay.copy(ray).applyMatrix4(entry.inverse);
    const localScale = ray.at(1,near).applyMatrix4(entry.inverse).distanceTo(localRay.origin);
    const geometry = entry.mesh.geometry;
    function test(offset) {
      readTriangle(geometry,offset,triangle);
      if (localRay.intersectTriangle(triangle.a,triangle.b,triangle.c,false,point)) {
        const distance=point.distanceTo(localRay.origin)/localScale;
        if(distance>closest)return;
        closest=distance;
        if(details){
          hit??={face:{normal:v()}};
          hit.object=entry.mesh;
          triangle.getNormal(hit.face.normal);
        }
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
  if(!details)return closest;
  if(hit){hit.distance=closest;hit.point=ray.at(closest,v());}
  return hit;
}
const hitDistance=(origin,direction,limit)=>castSurface(origin,direction,limit);
const hitSurface=(origin,direction,limit)=>castSurface(origin,direction,limit,true);
const supportOffsets=Array.from({length:8},(_,i)=>{
  const angle=i*Math.PI/4,reach=radius*.95;
  return [Math.cos(angle)*reach,Math.sin(angle)*reach];
});
// Evaluate the same nine footprint rays in one spatial-tree traversal.
const lotusSupportRays=Array.from({length:9},()=>new T.Ray(v(),v(0,-1,0)));
function lotusFootprintSupport(x,z,top,bottom){
  if(top<bottom)return -Infinity;
  const reach=radius*.95;
  const rays=lotusSupportRays;
  rays[0].origin.set(x,top,z);
  for(let i=0;i<8;i++)rays[i+1].origin.set(x+supportOffsets[i][0],top,z+supportOffsets[i][1]);
  const bounds=box().set(v(x-reach-.001,bottom,z-reach-.001),v(x+reach+.001,top,z+reach+.001));
  let result=-Infinity;
  eachTriangle(bounds,tri=>{
    if(Math.abs(tri.getNormal(normal).y)<=.55)return;
    const minX=Math.min(tri.a.x,tri.b.x,tri.c.x),maxX=Math.max(tri.a.x,tri.b.x,tri.c.x);
    const minZ=Math.min(tri.a.z,tri.b.z,tri.c.z),maxZ=Math.max(tri.a.z,tri.b.z,tri.c.z);
    for(const ray of rays){
      const o=ray.origin;
      if(o.x<minX-.001||o.x>maxX+.001||o.z<minZ-.001||o.z>maxZ+.001)continue;
      if(ray.intersectTriangle(tri.a,tri.b,tri.c,false,point)&&point.y>=bottom)result=Math.max(result,point.y);
    }
  },true);
  return result;
}
const lotusSupportCache=new Map();
function supportBelow(x,z,top,bottom){
  if(!optimizedStaticMap)return computeSupportBelow(x,z,top,bottom);
  // The map collision geometry is static. Cache only exact queries, so
  // stationary players reuse results without quantizing collision positions.
  const key=x+':'+z+':'+top+':'+bottom;
  if(lotusSupportCache.has(key))return lotusSupportCache.get(key);
  const result=computeSupportBelow(x,z,top,bottom);
  if(lotusSupportCache.size>=512)lotusSupportCache.delete(lotusSupportCache.keys().next().value);
  lotusSupportCache.set(key,result);
  return result;
}
function computeSupportBelow(x, z, top, bottom) {
  let support=optimizedStaticMap?lotusFootprintSupport(x,z,top,bottom):surfaceBelow(x,z,top,bottom);
  const reach=radius*.95;
  if(!optimizedStaticMap)for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    const sx=compactMovementTree?supportOffsets[i][0]:Math.cos(angle)*reach;
    const sz=compactMovementTree?supportOffsets[i][1]:Math.sin(angle)*reach;
    support=Math.max(support,surfaceBelow(x+sx,z+sz,top,bottom));
  }
  if(smoothFloorMap && !Number.isFinite(support) && globalThis.playableMaps.inside(map,x,z) && (map!=='pearl'||insidePearl(x,z))){
    // Bridge only narrow internal seams with matching floor on opposite
    // sides; do not invent support over open drops or outside the map.
    const seamReach=radius+.12;
    for(let i=0;i<4;i++){
      const angle=i*Math.PI/4,dx=Math.cos(angle)*seamReach,dz=Math.sin(angle)*seamReach;
      const a=surfaceBelow(x+dx,z+dz,top,bottom);
      const b=surfaceBelow(x-dx,z-dz,top,bottom);
      if(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=.10){
        support=Math.max(support,(a+b)*.5);
      }
    }
  }
  return support;
}
function canStand(position) {
  const probe = position.clone();
  const hit = resolve(probe, height);
  return !hit.ceiling && !hit.wall && probe.distanceTo(position) < .025;
}
// The fixed footprint is independent of the current floor and jump height.
const landingDepth=4.5;
const edgeReach=radius*.8, edgeDiagonal=edgeReach*Math.SQRT1_2;
const boundarySamples=[[0,0],[edgeReach,0],[-edgeReach,0],[0,edgeReach],[0,-edgeReach],
  [edgeDiagonal,edgeDiagonal],[edgeDiagonal,-edgeDiagonal],[-edgeDiagonal,edgeDiagonal],[-edgeDiagonal,-edgeDiagonal]];
// World-space edges traced from AtkBridge_0_RailA001/002 and the
// eastern run of AtkBridge_0_RailC. The minimap also includes deck
// geometry beyond the rail, so its mask alone cannot bound this bridge.
const ascentBridgeEast=[
  [72.75,-4.70],[75.75,-4.75],[76.75,-4.85],[77.75,-5.15],[78.65,-5.45]
];
function insideAscentBridgeRails(x,z){
  if(z>=72.60&&z<=83.32&&x<-19.30&&x>=-22)return false;
  for(let i=1;i<ascentBridgeEast.length;i++){
    const [startZ,startX]=ascentBridgeEast[i-1], [endZ,endX]=ascentBridgeEast[i];
    if(z<startZ||z>endZ)continue;
    const edgeX=startX+(endX-startX)*(z-startZ)/(endZ-startZ);
    return x<=edgeX||x>-2.5;
  }
  return true;
}
// The 3D Haven model has two low outer rail runs whose barrier line
// lies inside the minimap footprint. Keep the strip beyond each closed.
function insideHavenOuterRails(x,z){
  if(z>=10.876&&z<=21.975&&x>=-52&&x<-48.086)return false;
  if(x>=27.011&&x<=35.121&&z>11.096&&z<=13.8)return false;
  return true;
}
function boundaryCoverage(x,z){
  const mask=globalThis.playableMaps;
  if(!mask?.maps[map])return boundarySamples.length;
  let coverage=0;
  for(const [dx,dz] of boundarySamples){
    const px=x+dx,pz=z+dz;
    const inside=map==='pearl'
      ? insidePearl(px,pz)&&(mask.inside(map,px,pz)||insidePearlWalkway(px,pz))
      : mask.inside(map,px,pz)&&(map!=='ascent'||insideAscentBridgeRails(px,pz))&&
        (map!=='haven'||insideHavenOuterRails(px,pz));
    if(inside)coverage++;
  }
  return coverage;
}
function clipMovementBoundary(before,candidate){
  const dx=candidate.x-before.x,dz=candidate.z-before.z;
  if(Math.abs(dx)+Math.abs(dz)<.000001)return false;
  const coverage=boundaryCoverage(candidate.x,candidate.z);
  if(coverage===boundarySamples.length)return false;
  const startCoverage=boundaryCoverage(before.x,before.z);
  // A player on the line can step back in, including after a forced push.
  if(coverage>startCoverage)return false;
  const slideThreshold=Math.min(startCoverage+1,boundarySamples.length);
  const slideZ=Math.abs(dz)>.000001&&boundaryCoverage(before.x,candidate.z)>=slideThreshold;
  const slideX=Math.abs(dx)>.000001&&boundaryCoverage(candidate.x,before.z)>=slideThreshold;
  if(slideZ)candidate.x=before.x;
  else if(slideX)candidate.z=before.z;
  else {candidate.x=before.x;candidate.z=before.z;}
  candidate.y=before.y;
  return true;
}
function constrainBoundary(from,to){
  const position=from.clone(),target=from.clone();
  const dx=to.x-from.x,dz=to.z-from.z;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(radius*.3)));
  for(let i=0;i<steps;i++){
    target.set(position.x+dx/steps,position.y,position.z+dz/steps);
    clipMovementBoundary(position,target);
    position.copy(target);
  }
  return position;
}
function ascentStairLip(position){
  if(map!=='ascent')return false;
  const bounds=box().set(v(position.x-radius-.12,position.y-.12,position.z-radius-.12),
    v(position.x+radius+.12,position.y+.46,position.z+radius+.12));
  let nearby=false;
  visit(world,bounds,entry=>{if(entry.stairEntry||entry.stairs)nearby=true;});
  return nearby;
}
function resolveMovement(from, to, stepHeight = 0, capsuleHeight = height) {
  const position = from.clone();
  const steps = Math.max(1, Math.ceil(from.distanceTo(to) / (radius * .3)));
  const increment = to.clone().sub(from).multiplyScalar(1 / steps);
  let floor = false, wall = false, ceiling = false;
  for (let i = 0; i < steps; i++) {
    const before = position.clone();
    const target = position.clone().add(increment);
    const walking = stepHeight > 0 && Math.abs(increment.y) < .0001 &&
      Math.hypot(increment.x,increment.z) > .0001;
    if (walking) {
      const top = from.y + stepHeight;
      const tryStep=limit=>{
        const support=supportBelow(target.x,target.z,limit,before.y-.18);
        if(!Number.isFinite(support))return null;
        const raised=target.clone();
        raised.y=support+.0004;
        const hit=resolve(raised,capsuleHeight);
        if(raised.y>limit+.001||Math.hypot(raised.x-target.x,raised.z-target.z)>=.02)return null;
        if(hit.wall||hit.ceiling){
          if(map!=='ascent'||!ascentStairLip(before))return null;
          const probe=raised.clone();
          resolve(probe,capsuleHeight);
          if(probe.distanceTo(raised)>.001)return null;
        }
        return raised;
      };
      let raised=tryStep(top);
      // Only real stair geometry gets a second chance at a higher landing lip.
      if(!raised && ascentStairLip(before))raised=tryStep(from.y+Math.max(stepHeight,.46));
      if(raised){
        const clipped=clipMovementBoundary(before,raised);
        wall ||= clipped;
        position.copy(raised);
        floor ||= !clipped;
        continue;
      }
    }
    position.copy(target);
    let crossedFloor=false;
    if(position.y<before.y-.000001){
      const landing=supportBelow(position.x,position.z,before.y+.025,position.y-.001);
      if(Number.isFinite(landing)&&landing>=position.y){
        position.y=landing;
        crossedFloor=true;
      }
    }
    const hit = resolve(position, capsuleHeight);
    if (walking && position.y > before.y+.001) {
      position.copy(before);
      hit.wall = true;
    }
    const clipped=clipMovementBoundary(before,position);
    // Keep the separate fall guard for incomplete floor meshes inside the perimeter.
    const moved=Math.abs(position.x-before.x)+Math.abs(position.z-before.z)>.000001;
    const voidAhead=moved&&!crossedFloor&&!Number.isFinite(
      supportBelow(position.x,position.z,position.y+.08,position.y-landingDepth));
    if(voidAhead)position.copy(before);
    wall ||= clipped||voidAhead;
    floor ||= !clipped&&!voidAhead&&(crossedFloor||hit.floor);
    wall ||= hit.wall;
    ceiling ||= hit.ceiling;
  }
  return { position, floor, wall, ceiling };
}
// Preserve Lotus textures while batching compatible static meshes by material
// and spatial cell. Collision queries retain the original unmerged geometry.
function lotusVisualBatches(){
  const group=new T.Group(), buckets=new Map(), lightMaterials=new Map(), equivalentMaterials=new Map();
  // Static architecture has no dynamic lighting requirement. Preserve base
  // color, texture, cutouts and opacity without the expensive PBR shader.
  function fastMaterial(mat){
    if(Array.isArray(mat))return mat.map(fastMaterial);
    if(!mat)return mat;
    if(lightMaterials.has(mat))return lightMaterials.get(mat);
    const color=mat.color?.clone()??new T.Color(0xffffff);
    // Different GLTF materials may describe identical lightweight surfaces.
    // Share them only when all properties used by the basic shader match.
    const signature=JSON.stringify([color.r,color.g,color.b,mat.map?.uuid??null,mat.alphaMap?.uuid??null,
      mat.alphaTest??0,mat.transparent,mat.opacity,mat.depthTest,mat.depthWrite,mat.vertexColors,
      mat.blending,mat.polygonOffset,mat.polygonOffsetFactor,mat.polygonOffsetUnits]);
    if(equivalentMaterials.has(signature)){
      const existing=equivalentMaterials.get(signature);
      lightMaterials.set(mat,existing);return existing;
    }
    const fast=new T.MeshBasicMaterial({
      name:mat.name,color,map:mat.map??null,alphaMap:mat.alphaMap??null,
      alphaTest:mat.alphaTest??0,transparent:mat.transparent,opacity:mat.opacity,
      side:T.DoubleSide,depthTest:mat.depthTest,depthWrite:mat.depthWrite,
      vertexColors:mat.vertexColors,fog:true,blending:mat.blending,
      polygonOffset:mat.polygonOffset,polygonOffsetFactor:mat.polygonOffsetFactor,
      polygonOffsetUnits:mat.polygonOffsetUnits
    });
    lightMaterials.set(mat,fast);equivalentMaterials.set(signature,fast);return fast;
  }
  const addSingle=mesh=>{
    const copy=mesh.clone(false);
    // A standalone visual never mutates its source geometry.
    // Share immutable buffers rather than duplicate them on the CPU.
    copy.geometry=mesh.geometry;
    copy.material=fastMaterial(mesh.material);
    copy.castShadow=false;copy.receiveShadow=false;
    copy.matrix.copy(mesh.matrixWorld);
    copy.matrixAutoUpdate=false;
    group.add(copy);
  };
  model.traverseVisible(mesh=>{
    if(!mesh.isMesh||isMapLightEffect(mesh))return;
    const g=mesh.geometry,m=mesh.material;
    if(!g||!m)return;
    // Basic materials do not consume normal or tangent attributes. Do
    // not upload these unused attributes in combined visual meshes.
    const keys=Object.keys(g.attributes).filter(k=>k!=='normal'&&k!=='tangent').sort();
    const compatible=!Array.isArray(m)&&!m.transparent&&!mesh.isSkinnedMesh&&!mesh.isInstancedMesh&&
      mesh.matrixWorld.determinant()>0&&g.attributes.position&&
      !Object.keys(g.morphAttributes||{}).length&&
      g.drawRange.start===0&&g.drawRange.count>=(g.index?.count??g.attributes.position.count)&&
      keys.every(k=>/^(position|normal|uv|uv2|color|tangent)$/.test(k)&&!g.attributes[k].isInterleavedBufferAttribute&&g.attributes[k].array);
    if(!compatible){addSingle(mesh);return;}
    if(!g.boundingBox)g.computeBoundingBox();
    const center=g.boundingBox.getCenter(v()).applyMatrix4(mesh.matrixWorld);
    const signature=keys.map(k=>{const a=g.attributes[k];return [k,a.itemSize,a.normalized,a.array.constructor.name].join(':');}).join('|');
    const key=[fastMaterial(m).uuid,Math.floor(center.x/20),Math.floor(center.y/20),Math.floor(center.z/20),mesh.renderOrder,signature].join('/');
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(mesh);
  });
  function merge(meshes){
    if(meshes.length===1){addSingle(meshes[0]);return;}
    const first=meshes[0], attrs=Object.fromEntries(Object.entries(first.geometry.attributes).filter(([k])=>k!=='normal'&&k!=='tangent'));
    const vertexCount=meshes.reduce((n,m)=>n+m.geometry.attributes.position.count,0);
    const indexCount=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count),0);
    const out=new T.BufferGeometry(),arrays={};
    for(const k of Object.keys(attrs)){
      const a=attrs[k];arrays[k]=new a.array.constructor(vertexCount*a.itemSize);
      out.setAttribute(k,new T.BufferAttribute(arrays[k],a.itemSize,a.normalized));
    }
    const indices=vertexCount<=65536?new Uint16Array(indexCount):new Uint32Array(indexCount);
    let vo=0,io=0;
    for(const m of meshes){
      const g=m.geometry.clone().applyMatrix4(m.matrixWorld);
      for(const k of Object.keys(attrs))arrays[k].set(g.attributes[k].array,vo*attrs[k].itemSize);
      const count=g.index?.count??g.attributes.position.count;
      for(let i=0;i<count;i++)indices[io+i]=vo+(g.index?g.index.getX(i):i);
      vo+=g.attributes.position.count;io+=count;
      g.dispose();
    }
    out.setIndex(new T.BufferAttribute(indices,1));
    out.computeBoundingSphere();
    const mesh=new T.Mesh(out,fastMaterial(first.material));
    mesh.renderOrder=first.renderOrder;
    mesh.matrixAutoUpdate=false;
    group.add(mesh);
  }
  for(const meshes of buckets.values()){
    let batch=[],vertices=0;
    for(const mesh of meshes){
      const n=mesh.geometry.attributes.position.count;
      if(batch.length&&vertices+n>65536){merge(batch);batch=[];vertices=0;}
      batch.push(mesh);vertices+=n;
    }
    if(batch.length)merge(batch);
  }
  group.updateMatrixWorld(true);
  return group;
}
// Recover the inner edge of a projected site-outline strip. Weld vertices
// in X/Z so separate GLTF primitives and duplicated UV vertices share edges.
function outlineRing(faces,center,weld=200){
  const points=new Map(),edges=new Map(),seen=new Set();
  const id=p=>{const k=Math.round(p[0]*weld)+','+Math.round(p[1]*weld);if(!points.has(k))points.set(k,p);return k;};
  const area=p=>Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-b[0]*a[1];},0)/2);
  const contains=(p,x,z)=>{let inPoly=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inPoly=!inPoly;}return inPoly;};
  for(const face of faces){
    if(area(face)<.00001)continue;
    const ids=face.map(id),key=ids.slice().sort().join('|');
    if(new Set(ids).size!==3||seen.has(key))continue;
    seen.add(key);
    for(let i=0;i<3;i++){const a=ids[i],b=ids[(i+1)%3],k=a<b?a+'|'+b:b+'|'+a;
      const e=edges.get(k);if(e)e.count++;else edges.set(k,{a,b,count:1});}
  }
  const adj=new Map(),add=(a,b)=>{if(!adj.has(a))adj.set(a,new Set());adj.get(a).add(b);};
  for(const {a,b,count} of edges.values())if(count===1){add(a,b);add(b,a);}
  const loops=[],visited=new Set();
  for(const [start,neighbors] of adj){
    if(visited.has(start)||neighbors.size!==2)continue;
    const ring=[];let prev=null,cur=start,closed=false;
    for(let i=0;i<=adj.size;i++){
      if(cur===start&&ring.length){closed=true;break;}
      if(visited.has(cur)||adj.get(cur)?.size!==2)break;
      visited.add(cur);ring.push(points.get(cur));
      const next=[...adj.get(cur)].find(v=>v!==prev);prev=cur;cur=next;
    }
    if(closed&&ring.length>=3&&area(ring)>=4&&area(ring)<=700)loops.push(ring);
  }
  const candidates=loops.filter(p=>contains(p,center[0],center[1])).sort((a,b)=>area(a)-area(b));
  // Nested outer/inner loops describe the painted strip; the inner edge
  // is the allowed region, not the outside edge of the paint.
  if(candidates.length)return candidates[0];
  const near=loops.map(p=>({p,d:Math.hypot(p.reduce((n,a)=>n+a[0],0)/p.length-center[0],p.reduce((n,a)=>n+a[1],0)/p.length-center[1])})).filter(q=>q.d<12).sort((a,b)=>a.d-b.d||area(b.p)-area(a.p));
  return near[0]?.p??null;
}
// For fragmented outline decals, align the existing polygon to the actual
// painted strips. Only accept a small translation supported by most edges.
function alignLotusOutline(poly,faces){
  if(!poly?.length||!faces.length)return null;
  const samples=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.5));
    for(let j=0;j<n;j++)samples.push([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]);
  }
  const segmentDistance=(x,z,a,b)=>{
    const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
    const t=d?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/d)):0;
    return (x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2;
  };
  const cells=new Map(),cell=1;
  for(const f of faces){
    for(let i=0;i<3;i++){
      const a=f[i],b=f[(i+1)%3],minX=Math.floor(Math.min(a[0],b[0])/cell),maxX=Math.floor(Math.max(a[0],b[0])/cell),
        minZ=Math.floor(Math.min(a[1],b[1])/cell),maxZ=Math.floor(Math.max(a[1],b[1])/cell);
      if(maxX-minX>30||maxZ-minZ>30)continue;
      const seg=[a,b];
      for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
        const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(seg);
      }
    }
  }
  const score=(dx,dz)=>{
    let loss=0,matched=0;
    for(const p of samples){
      const x=p[0]+dx,z=p[1]+dz,cx=Math.floor(x/cell),cz=Math.floor(z/cell);
      let best=1.44;
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
        for(const seg of cells.get((cx+a)+','+(cz+b))??[])best=Math.min(best,segmentDistance(x,z,...seg));
      }
      loss+=best;if(best<=.36)matched++;
    }
    return {loss:loss/samples.length,coverage:matched/samples.length,dx,dz};
  };
  const base=score(0,0);let best=base;
  for(let x=-2.5;x<=2.5;x+=.5)for(let z=-2.5;z<=2.5;z+=.5){
    const q=score(x,z);if(q.loss<best.loss)best=q;
  }
  const coarse=best;
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    const q=score(coarse.dx+i*.05,coarse.dz+j*.05);
    if(Math.abs(q.dx)<=2.75&&Math.abs(q.dz)<=2.75&&q.loss<best.loss)best=q;
  }
  if(best.coverage<.65||best.loss>base.loss*.8||Math.hypot(best.dx,best.dz)<.08)return null;
  return poly.map(([x,z])=>[x+best.dx,z+best.dz]);
}
function lotusModelPlant(sites,referencePlant={}){
  if(map!=='lotus')return {};
  const groups=Object.fromEntries(Object.keys(sites).map(k=>[k,[]]));
  const marker=/bomb[_ .-]?site[_ .-]?outline|bomb[_ .-]?marking|plant[_ .-]?(?:zone|area|outline)|site[_ .-]?boundary/i;
  const temp=new T.Triangle();
  model.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes.position)return;
    let named=false;
    for(let node=mesh;node&&node!==model;node=node.parent)if(marker.test(node.name??'')){named=true;break;}
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!named&&!materials.some(m=>marker.test(m?.name??'')))return;
    const g=mesh.geometry,count=g.index?.count??g.attributes.position.count;
    for(let i=0;i+2<count;i+=3){
      if(!named&&materials.length>1){const group=g.groups.find(q=>i>=q.start&&i<q.start+q.count);if(!marker.test(materials[group?.materialIndex]?.name??''))continue;}
      readTriangle(g,i,temp);
      for(const p of [temp.a,temp.b,temp.c])p.applyMatrix4(mesh.matrixWorld);
      if(Math.abs(temp.getNormal(v()).y)<.65)continue;
      const x=(temp.a.x+temp.b.x+temp.c.x)/3,z=(temp.a.z+temp.b.z+temp.c.z)/3;
      const site=Object.entries(sites).map(([name,[sx,sz]])=>({name,d:Math.hypot(sx-x,sz-z)})).sort((a,b)=>a.d-b.d)[0];
      if(site&&site.d<30)groups[site.name].push([temp.a,temp.b,temp.c].map(p=>[p.x,p.z]));
    }
  });
  const result={};
  for(const [name,faces] of Object.entries(groups)){
    // Preserve the already-correct A zone. For B/C, tolerate small
    // unwelded seams in the model outline and align fragmented decals.
    let ring=outlineRing(faces,sites[name]);
    if(name!=='A'){
      const fine=ring??outlineRing(faces,sites[name],50)??outlineRing(faces,sites[name],20);
      ring=fine??alignLotusOutline(referencePlant[name],faces);
      if(fine)ring=alignLotusOutline(fine,faces)??fine;
    }
    if(ring)result[name]=ring;
  }
  return result;
}
let visuals=null;
if(render && map==='lotus'){
  model.updateMatrixWorld(true);
  model.traverse(node=>{node.matrixAutoUpdate=false;});
  visuals=lotusVisualBatches();
}else if(render)visuals=renderBatches(entries);
// Group static visuals into conservative spatial bounds. Three still performs
// its ordinary per-mesh frustum test within visible groups. This avoids
// visiting distant/off-screen render objects without changing camera.far.
const visualClusters=[];
const visualFrustum=new T.Frustum(),visualViewProjection=new T.Matrix4();
const lastVisualViewProjection=new T.Matrix4();
let visibilityValid=false;
if(visuals&&optimizedStaticMap){
  visuals.updateMatrixWorld(true);
  const buckets=new Map(),bounds=box(),center=v();
  for(const mesh of [...visuals.children]){
    if(!mesh.isMesh||!mesh.geometry?.attributes.position)continue;
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    if(bounds.isEmpty())continue;
    bounds.getCenter(center);
    const key=[center.x,center.y,center.z].map(n=>Math.floor(n/32)).join(',');
    let cluster=buckets.get(key);
    if(!cluster){
      const node=new T.Group();node.matrixAutoUpdate=false;
      cluster={node,bounds:box()};buckets.set(key,cluster);
      visuals.add(node);
    }
    cluster.bounds.union(bounds);
    cluster.node.add(mesh);
  }
  visualClusters.push(...buckets.values());
  visuals.updateMatrixWorld(true);
}
if(visuals){
  // These meshes are already baked into map space. A scene update can
  // skip the entire subtree until its parent or local matrix changes.
  visuals.matrixAutoUpdate=false;
  const worldMatrix=new T.Matrix4(), appliedMatrix=new T.Matrix4();
  let applied=false;
  visuals.updateMatrixWorld=function(){
    if(this.parent)worldMatrix.multiplyMatrices(this.parent.matrixWorld,this.matrix);
    else worldMatrix.copy(this.matrix);
    if(applied&&!this.matrixWorldNeedsUpdate&&appliedMatrix.equals(worldMatrix))return;
    T.Group.prototype.updateMatrixWorld.call(this,true);
    appliedMatrix.copy(this.matrixWorld);
    applied=true;
  };
}
function updateVisibility(camera){
  if(!visualClusters.length||shadowsActive)return;
  camera.updateWorldMatrix(true,false);
  visualViewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  if(visibilityValid&&lastVisualViewProjection.equals(visualViewProjection))return;
  visibilityValid=true;
  lastVisualViewProjection.copy(visualViewProjection);
  visualFrustum.setFromProjectionMatrix(visualViewProjection);
  for(const cluster of visualClusters)cluster.node.visible=visualFrustum.intersectsBox(cluster.bounds);
}
// Keep the default unlit, inexpensive map path. Only construct normals and
// shadow-aware materials if the player explicitly turns shadows on.
const shadowMaterials=new Map(), visualMaterials=new WeakMap();
let shadowsActive=false;
function shadowMaterial(mat){
  if(Array.isArray(mat))return mat.map(shadowMaterial);
  if(shadowMaterials.has(mat))return shadowMaterials.get(mat);
  const lit=mat.isShaderMaterial
    ? new T.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:T.DoubleSide})
    : new T.MeshLambertMaterial({color:mat.color?.clone()??new T.Color(0xffffff),
      map:mat.map??null,alphaMap:mat.alphaMap??null,alphaTest:mat.alphaTest??0,
      transparent:mat.transparent,opacity:mat.opacity,side:mat.side,
      vertexColors:mat.vertexColors,depthWrite:mat.depthWrite,depthTest:mat.depthTest,
      polygonOffset:mat.polygonOffset,polygonOffsetFactor:mat.polygonOffsetFactor,
      polygonOffsetUnits:mat.polygonOffsetUnits,blending:mat.blending});
  shadowMaterials.set(mat,lit);return lit;
}
function setShadows(enabled){
  enabled=!!enabled;if(!visuals||enabled===shadowsActive)return;
  shadowsActive=enabled;
  visibilityValid=false;
  if(enabled)for(const cluster of visualClusters)cluster.node.visible=true;
  visuals.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes.position)return;
    if(!visualMaterials.has(mesh))visualMaterials.set(mesh,mesh.material);
    const original=visualMaterials.get(mesh);
    if(enabled){
      if(!mesh.geometry.attributes.normal)mesh.geometry.computeVertexNormals();
      mesh.material=shadowMaterial(original);
    }else mesh.material=original;
    const mats=Array.isArray(original)?original:[original];
    mesh.castShadow=enabled&&mats.some(m=>!m.transparent||m.alphaTest>0);
    mesh.receiveShadow=enabled;
  });
}
return { hitDistance, hitSurface, resolveMovement, constrainBoundary, collisionMeshCount: entries.length, resolve, canStand, surfaceBelow, supportBelow, landingDepth, lotusModelPlant, setShadows, updateVisibility, visuals };
}
