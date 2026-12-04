import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { OcctKernel } from 'occt-wasm';
import {
  mesh,
  meshEdges,
  OcctWasmAdapter,
  prewarm,
  registerKernel,
  toBufferGeometryData,
  toLineGeometryData,
} from 'brepjs';
import { DEFAULT_CONFIG } from '../src/cad/params';
import { buildPartById, getActivePartIds, type PartId } from '../src/cad/parts';
import type { SerializedPartMesh } from '../src/cad/cadWorker';
import { encodePrebuiltMeshes, geometryFingerprint } from '../src/cad/prebuiltMeshes';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const OUT_FILE = path.join(ROOT_DIR, 'src', 'assets', 'prebuilt-default-meshes.bfm');

async function main() {
  const t0 = performance.now();
  const kernel = await OcctKernel.init();
  registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));
  prewarm();

  const ids = getActivePartIds(DEFAULT_CONFIG);
  const parts: Partial<Record<PartId, SerializedPartMesh>> = {};

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const p0 = performance.now();
    const built = buildPartById(DEFAULT_CONFIG, id);
    const shapeMesh = mesh(built.solid, { tolerance: 0.16, angularTolerance: 0.35, cache: false });
    const buf = toBufferGeometryData(shapeMesh);
    const edgeMesh = meshEdges(built.solid, { tolerance: 0.2, angularTolerance: 0.45, cache: false });
    const lineBuf = toLineGeometryData(edgeMesh);

    parts[id] = {
      id: built.id,
      volumeMm3: built.volumeMm3,
      bbox: built.bbox,
      position: buf.position,
      normal: buf.normal,
      index: buf.index,
      edgePosition: lineBuf.position,
    };
    console.log(
      `[${i + 1}/${ids.length}] ${id}: ${(built.volumeMm3 / 1000).toFixed(2)} cm³ (${(
        performance.now() - p0
      ).toFixed(0)} ms)`
    );
  }

  const fingerprint = geometryFingerprint(DEFAULT_CONFIG);
  const raw = encodePrebuiltMeshes(fingerprint, parts);
  const gzipped = zlib.gzipSync(raw, { level: 9 });

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, gzipped);

  console.log(
    `\nPrebuilt ${ids.length} default parts -> ${path.relative(ROOT_DIR, OUT_FILE)}\n` +
      `Raw: ${(raw.byteLength / (1024 * 1024)).toFixed(2)} MiB | Gzipped: ${(
        gzipped.byteLength / (1024 * 1024)
      ).toFixed(2)} MiB | Elapsed: ${((performance.now() - t0) / 1000).toFixed(2)}s`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
