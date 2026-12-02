'use strict';
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { gunzip } = require('node:zlib');
const { promisify } = require('node:util');
const unzip = promisify(gunzip);
const root = path.join(__dirname, '..');

async function loadAscentGeometry() {
  const [library, compressed, { createAscentMeshWorld }] = await Promise.all([
    readFile(path.join(root, 'vendor/ascent-gltf-r128.js'), 'utf8'),
    readFile(path.join(root, 'assets/maps/ascent-optimized-v1.glbz')),
    import('../ascent-mesh-world.mjs')
  ]);
  const context = vm.createContext({ TextDecoder, console });
  vm.runInContext(library, context, { filename: 'ascent-gltf-r128.js' });
  const { THREE } = context;
  const bytes = await unzip(compressed);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene } = await new Promise((resolve, reject) =>
    new THREE.GLTFLoader().parse(buffer, '', resolve, reject));
  const world = createAscentMeshWorld(THREE, scene, { offset: [-13, 0, 65], render: false });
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
module.exports = { loadAscentGeometry };
