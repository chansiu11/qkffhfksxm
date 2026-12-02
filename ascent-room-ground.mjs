'use strict';
const spawns = { 'Attacker Side Spawn': [0,61,3], 'Defender Side Spawn': [-7,-30,2.30031] };
const sites = { A: [48,-10,5], B: [-47,-2,1.5] };
export const ASCENT_MODEL_OFFSET = [-13,0,65];

export function withAscentGeometry(legacy, mesh) {
  const map = {
    ...legacy.maps.ascent,
    labels: { ...spawns, ...sites },
    sites,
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
    gates: { ...legacy.gates, ascent: [] },
    interactives: { ...legacy.interactives, ascent: {} },
    height,
    stopAtGate(id,...args) {
      if (id !== 'ascent') return legacy.stopAtGate(id,...args);
    },
    resolve(id,position,y,radius) {
      if (id !== 'ascent') return legacy.resolve(id,position,y,radius);
      const point = {x:position.x,y,z:position.z};
      const hit = mesh.move(point,point);
      position.x = hit.position.x;
      position.z = hit.position.z;
    },
    moveBetween(id,from,to) {
      return id === 'ascent' ? mesh.move(from,to).position : null;
    },
    hitDistance(id,x,y,z,dx,dy,dz,range) {
      if (id !== 'ascent') return legacy.hitDistance(id,x,y,z,dx,dy,dz,range);
      return mesh.hitDistance({x,y,z},{x:dx,y:dy,z:dz},range);
    },
    siteAt(id,x,z,y) {
      if (id !== 'ascent') return legacy.siteAt(id,x,z,y);
      for (const [name,[cx,cz,floor]] of Object.entries(sites)) {
        if (Math.abs(x-cx)<=2 && Math.abs(z-cz)<=2 && Math.abs(y-floor)<=1.25) return name;
      }
      return null;
    }
  };
}
