// Optimizes the single Meshy asset beringin.glb for Quest:
//  - public/models/beringin.glb : render mesh (simplified, meshopt, webp textures <= 2K)
//  - public/models/beringin_col.glb : collision proxy (positions only, heavier simplification)
// Usage: npm run assets
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, textureCompress, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = 'beringin.glb';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; await MeshoptDecoder.ready;

async function render() {
  const doc = await io.read(SRC);
  await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.18, error: 0.02, lockBorder: false }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [2048, 2048], quality: 80 }),
    prune(), dedup(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );
  await io.write('public/models/beringin.glb', doc);
}

async function collision() {
  const doc = await io.read(SRC);
  const root = doc.getRoot();
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    for (const s of p.listSemantics()) if (s !== 'POSITION') p.setAttribute(s, null);
    p.setMaterial(null);
  }
  await doc.transform(
    prune(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.08, error: 0.01, lockBorder: false }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );
  await io.write('public/models/beringin_col.glb', doc);
}

await render();
await collision();
for (const f of ['beringin.glb', 'beringin_col.glb']) {
  const d = await io.read('public/models/' + f);
  const p = d.getRoot().listMeshes()[0].listPrimitives()[0];
  console.log(f, 'tris', (p.getIndices()?.getCount() ?? 0) / 3);
}
