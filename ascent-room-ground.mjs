'use strict';
const spawns = { 'Attacker Side Spawn': [-14,69,2.456], 'Defender Side Spawn': [4,-32,3] };
const sites = {"A":[47.999,-6.997,5.505],"B":[-44.519,-12.758,-0.48]};
// [normal axis, line, start along, end along, team, floor elevation].
const buyGates = [
  ["z",2,-27.3,-22.85,"defense",1,2],
  ["z",0.9,-5.1,5.3,"defense",2.12,0.9],
  ["z",10.1,19.5,24.5,"defense",4,10.1],
  ["z",13.5,45.35,51.1,"defense",4,13.5],
  ["z",17.5,-43.425,-33.97500000000001,"attack",1,17.5],
  ["x",-19.1,17.5,27,"attack",2,-19.1],
  ["z",22,25.85,36.74,"attack",4,21.8],
  ["x",16.8,38.4,47.7,"attack",4,16.8]
];
const gatePlanes = gates => gates.map(([axis,line,start,end,team,,endLine=line])=>{
  const [x,z,ex,ez]=axis==='x' ? [line,start,endLine,end] : [start,line,end,endLine];
  const length=Math.hypot(ex-x,ez-z);
  return {x,z,length,tx:(ex-x)/length,tz:(ez-z)/length,team};
});
const planes = gatePlanes(buyGates);
function stopAtMeshGate(planes, team, oldX, oldZ, position, radius) {
  for (const {x,z,length,tx,tz,team:side} of planes) {
    if (side !== team) continue;
    const nx=-tz, nz=tx;
    const old=(oldX-x)*nx+(oldZ-z)*nz;
    const next=(position.x-x)*nx+(position.z-z)*nz;
    const delta=next-old;
    if (Math.abs(delta)<1e-8) continue;
    const direction=Math.sign(delta);
    const edge=-direction*radius;
    if (old*direction>0 || (next-edge)*direction<=0) continue;
    const fraction=Math.max(0,(edge-old)/delta);
    const px=oldX+(position.x-oldX)*fraction;
    const pz=oldZ+(position.z-oldZ)*fraction;
    const along=(px-x)*tx+(pz-z)*tz;
    if (along < -radius || along > length+radius) continue;
    position.x-=(next-edge)*nx;
    position.z-=(next-edge)*nz;
  }
}
const spikeStart = [-14,66,2.068];
// Inner edges of the placed Bomb_Site_Outline meshes, projected onto X/Z.
const plant = {"A":[[38.219,-12.777],[57.779,-12.777],[57.779,-1.217],[38.219,-1.217]],"B":[[-52.779,-21.798],[-36.259,-21.798],[-36.259,-3.738],[-52.779,-3.738]]};
function inside(polygon,x,z) {
  let odd=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [ax,az]=polygon[j], [bx,bz]=polygon[i];
    if((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax)odd=!odd;
  }
  return odd;
}
export const ASCENT_STEP_HEIGHT = .29;
const doors = {
  A_DOOR: { box:[35.58,35.75,4,8.38,2.8,7.1], lift:4.4, hp:500, switchAt:[36.36,7.92], switchY:5.55 },
  B_DOOR: { box:[-16.78,-16.64,2.99,6.5,-12.23,-8.8], lift:3.55, hp:500, switchAt:[-32.4,-10.68], switchY:2.32 }
};
export const ASCENT_MODEL_OFFSET = [-13,0,65];

