import JSZip from 'jszip';
import occtWasmUrl from 'occt-wasm/dist/occt-wasm.wasm?url';
import { OcctKernel } from 'occt-wasm';
import {
  exportSTEP,
  exportSTL,
  mesh,
  meshEdges,
  OcctWasmAdapter,
  prewarm,
  registerKernel,
  toBufferGeometryData,
  toLineGeometryData,
  unwrap,
} from 'brepjs';
import { findSwatchById, getPrinterFilamentInfo } from './materials';
import { computeDerivedSpecs, getToolheadMapping, type LegoTableConfig } from './params';
import {
  buildPartById,
  type BuiltPart,
  getActivePartIds,
  getSnapmakerU1PrintPlan,
  type PartId,
} from './parts';
import { buildMultiMaterial3MF } from './export3mf';

export interface SerializedPartMesh {
  id: PartId;
  volumeMm3: number;
  bbox: BuiltPart['bbox'];
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  edgePosition: Float32Array;
}

export type WorkerRequest =
  | { type: 'buildAll'; requestId: number; config: LegoTableConfig }
  | { type: 'exportPart'; requestId: number; config: LegoTableConfig; partId: PartId; format: 'stl' | 'step' | '3mf' }
  | { type: 'exportAllZip'; requestId: number; config: LegoTableConfig };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'progress'; requestId: number; completed: number; total: number; currentPart: PartId }
  | { type: 'buildAllResult'; requestId: number; parts: Partial<Record<PartId, SerializedPartMesh>>; elapsedMs: number }
  | { type: 'exportResult'; requestId: number; filename: string; blob: Blob }
  | { type: 'error'; requestId?: number; message: string };

let kernelReadyPromise: Promise<void> | null = null;
const partCache = new Map<string, BuiltPart>();

async function ensureKernel(): Promise<void> {
  if (!kernelReadyPromise) {
    kernelReadyPromise = (async () => {
      const kernel = await OcctKernel.init({ wasm: occtWasmUrl });
      registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));
      prewarm();
    })();
  }
  return kernelReadyPromise;
}

function cacheKeyFor(config: LegoTableConfig, partId: PartId): string {
  // Include only geometric parameters affecting B-Rep geometry (not colors/shelf box count)
  return JSON.stringify({
    partId,
    plateType: config.plateType,
    gridPlatesX: config.gridPlatesX,
    gridPlatesY: config.gridPlatesY,
    plywoodThicknessMm: config.plywoodThicknessMm,
    studPattern: config.studPattern,
    studDiameterMm: config.studDiameterMm,
    studHeightMm: config.studHeightMm,
    tileThicknessMm: config.tileThicknessMm,
    boxDensity: config.boxDensity,
    boxDepthMm: config.boxDepthMm,
    boxOuterRadiusMm: config.boxOuterRadiusMm,
    boxHeightMm: config.boxHeightMm,
    boxBottomScoopRadiusMm: config.boxBottomScoopRadiusMm,
    boxCornerFins: config.boxCornerFins,
    boxBottomMesh: config.boxBottomMesh,
    boxMeshPattern: config.boxMeshPattern,
    boxWallMm: config.boxWallMm,
    boxDividers: config.boxDividers,
    clipMountMode: config.clipMountMode,
    railClutchClearanceMm: config.railClutchClearanceMm,
    tpuSnapPreloadMm: config.tpuSnapPreloadMm,
    shelfBoxesPerTier: config.shelfBoxesPerTier,
    shelfStyle: config.shelfStyle,
  });
}

function getOrBuildPart(config: LegoTableConfig, partId: PartId): BuiltPart {
  const key = cacheKeyFor(config, partId);
  const cached = partCache.get(key);
  if (cached) return cached;
  if (partCache.size > 48) {
    partCache.clear();
  }
  const built = buildPartById(config, partId);
  partCache.set(key, built);
  return built;
}

