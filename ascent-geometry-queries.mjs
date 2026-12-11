export function ascentGeometryQueries(THREE, world) {
  const vector = ({x,y,z}) => new THREE.Vector3(x,y,z);
  return {
    surfaceBelow: world.surfaceBelow,
    constrainBoundary(from,to){return world.constrainBoundary(vector(from),vector(to));},
    lotusModelPlant: world.lotusModelPlant,
    move(from, to, stepHeight = 0, capsuleHeight) {
      const a = vector(from), b = vector(to);
      let result;
      if (stepHeight && b.y >= a.y-.18 && b.y <= a.y+stepHeight+.001 &&
          Number.isFinite(world.supportBelow(a.x,a.z,a.y+.025,a.y-.035))) {
        const walked = world.resolveMovement(a,new THREE.Vector3(b.x,a.y,b.z),stepHeight,capsuleHeight);
        const target = walked.position.clone();
        target.y = walked.floor ? Math.max(b.y,target.y) : b.y;
        result = world.resolveMovement(walked.position,target,0,capsuleHeight);
        result.wall ||= walked.wall;
        result.floor ||= walked.floor;
      } else result = world.resolveMovement(a,b,0,capsuleHeight);
      return { ...result, position: { x: result.position.x, y: result.position.y, z: result.position.z } };
    },
    hitDistance(origin, direction, range) {
      return world.hitDistance(vector(origin), vector(direction).normalize(), range);
    }
  };
}