export function withAscentGeometry(legacy, mesh) {
  const map = {
    ...legacy.maps.ascent,
    labels: { ...spawns, ...sites },
    sites,
    routes: {"attack":[[[0,61],[0,60],[0,59],[0,58],[0,57],[0,56],[1,56],[2,56],[3,56],[4,56],[5,56],[6,56],[7,56],[8,56],[9,56],[10,56],[11,56],[12,56],[13,56],[14,56],[15,56],[16,56],[17,56],[18,56],[19,56],[19,55],[20,55],[20,54],[20,53],[20,52],[20,51],[20,50],[20,49],[20,48],[20,47],[20,46],[20,45],[20,44],[20,43],[20,42],[20,41],[20,40],[21,40],[22,40],[23,40],[24,40],[25,40],[26,40],[26,39],[26,38],[26,37],[26,36],[26,35],[26,34],[26,33],[26,32],[26,31],[26,30],[26,29],[26,28],[26,27],[26,26],[26,25],[26,24],[26,23],[27,23],[28,23],[29,23],[30,23],[30,22],[30,21],[30,20],[30,19],[30,18],[30,17],[30,16],[31,16],[32,16],[33,16],[34,16],[35,16],[36,16],[37,16],[38,16],[39,16],[40,16],[41,16],[42,16],[43,16],[44,16],[45,16],[46,16],[46,15],[46,14],[46,13],[46,12],[46,11],[46,10],[46,9],[46,8],[46,7],[46,6],[46,5],[46,4],[46,3],[46,2],[46,1],[46,0],[46,-1],[46,-2],[46,-3],[46,-4],[46,-5],[46,-6],[46,-7],[46,-8],[46,-9],[46,-10],[47,-10],[48,-10]],[[0,61],[0,60],[0,59],[0,58],[0,57],[0,56],[0,55],[0,54],[0,53],[-1,53],[-2,53],[-3,53],[-4,53],[-5,53],[-6,53],[-7,53],[-8,53],[-9,53],[-10,53],[-11,53],[-12,53],[-13,53],[-14,53],[-15,53],[-16,53],[-17,53],[-18,53],[-19,53],[-20,53],[-21,53],[-22,53],[-22,52],[-22,51],[-22,50],[-22,49],[-22,48],[-22,47],[-22,46],[-22,45],[-22,44],[-22,43],[-22,42],[-22,41],[-23,41],[-23,40],[-23,39],[-23,38],[-23,37],[-23,36],[-23,35],[-23,34],[-23,33],[-23,32],[-23,31],[-23,30],[-23,29],[-23,28],[-23,27],[-23,26],[-23,25],[-23,24],[-23,23],[-23,22],[-24,22],[-25,22],[-25,21],[-26,21],[-26,20],[-26,19],[-27,19],[-28,19],[-29,19],[-30,19],[-31,19],[-32,19],[-33,19],[-34,19],[-35,19],[-36,19],[-37,19],[-37,18],[-37,17],[-37,16],[-37,15],[-37,14],[-37,13],[-37,12],[-37,11],[-37,10],[-37,9],[-37,8],[-37,7],[-37,6],[-36,6],[-36,5],[-36,4],[-36,3],[-35,3],[-34,3],[-33,3],[-32,3],[-31,3],[-30,3],[-29,3],[-28,3],[-27,3],[-26,3],[-26,2],[-26,1],[-26,0],[-26,-1],[-26,-2],[-27,-2],[-28,-2],[-29,-2],[-30,-2],[-31,-2],[-32,-2],[-33,-2],[-34,-2],[-35,-2],[-36,-2],[-37,-2],[-38,-2],[-39,-2],[-40,-2],[-41,-2],[-42,-2],[-43,-2],[-44,-2],[-45,-2],[-46,-2],[-47,-2]]],"defense":[[[-7,-30],[-8,-30],[-9,-30],[-10,-30],[-11,-30],[-12,-30],[-13,-30],[-14,-30],[-15,-30],[-16,-30],[-17,-30],[-18,-30],[-19,-30],[-20,-30],[-21,-30],[-22,-30],[-23,-30],[-24,-30],[-25,-30],[-26,-30],[-26,-29],[-26,-28],[-26,-27],[-26,-26],[-26,-25],[-26,-24],[-26,-23],[-26,-22],[-26,-21],[-26,-20],[-26,-19],[-26,-18],[-26,-17],[-26,-16],[-26,-15],[-26,-14],[-26,-13],[-26,-12],[-26,-11],[-26,-10],[-26,-9],[-26,-8],[-26,-7],[-26,-6],[-26,-5],[-26,-4],[-26,-3],[-26,-2],[-26,-1],[-26,0],[-26,1],[-26,2],[-26,3],[-27,3],[-28,3],[-29,3],[-30,3],[-31,3],[-32,3],[-33,3],[-34,3],[-35,3],[-36,3],[-36,4],[-36,5],[-36,6],[-37,6],[-37,7],[-37,8],[-37,9],[-37,10],[-37,11],[-37,12],[-37,13],[-37,14],[-37,15],[-37,16],[-37,17],[-37,18],[-37,19],[-36,19],[-35,19],[-34,19],[-33,19],[-32,19],[-31,19],[-30,19],[-29,19],[-28,19],[-27,19],[-26,19],[-26,20],[-26,21],[-25,21],[-25,22],[-24,22],[-23,22],[-23,23],[-23,24],[-23,25],[-23,26],[-23,27],[-23,28],[-23,29],[-23,30],[-23,31],[-23,32],[-23,33],[-23,34],[-23,35],[-23,36],[-23,37],[-23,38],[-23,39],[-23,40],[-23,41],[-22,41],[-22,42],[-22,43],[-22,44],[-22,45],[-22,46],[-22,47],[-22,48],[-22,49],[-22,50],[-22,51],[-22,52],[-22,53],[-21,53],[-20,53],[-19,53],[-18,53],[-17,53],[-16,53],[-15,53],[-14,53],[-13,53],[-12,53],[-11,53],[-10,53],[-9,53],[-8,53],[-7,53],[-6,53],[-5,53],[-4,53],[-3,53],[-2,53],[-1,53],[0,53],[1,53],[2,53],[3,53],[3,54],[3,55],[3,56],[4,56],[5,56],[6,56],[7,56],[8,56],[9,56],[10,56],[11,56],[12,56],[13,56],[14,56],[15,56],[16,56],[17,56],[18,56],[19,56],[19,55],[20,55],[20,54],[20,53],[20,52],[20,51],[20,50],[20,49],[20,48],[20,47],[20,46],[20,45],[20,44],[20,43],[20,42],[20,41],[20,40],[21,40],[22,40],[23,40],[24,40],[25,40],[26,40],[26,39],[26,38],[26,37],[26,36],[26,35],[26,34],[26,33],[26,32],[26,31],[26,30],[26,29],[26,28],[26,27],[26,26],[26,25],[26,24],[26,23],[27,23],[28,23],[29,23],[30,23],[30,22],[30,21],[30,20],[30,19],[30,18],[30,17],[30,16],[31,16],[32,16],[33,16],[34,16],[35,16],[36,16],[37,16],[38,16],[39,16],[40,16],[41,16],[42,16],[43,16],[44,16],[45,16],[46,16],[46,15],[46,14],[46,13],[46,12],[46,11],[46,10],[46,9],[46,8],[46,7],[46,6],[46,5],[46,4],[46,3],[46,2],[46,1],[46,0],[46,-1],[46,-2],[46,-3],[46,-4],[46,-5],[46,-6],[46,-7],[46,-8],[46,-9],[46,-10],[47,-10],[48,-10]],[[-7,-30],[-8,-30],[-9,-30],[-10,-30],[-11,-30],[-12,-30],[-13,-30],[-14,-30],[-15,-30],[-16,-30],[-17,-30],[-18,-30],[-19,-30],[-20,-30],[-21,-30],[-22,-30],[-23,-30],[-24,-30],[-25,-30],[-26,-30],[-26,-29],[-26,-28],[-26,-27],[-26,-26],[-26,-25],[-26,-24],[-26,-23],[-26,-22],[-27,-22],[-27,-21],[-28,-21],[-29,-21],[-30,-21],[-30,-20],[-30,-19],[-30,-18],[-30,-17],[-30,-16],[-30,-15],[-30,-14],[-30,-13],[-30,-12],[-30,-11],[-30,-10],[-30,-9],[-30,-8],[-30,-7],[-30,-6],[-30,-5],[-30,-4],[-30,-3],[-30,-2],[-31,-2],[-32,-2],[-33,-2],[-34,-2],[-35,-2],[-36,-2],[-37,-2],[-38,-2],[-39,-2],[-40,-2],[-41,-2],[-42,-2],[-43,-2],[-44,-2],[-45,-2],[-46,-2],[-47,-2]]]},
    plant,
    outlines: [],
    blockers: [],
  };
  function height(id,x,z) {
    if (id !== 'ascent') return legacy.height(id,x,z);
    const y = mesh.surfaceBelow(x,z,8,-5);
    return Number.isFinite(y) ? y : -5;
  }
  return {
    ...legacy,
    maps: { ...legacy.maps, ascent: map },
    gates: { ...legacy.gates, ascent: buyGates },
    interactives: { ...legacy.interactives, ascent: doors },
    spawnPoint(id, team, slot = 0) {
      if (id !== 'ascent') return null;
      const [x,z,y] = spawns[team === 'attack' ? 'Attacker Side Spawn' : 'Defender Side Spawn'];
      const dx = [0,-.95,.95,-1.9,1.9][slot % 5];
      for (const [px,pz] of [[x+dx,z],[x+dx,z-.75],[x+dx,z+.75],[x,z]]) {
        const floor = mesh.surfaceBelow(px,pz,y+.75,y-.7);
        if (!Number.isFinite(floor)) continue;
        const p = {x:px,y:floor+.035,z:pz};
        const contact = mesh.move(p,p);
        const eye = mesh.hitDistance({x:px,y:p.y+.1,z:pz},{x:0,y:1,z:0},1.65);
        if (!contact.wall && !contact.ceiling && eye>=1.65 &&
            Math.hypot(contact.position.x-p.x,contact.position.y-p.y,contact.position.z-p.z)<.02)
          return [px,pz,p.y];
      }
      return null;
    },
    height,
    spikeSpawnPoint: id => id === 'ascent' ? spikeStart : null,
    geometryVersion: id => id === 'ascent' ? 'ascent-model-v1' : undefined,
    stopAtGate(id,...args) {
      if (id === 'ascent') return stopAtMeshGate(planes,...args);
      return legacy.stopAtGate(id,...args);
    },
    resolve(id,position,y,radius) {
      if (id !== 'ascent') return legacy.resolve(id,position,y,radius);
      const point = {x:position.x,y,z:position.z};
      const hit = mesh.move(point,point);
      position.x = hit.position.x;
      position.z = hit.position.z;
    },
    constrainBoundary(id,from,to){
      return id==='ascent'?mesh.constrainBoundary(from,to):legacy.constrainBoundary?.(id,from,to);
    },
    moveBetween(id,from,to,capsuleHeight) {
      return id === 'ascent' ? mesh.move(from,to,ASCENT_STEP_HEIGHT,capsuleHeight).position : null;
    },
    hitDistance(id,x,y,z,dx,dy,dz,range) {
      if (id !== 'ascent') return legacy.hitDistance(id,x,y,z,dx,dy,dz,range);
      return mesh.hitDistance({x,y,z},{x:dx,y:dy,z:dz},range);
    },
    siteAt(id,x,z,y) {
      if (id !== 'ascent') return legacy.siteAt(id,x,z,y);
      for (const [name,[,,floor]] of Object.entries(sites)) {
        if (!inside(plant[name],x,z) || Math.abs(y-floor)>1.25) continue;
        const surface=mesh.surfaceBelow(x,z,y+.08,y-.18);
        if (Number.isFinite(surface)) return name;
      }
      return null;
    }
  };
}