function serializePartForViewport(built: BuiltPart): SerializedPartMesh {
  const shapeMesh = mesh(built.solid, { tolerance: 0.16, angularTolerance: 0.35, cache: false });
  const buf = toBufferGeometryData(shapeMesh);
  const edgeMesh = meshEdges(built.solid, { tolerance: 0.2, angularTolerance: 0.45, cache: false });
  const lineBuf = toLineGeometryData(edgeMesh);

  return {
    id: built.id,
    volumeMm3: built.volumeMm3,
    bbox: built.bbox,
    position: buf.position,
    normal: buf.normal,
    index: buf.index,
    edgePosition: lineBuf.position,
  };
}

async function exportMultiMaterialPairBlob(
  config: LegoTableConfig,
  rigidId: PartId,
  tpuId: PartId,
  rigidPartName: string,
  tpuPartName: string,
  assemblyName: string,
  bedCenterOffset: [number, number, number]
): Promise<Blob> {
  const rigid = getOrBuildPart(config, rigidId);
  const tpu = getOrBuildPart(config, tpuId);
  const rigidMesh = mesh(rigid.solid, { tolerance: 0.06, angularTolerance: 0.3, cache: false });
  const tpuMesh = mesh(tpu.solid, { tolerance: 0.06, angularTolerance: 0.3, cache: false });

  const rigidSwatch = findSwatchById(config.boxRigidColorId);
  const tpuSwatch = findSwatchById(config.boxTpuColorId);
  const rigidInfo = getPrinterFilamentInfo(config.printerProfile, config.boxRigidMaterial);
  const tpuInfo = getPrinterFilamentInfo(config.printerProfile, config.boxTpuMaterial);

  return buildMultiMaterial3MF(
    [
      {
        name: rigidPartName,
        materialName: `T1_${rigidInfo.shortLabel}_${rigidSwatch?.name ?? 'Orange'}`,
        colorHex: rigidSwatch?.hex ?? '#FB7E1B',
        vertices: rigidMesh.vertices,
        triangles: rigidMesh.triangles,
      },
      {
        name: tpuPartName,
        materialName: `T2_${tpuInfo.shortLabel}_${tpuSwatch?.name ?? 'Yellow'}`,
        colorHex: tpuSwatch?.hex ?? '#F5CE00',
        vertices: tpuMesh.vertices,
        triangles: tpuMesh.triangles,
      },
    ],
    assemblyName,
    bedCenterOffset
  );
}

async function exportMultiMaterialBoxBlob(config: LegoTableConfig): Promise<Blob> {
  const specs = computeDerivedSpecs(config);
  const cx = specs.printer.bedXMm * 0.5;
  const cy = Math.max(60, specs.printer.bedYMm * 0.5 - specs.boxTotalDepthMm * 0.5);
  return exportMultiMaterialPairBlob(
    config,
    'box_rigid_body',
    'box_tpu_insert',
    'box_rigid_body_T1',
    'box_tpu_insert_T2',
    `Detachable_LEGO_Box_${config.boxDensity}_R${config.boxOuterRadiusMm}`,
    [cx, cy, 0]
  );
}

async function exportMultiMaterialTestClutchBlob(config: LegoTableConfig): Promise<Blob> {
  const specs = computeDerivedSpecs(config);
  return exportMultiMaterialPairBlob(
    config,
    'test_box_clutch_rigid',
    'test_box_clutch_tpu',
    'test_box_clutch_rigid_T1',
    'test_box_clutch_tpu_T2',
    'Test_Box_Rail_Clutch_Coupon',
    [specs.printer.bedXMm * 0.5, specs.printer.bedYMm * 0.5, 0]
  );
}

