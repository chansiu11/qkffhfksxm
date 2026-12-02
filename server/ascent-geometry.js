'use strict';
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { gunzip } = require('node:zlib');
const { promisify } = require('node:util');
const unzip = promisify(gunzip);
const root = path.join(__dirname, '..');

async function loadAscentGeometry() {
  const [library, compressed, { createAscentMeshWorld }, { ASCENT_MODEL_OFFSET }, { ascentGeometryQueries }] = await Promise.all([
    readFile(path.join(root, 'vendor/ascent-gltf-r128.js'), 'utf8'),
    readFile(path.join(root, 'assets/maps/ascent-optimized-v1.glbz')),
    import('../ascent-mesh-world.mjs'),
    import('../ascent-room-ground.mjs'),
    import('../ascent-geometry-queries.mjs')
  ]);
  const context = vm.createContext({ TextDecoder, console });
  vm.runInContext(library, context, { filename: 'ascent-gltf-r128.js' });
  const { THREE } = context;
  const bytes = await unzip(compressed);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene } = await new Promise((resolve, reject) =>
    new THREE.GLTFLoader().parse(buffer, '', resolve, reject));
  const world = createAscentMeshWorld(THREE, scene, { offset: ASCENT_MODEL_OFFSET, render: false, radius: .38 });
  return ascentGeometryQueries(THREE, world);
}
module.exports = { loadAscentGeometry };