export function getAscentLayout() {
  return {gates: buyGates.map(row=>[...row]), plant: Object.fromEntries(Object.entries(plant).map(([key,points])=>[key,points.map(point=>[...point])])), sites: Object.fromEntries(Object.entries(sites).map(([key,point])=>[key,[...point]]))};
}

export const HAVEN_MODEL_OFFSET = [-15,0,68];
const havenSites = {"A":[51.348,-27.347,3.002],"B":[4.009,-25.051,3.001],"C":[-41.902,-28.873,2]};
const havenPlant = {"A":[[43.749,-20.917],[43.749,-33.776],[43.764,-33.88],[43.805,-33.943],[43.868,-33.984],[43.972,-33.999],[56.724,-33.999],[56.828,-33.984],[56.892,-33.943],[58.89,-31.895],[58.931,-31.831],[58.946,-31.726],[58.946,-20.918],[58.931,-20.814],[58.89,-20.751],[58.827,-20.71],[58.724,-20.695],[43.971,-20.695],[43.868,-20.71],[43.805,-20.751],[43.764,-20.814]],"B":[[11.255,-31.326],[11.255,-18.776],[11.248,-18.705],[11.23,-18.647],[11.199,-18.608],[11.159,-18.577],[11.102,-18.557],[11.032,-18.551],[-3.019,-18.551],[-3.09,-18.558],[-3.147,-18.577],[-3.187,-18.607],[-3.218,-18.648],[-3.237,-18.705],[-3.243,-18.775],[-3.243,-31.326],[-3.236,-31.397],[-3.218,-31.454],[-3.187,-31.494],[-3.147,-31.525],[-3.089,-31.545],[-3.019,-31.551],[11.032,-31.551],[11.102,-31.544],[11.16,-31.525],[11.199,-31.494],[11.23,-31.454],[11.25,-31.396]],"C":[[-51.61,-35.665],[-32.069,-35.665],[-32.069,-22.082],[-45.694,-22.082],[-45.694,-28.165],[-45.902,-28.332],[-50.61,-28.332],[-50.652,-29.915],[-50.86,-30.082],[-51.61,-30.082]]};
const havenSpawns = {'Attacker Side Spawn':[0,43.5,2.7], 'Defender Side Spawn':[24.1,-59,3]};
const havenGates = [
  ["z",-9.9,-44.12,-38.88,"attack",1.76,-9.9],
  ["z",12,-31.3,-31.3,"attack",1,23.6],
  ["z",-9.15,-19.12,-7.88,"defense",1],
  ["z",19.8,-12.05,-1.2799999999999994,"attack",1,19.8],
  ["z",9.259999999999998,8.3,8.3,"attack",3,13.940000000000001],
  ["z",-14.19,0.87,5.13,"defense",3],
  ["z",13.2,17.66,20.94,"attack",3,13.2],
  ["x",35.6,-16.14,-11.86,"defense",2.15],
  ["z",-7.82,49.88,55.13,"attack",1.18]
];
export const PEARL_MODEL_OFFSET=[-48,0,0];
// Lotus plant boundaries traced from the registered original minimap; X/Z in mesh world units.
export function getLotusLayout(){return {"map":"lotus","sites":{"A":[25.79,55.24,3],"B":[7.11,-2.82,2],"C":[2.33,-45.51,2.64]},"plant":{"A":[[30.18,51.151],[30.15,60.178],[27.96,60.444],[27.952,62.906],[30.14,62.914],[30.132,65.376],[14.813,65.324],[14.843,56.571],[15.663,56.573],[15.653,59.582],[21.945,59.604],[21.973,51.397],[15.681,51.376],[15.672,54.111],[14.851,54.109],[14.875,46.996],[24.723,47.029]],"B":[[13.945,-1.7],[13.925,4.045],[12.284,4.039],[12.288,2.945],[9.005,2.934],[9.001,4.028],[5.719,4.017],[5.694,11.403],[4.871,12.221],[3.507,11.122],[3.563,-5.564],[9.581,-5.544],[9.568,-1.714]],"C":[[9.725,-48.218],[9.708,-43.294],[6.152,-43.306],[6.146,-41.665],[-2.881,-41.695],[-2.859,-48.26],[-0.67,-48.253],[-0.643,-56.46],[4.828,-56.441],[4.801,-48.235]]},"spawns":{"attack":[-48.4,8.3,3.02],"defense":[43.4,21.8,5.27]},"gates":[["z",-11.3,-50.30000000000001,-32.099999999999994,"attack",3.02,-11.3],["z",23.3,-26,-26,"attack",3.02,31.099999999999998],["z",33,6.8,6.8,"attack",3.02,46.400000000000006],["z",59.39999999999999,7.8,7.8,"attack",3.02,68.8],["z",27.2,2.1000000000000005,6.099999999999999,"attack",3.02,27.2],["z",27.5,2.0999999999999996,6.1,"attack",3.02,27.5],["z",-7.9,-3.6000000000000005,-3.5999999999999996,"attack",3.02,3.0999999999999996],["z",2.8500000000000014,-32.8,-32.8,"attack",3.02,11.75],["z",-37.7,-13.9,-3.9000000000000004,"attack",3.02,-37.7]]};}
export function withLotusGeometry(legacy,mesh,layout){
  const defaults=getLotusLayout(), settings=layout?.map==='lotus'?layout:defaults;
  const spawns={'Attacker Side Spawn':settings.spawns.attack,'Defender Side Spawn':settings.spawns.defense};
  const derived=mesh.lotusModelPlant?.(defaults.sites,defaults.plant)??{};
  const plant={...defaults.plant,...derived};
  const sites={...defaults.sites};
  for(const [name,ring] of Object.entries(derived)){
    const [oldX,oldZ,refY]=sites[name];
    let x=oldX,z=oldZ;
    if(!inside(ring,x,z)){
      const mean=ring.reduce(([a,b],[px,pz])=>[a+px/ring.length,b+pz/ring.length],[0,0]);
      if(inside(ring,...mean)){[x,z]=mean;}
      else{
        const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
        const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
        let best=Infinity;
        for(let i=1;i<20;i++)for(let j=1;j<20;j++){
          const px=minX+(maxX-minX)*i/20,pz=minZ+(maxZ-minZ)*j/20;
          const d=Math.hypot(px-oldX,pz-oldZ);
          if(d<best&&inside(ring,px,pz)){best=d;x=px;z=pz;}
        }
      }
    }
    const y=mesh.surfaceBelow(x,z,refY+1.15,refY-1.65);
    sites[name]=[x,z,Number.isFinite(y)?y:refY];
  }
  globalThis.console?.info('[Lotus] plant boundaries:',Object.keys(sites).map(name=>name+':'+(derived[name]?'3D model':'fallback')).join(', '));
  return withSiteGeometry(legacy,mesh,'lotus',sites,plant,spawns,settings.gates);
}
export function getPearlLayout(){
  return {map:'pearl',sites:{A:[29.6,48.4,3],B:[18.3,-38.1,2.5]},
    plant:{A:[[21.21,40.53],[37.96,40.53],[37.96,49.52],[35.09,52.29],[25.28,52.29],[25.28,56.24],[21.21,56.24]],B:[[10.61,-44.05],[25.89,-44.05],[25.89,-32.19],[12.86,-32.19],[12.86,-34.48],[10.61,-34.48]]},
    spawns:{attack:[-48.4,6.6,10],defense:[60.1,11.6,4]},
    gates:[
      ["z",-17.25,-16.8,-16.8,"attack",10,-5.350000000000001],
      ["z",-58.35,4.099999999999999,4.1000000000000005,"defense",4,-42.050000000000004],
      ["z",-1.9,0.05000000000000071,12.149999999999999,"attack",4,-1.9],
      ["z",-32.849999999999994,-32.3,-32.3,"attack",4,-18.750000000000007],
      ["z",20.049999999999997,5.799999999999999,5.800000000000001,"attack",4,35.95],
      ["z",21.8,-27.849999999999998,-19.750000000000004,"attack",4,21.8],
      ["z",27.35000000000001,-11.1,-11.1,"attack",4,40.05],
      ["z",41.4,15,15,"attack",4,49.4]
    ]};
}
export function withPearlGeometry(legacy,mesh,layout=getPearlLayout()){
  const {sites}=getPearlLayout();
  const spawns={'Attacker Side Spawn':layout.spawns.attack,'Defender Side Spawn':layout.spawns.defense};
  return withSiteGeometry(legacy,mesh,'pearl',sites,layout.plant,spawns,layout.gates);
}
export function withHavenGeometry(legacy,mesh){
  return withSiteGeometry(legacy,mesh,'haven',havenSites,havenPlant,havenSpawns,havenGates);
}
function withSiteGeometry(legacy,mesh,id,sites,plant,spawns,gates) {
  const planes=gatePlanes(gates);
  const matches = map => map === id;
  const labels = {...spawns,...sites};
  const routes = team => Object.values(sites).map(site=>[spawns[team+' Side Spawn'],site]);
  const ground = (x,z,top=11,bottom=-6) => mesh.surfaceBelow(x,z,top,bottom);
  // The original marker heights are reference elevations, not a flat plane.
  // Use the actual floor triangles within each site's elevation band.
  const siteFloorCache=new Map();
  function plantFloorAt(name,x,z){
    const ref=sites[name]?.[2];
    if(!Number.isFinite(ref))return -Infinity;
    if(id!=='lotus')return ref;
    const key=name+':'+x+':'+z;
    if(siteFloorCache.has(key))return siteFloorCache.get(key);
    const floor=ground(x,z,ref+1.15,ref-1.65);
    if(siteFloorCache.size>=768)siteFloorCache.clear();
    siteFloorCache.set(key,floor);
    return floor;
  }
  return {
    ...legacy,
    maps: {...legacy.maps, [id]:{...legacy.maps[id],labels,sites:sites,plant:plant,
      routes:{attack:routes('Attacker'),defense:routes('Defender')},outlines:[],blockers:[]}},
    gates: {...legacy.gates,[id]:gates},
    // The Lotus A-Link opening is derived from the existing entry/antechamber mesh.
    interactives: {...legacy.interactives,[id]:id==='lotus'?{
      LOTUS_A_LINK_WALL:{box:[3.0,5.32,2.98,5.72,28.28,28.66],hp:400,kind:'stone'}
    }:{}},
    geometryVersion: map => matches(map) ? id+'-model-v1' : legacy.geometryVersion?.(map),
    stopAtGate(map,...args){return matches(map)?stopAtMeshGate(planes,...args):legacy.stopAtGate(map,...args);},
    height(map,x,z){if(!matches(map))return legacy.height(map,x,z);const y=ground(x,z);return Number.isFinite(y)?y:-5;},
    spawnPoint(map,team,slot=0){
      if(!matches(map))return legacy.spawnPoint?.(map,team,slot);
      const [x,z,y]=spawns[team==='attack'?'Attacker Side Spawn':'Defender Side Spawn'];
      const dx=[0,-.95,.95,-1.9,1.9][slot%5];
      for(const [px,pz] of [[x+dx,z],[x+dx,z-1],[x+dx,z+1],[x,z]]){
        const floor=ground(px,pz,y+1.3,y-1.3);
        if(!Number.isFinite(floor))continue;
        const p={x:px,y:floor+.035,z:pz},hit=mesh.move(p,p);
        if(!hit.wall&&!hit.ceiling&&Math.hypot(hit.position.x-p.x,hit.position.y-p.y,hit.position.z-p.z)<.025)return [px,pz,p.y];
      }
      return null;
    },
    resolve(map,pos,y,radius){
      if(!matches(map))return legacy.resolve(map,pos,y,radius);
      const p={x:pos.x,y,z:pos.z},hit=mesh.move(p,p);
      pos.x=hit.position.x;pos.z=hit.position.z;
    },
    constrainBoundary(map,from,to){
      return matches(map)?mesh.constrainBoundary(from,to):legacy.constrainBoundary?.(map,from,to);
    },
    moveBetween(map,from,to,capsuleHeight){return matches(map)?mesh.move(from,to,ASCENT_STEP_HEIGHT,capsuleHeight).position:legacy.moveBetween?.(map,from,to,capsuleHeight);},
    hitDistance(map,x,y,z,dx,dy,dz,range){return matches(map)?mesh.hitDistance({x,y,z},{x:dx,y:dy,z:dz},range):legacy.hitDistance(map,x,y,z,dx,dy,dz,range);},
    plantFloorAt(map,name,x,z){
      return matches(map)?plantFloorAt(name,x,z):legacy.plantFloorAt?.(map,name,x,z);
    },
    siteAt(map,x,z,y){
      if(!matches(map))return legacy.siteAt(map,x,z,y);
      for(const [name,[,,floor]] of Object.entries(sites)){
        if(!inside(plant[name],x,z))continue;
        if(id==='lotus'){
          const actual=plantFloorAt(name,x,z);
          if(Number.isFinite(actual)&&Math.abs(y-actual)<=.22&&
             Number.isFinite(ground(x,z,y+.08,y-.24)))return name;
        }else if(Math.abs(y-floor)<.8&&Number.isFinite(ground(x,z,y+.08,y-.18)))return name;
      }
      return null;
    }
  };
}

export function getHavenLayout() {
  return {gates: havenGates.map(row=>[...row]), plant:Object.fromEntries(Object.entries(havenPlant).map(([name,points])=>[name,points.map(point=>[...point])])), sites:Object.fromEntries(Object.entries(havenSites).map(([name,point])=>[name,[...point]]))};
}