async function exportSingle3mfBlob(config: LegoTableConfig, partId: PartId): Promise<Blob> {
  const part = getOrBuildPart(config, partId);
  const m = mesh(part.solid, { tolerance: 0.06, angularTolerance: 0.3, cache: false });
  const specs = computeDerivedSpecs(config);
  const plaInfo = getPrinterFilamentInfo(config.printerProfile, 'PLA_SNAPSPEED');
  let colorHex = specs.colors.studTileHex;
  let matName = `T3_${plaInfo.shortLabel}_${specs.colors.studTileName}`;

  if (partId.startsWith('stud_tile') || partId === 'test_stud_swatch' || partId === 'tile_alignment_jig') {
    colorHex = specs.colors.studTileHex;
    matName = `T3_${plaInfo.shortLabel}_${specs.colors.studTileName}`;
  } else if (partId.startsWith('shelf')) {
    colorHex = specs.colors.shelfPartHex;
    matName = `T3_${plaInfo.shortLabel}_${specs.colors.shelfPartName}`;
  } else if (partId.includes('rail') || partId === 'dovetail_corner_cap') {
    colorHex = specs.colors.railHex;
    matName = `T3_${plaInfo.shortLabel}_${specs.colors.railName}`;
  } else if (partId === 'box_tpu_insert' || partId === 'test_box_clutch_tpu') {
    const tpuInfo = getPrinterFilamentInfo(config.printerProfile, config.boxTpuMaterial);
    colorHex = specs.colors.boxTpuHex;
    matName = `T2_${tpuInfo.shortLabel}_${specs.colors.boxTpuName}`;
  } else if (partId === 'box_rigid_body' || partId === 'test_box_clutch_rigid') {
    const rigidInfo = getPrinterFilamentInfo(config.printerProfile, config.boxRigidMaterial);
    colorHex = specs.colors.boxRigidHex;
    matName = `T1_${rigidInfo.shortLabel}_${specs.colors.boxRigidName}`;
  }

  return buildMultiMaterial3MF(
    [
      {
        name: partId,
        materialName: matName,
        colorHex,
        vertices: m.vertices,
        triangles: m.triangles,
      },
    ],
    partId,
    [
      specs.printer.bedXMm * 0.5 - (part.bbox.xMin + part.bbox.xMax) * 0.5,
      specs.printer.bedYMm * 0.5 - (part.bbox.yMin + part.bbox.yMax) * 0.5,
      0,
    ]
  );
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    await ensureKernel();

    if (req.type === 'buildAll') {
      const t0 = performance.now();
      const ids = getActivePartIds(req.config);
      const resultParts: Partial<Record<PartId, SerializedPartMesh>> = {};
      const transferables: Transferable[] = [];

      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        self.postMessage({
          type: 'progress',
          requestId: req.requestId,
          completed: i,
          total: ids.length,
          currentPart: id,
        } satisfies WorkerResponse);

        const built = getOrBuildPart(req.config, id);
        const serialized = serializePartForViewport(built);
        resultParts[id] = serialized;
        transferables.push(
          serialized.position.buffer,
          serialized.normal.buffer,
          serialized.index.buffer,
          serialized.edgePosition.buffer
        );
      }

      self.postMessage(
        {
          type: 'buildAllResult',
          requestId: req.requestId,
          parts: resultParts,
          elapsedMs: performance.now() - t0,
        } satisfies WorkerResponse,
        { transfer: transferables }
      );
    } else if (req.type === 'exportPart') {
      const built = getOrBuildPart(req.config, req.partId);
      let blob: Blob;
      let filename = `${req.partId}.${req.format}`;

      if (req.format === 'stl') {
        blob = unwrap(exportSTL(built.solid, { tolerance: 0.05, angularTolerance: 0.3, binary: true }));
      } else if (req.format === 'step') {
        blob = unwrap(exportSTEP(built.solid));
      } else {
        const tag = req.config.printerProfile === 'bambu-p3c' ? 'P3C' : 'U1';
        if (req.partId === 'box_rigid_body' || (req.partId === 'box_tpu_insert' && req.config.clipMountMode === 'printed-in')) {
          blob = await exportMultiMaterialBoxBlob(req.config);
          filename = `detachable_box_multimaterial_${tag}.3mf`;
        } else if (
          req.partId === 'test_box_clutch_rigid' ||
          (req.partId === 'test_box_clutch_tpu' && req.config.clipMountMode === 'printed-in')
        ) {
          blob = await exportMultiMaterialTestClutchBlob(req.config);
          filename = `test_box_clutch_multimaterial_${tag}.3mf`;
        } else {
          blob = await exportSingle3mfBlob(req.config, req.partId);
        }
      }

      self.postMessage({
        type: 'exportResult',
        requestId: req.requestId,
        filename,
        blob,
      } satisfies WorkerResponse);
    } else if (req.type === 'exportAllZip') {
      const zip = new JSZip();
      const ids = getActivePartIds(req.config);
      const isP3C = req.config.printerProfile === 'bambu-p3c';
      const tag = isP3C ? 'P3C' : 'U1';
      const stlFolder = zip.folder('stl');
      const stepFolder = zip.folder('step');
      const mfFolder = zip.folder(isP3C ? '3mf_bambu_p3c' : '3mf_snapmaker_u1');

      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        self.postMessage({
          type: 'progress',
          requestId: req.requestId,
          completed: i,
          total: ids.length,
          currentPart: id,
        } satisfies WorkerResponse);

        const built = getOrBuildPart(req.config, id);
        const stlBlob = unwrap(exportSTL(built.solid, { tolerance: 0.05, angularTolerance: 0.3, binary: true }));
        const stepBlob = unwrap(exportSTEP(built.solid));
        stlFolder?.file(`${id}.stl`, stlBlob);
        stepFolder?.file(`${id}.step`, stepBlob);
      }

      const mmBoxBlob = await exportMultiMaterialBoxBlob(req.config);
      mfFolder?.file(`detachable_box_multimaterial_${tag}.3mf`, mmBoxBlob);
      const mmTestClutchBlob = await exportMultiMaterialTestClutchBlob(req.config);
      mfFolder?.file(`test_box_clutch_multimaterial_${tag}.3mf`, mmTestClutchBlob);
      for (const tid of ids.filter((id) => id.startsWith('stud_tile_'))) {
        const tile3mf = await exportSingle3mfBlob(req.config, tid);
        mfFolder?.file(`${tid}_${tag}.3mf`, tile3mf);
      }
      const railQuad3mf = await exportSingle3mfBlob(req.config, 'dovetail_edge_rail_quad');
      mfFolder?.file(`dovetail_edge_rail_quad_${tag}.3mf`, railQuad3mf);
      const shelfQuad3mf = await exportSingle3mfBlob(req.config, 'shelf_dovetail_rail_quad');
      mfFolder?.file(`shelf_dovetail_rail_quad_${tag}.3mf`, shelfQuad3mf);
      const studTest3mf = await exportSingle3mfBlob(req.config, 'test_stud_swatch');
      mfFolder?.file(`test_stud_swatch_${tag}.3mf`, studTest3mf);
      const railTest3mf = await exportSingle3mfBlob(req.config, 'test_rail_coupon');
      mfFolder?.file(`test_rail_coupon_${tag}.3mf`, railTest3mf);

      const specs = computeDerivedSpecs(req.config);
      const printPlan = getSnapmakerU1PrintPlan(req.config);
      const toolheads = getToolheadMapping(req.config);
      zip.file(
        isP3C ? 'bambu_p3c_slicer_profile.json' : 'snapmaker_u1_slicer_profile.json',
        JSON.stringify({ specs, printPlan, toolheads }, null, 2)
      );

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      self.postMessage({
        type: 'exportResult',
        requestId: req.requestId,
        filename: `brickforge_lego_table_${req.config.gridPlatesX}x${req.config.gridPlatesY}_${req.config.plateType}.zip`,
        blob: zipBlob,
      } satisfies WorkerResponse);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({
      type: 'error',
      requestId: 'requestId' in req ? req.requestId : undefined,
      message,
    } satisfies WorkerResponse);
  }
};

ensureKernel()
  .then(() => {
    self.postMessage({ type: 'ready' } satisfies WorkerResponse);
  })
  .catch((err) => {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    } satisfies WorkerResponse);
  });
