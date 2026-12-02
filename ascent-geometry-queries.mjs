export function ascentGeometryQueries(THREE, world) {
  const vector = ({x,y,z}) => new THREE.Vector3(x,y,z);
  return {
    surfaceBelow: world.surfaceBelow,
    move(from, to) {
      const result = world.resolveMovement(vector(from), vector(to));
      return { ...result, position: { x: result.position.x, y: result.position.y, z: result.position.z } };
    },
    hitDistance(origin, direction, range) {
      return world.hitDistance(vector(origin), vector(direction).normalize(), range);
    }
  };
}
