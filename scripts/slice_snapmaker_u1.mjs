import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { OcctKernel } from 'occt-wasm';
import { exportSTL, OcctWasmAdapter, registerKernel, unwrap } from 'brepjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'sliced_u1');
const MODELS_DIR = path.join(OUT_DIR, 'models');
const PROFILES_DIR = path.join(OUT_DIR, 'profiles');
const PLATES_DIR = path.join(OUT_DIR, 'plates');
const SCRATCH_DIR = path.join(OUT_DIR, 'scratch');

const ORCA_BIN = '/Applications/Snapmaker Orca.app/Contents/MacOS/Snapmaker_Orca';
const RES_DIR = '/Applications/Snapmaker Orca.app/Contents/Resources/profiles/Snapmaker';

function readJsonClean(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
}

function loadFlattenedKeepLeaf(subdir, name, overrides = {}) {
  const seen = new Set();
  const leaf = readJsonClean(path.join(RES_DIR, subdir, `${name}.json`));
  function readRec(fileBase) {
    const p = path.join(RES_DIR, subdir, `${fileBase}.json`);
    if (!fs.existsSync(p) || seen.has(p)) return {};
    seen.add(p);
    const data = readJsonClean(p);
    const base = data.inherits ? readRec(data.inherits) : {};
    return { ...base, ...data };
  }
  const merged = { ...readRec(name), ...overrides };
  if (leaf.inherits) merged.inherits = leaf.inherits;
  merged.from = 'system';
  merged.instantiation = 'true';
  return merged;
}

function mergeTranslatedStls(items) {
  let totalTris = 0;
  const parsed = items.map(({ file, dx, dy, dz }) => {
    const buf = fs.readFileSync(file);
    const n = buf.readUInt32LE(80);
    totalTris += n;
    return { buf, n, dx, dy, dz };
  });
  const out = Buffer.alloc(84 + totalTris * 50);
  out.write('BrickForge Snapmaker U1 Plate', 0, 'ascii');
  out.writeUInt32LE(totalTris, 80);
  let off = 84;
  for (const { buf, n, dx, dy, dz } of parsed) {
    for (let i = 0; i < n; i++) {
      const src = 84 + i * 50;
      buf.copy(out, off, src, src + 12);
      for (let v = 0; v < 3; v++) {
        const vo = src + 12 + v * 12;
        const doff = off + 12 + v * 12;
        out.writeFloatLE(buf.readFloatLE(vo) + dx, doff);
        out.writeFloatLE(buf.readFloatLE(vo + 4) + dy, doff + 4);
        out.writeFloatLE(buf.readFloatLE(vo + 8) + dz, doff + 8);
      }
      out.writeUInt16LE(buf.readUInt16LE(src + 48), off + 48);
      off += 50;
    }
  }
  return out;
}

function parseSliceMetrics(threeMfPath) {
  const sliceInfo = execFileSync('unzip', ['-p', threeMfPath, 'Metadata/slice_info.config'], {
    encoding: 'utf8',
  });
  const gcode = execFileSync('unzip', ['-p', threeMfPath, 'Metadata/plate_1.gcode'], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });

  const predMatch = sliceInfo.match(/key="prediction"\s+value="(\d+)"/);
  const weightMatch = sliceInfo.match(/key="weight"\s+value="([\d.]+)"/);
  const outsideMatch = sliceInfo.match(/key="outside"\s+value="(true|false)"/);
  const supportMatch = sliceInfo.match(/key="support_used"\s+value="(true|false)"/);

  const filaments = [];
  const fRegex = /<filament\s+([^/>]+)\/>/g;
  let m;
  while ((m = fRegex.exec(sliceInfo)) !== null) {
    const attrs = m[1];
    const getAttr = (k) => attrs.match(new RegExp(`${k}="([^"]*)"`))?.[1] ?? '';
    filaments.push({
      id: Number(getAttr('id')),
      type: getAttr('type'),
      usedMeters: Number(getAttr('used_m') || 0),
      usedGrams: Number(getAttr('used_g') || 0),
    });
  }

  const gramsMatch = gcode.match(/; filament used \[g\] = ([^\n]+)/);
  const cm3Match = gcode.match(/; filament used \[cm3\] = ([^\n]+)/);
  const changesMatch = gcode.match(/; total filament change = (\d+)/);
  const timeMatch = gcode.match(/; estimated printing time \(normal mode\) = ([^\n]+)/);
  const layersMatch = gcode.match(/; total layer number:\s*(\d+)/);

  const perToolGrams = gramsMatch
    ? gramsMatch[1].split(',').map((s) => Number(s.trim()))
    : filaments.map((f) => f.usedGrams);
  const perToolCm3 = cm3Match ? cm3Match[1].split(',').map((s) => Number(s.trim())) : [];

  return {
    file: path.basename(threeMfPath),
    predictionSec: predMatch ? Number(predMatch[1]) : 0,
    estimatedTimeLabel: timeMatch ? timeMatch[1].trim() : '',
    totalGrams: weightMatch ? Number(weightMatch[1]) : 0,
    perToolGrams,
    perToolCm3,
    filaments,
    outside: outsideMatch ? outsideMatch[1] === 'true' : false,
    supportUsed: supportMatch ? supportMatch[1] === 'true' : false,
    toolChanges: changesMatch ? Number(changesMatch[1]) : 0,
    totalLayers: layersMatch ? Number(layersMatch[1]) : 0,
  };
}

function runOrcaSlice({ outDir, outName, machinePath, processPath, filaments, filamentIds, assemble, arrange, inputs }) {
  const args = [
    '--load-settings',
    `${machinePath};${processPath}`,
    '--load-filaments',
    filaments.join(';'),
  ];
  if (filamentIds) {
    args.push('--load-filament-ids', filamentIds, '--allow-multicolor-oneplate');
  }
  if (assemble) {
    args.push('--assemble');
  }
  args.push('--arrange', String(arrange), '--slice', '0', '--outputdir', outDir, '--export-3mf', outName, ...inputs);
  execFileSync(ORCA_BIN, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  const threeMfPath = path.join(outDir, outName);
  const metrics = parseSliceMetrics(threeMfPath);
  if (metrics.outside) {
    throw new Error(`Plate ${outName} exceeded Snapmaker U1 270x270 bed (outside=true)!`);
  }
  if (metrics.supportUsed) {
    throw new Error(`Unexpected support generation on ${outName} (support_used=true)!`);
  }
  return metrics;
}

async function main() {
  for (const dir of [OUT_DIR, MODELS_DIR, PROFILES_DIR, PLATES_DIR, SCRATCH_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  for (const f of fs.readdirSync(PLATES_DIR)) {
    if (f.endsWith('.3mf') || f.endsWith('.gcode')) fs.unlinkSync(path.join(PLATES_DIR, f));
  }

  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', root: ROOT_DIR });
  try {
    const paramsMod = await server.ssrLoadModule('/src/cad/params.ts');
    const partsMod = await server.ssrLoadModule('/src/cad/parts.ts');
    const materialsMod = await server.ssrLoadModule('/src/cad/materials.ts');

    const kernel = await OcctKernel.init();
    registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));

    const config = { ...paramsMod.DEFAULT_CONFIG };
    const specs = paramsMod.computeDerivedSpecs(config);
    const activeIds = partsMod.getActivePartIds(config);

    console.log('1. Exporting exact brepjs B-Rep STLs to sliced_u1/models/ ...');
    const builtVolumesCm3 = {};
    const builtBboxes = {};
    for (const id of activeIds) {
      const built = partsMod.buildPartById(config, id);
      builtVolumesCm3[id] = Number((built.volumeMm3 / 1000).toFixed(2));
      builtBboxes[id] = built.bbox;
      const stlBlob = unwrap(exportSTL(built.solid, { tolerance: 0.05, angularTolerance: 0.3, binary: true }));
      const buf = Buffer.from(await stlBlob.arrayBuffer());
      fs.writeFileSync(path.join(MODELS_DIR, `${id}.stl`), buf);
      console.log(`   - ${id}.stl (${builtVolumesCm3[id]} cm³, ${(buf.length / 1024).toFixed(1)} KB)`);
    }

    console.log('2. Writing official flattened Snapmaker Orca U1 profiles to sliced_u1/profiles/ ...');
    const u1Machine = loadFlattenedKeepLeaf('machine', 'Snapmaker U1 (0.4 nozzle)', {
      extruder_colour: ['#FB7E1B', '#F5CE00', '#485259', '#E5E7EB'],
    });
    const u1ProcessPla = loadFlattenedKeepLeaf('process', '0.20mm Standard @Snapmaker U1 (0.4 nozzle)', {
      enable_support: '0',
      enable_prime_tower: '0',
      sparse_infill_density: '15%',
      sparse_infill_pattern: 'gyroid',
      wall_generator: 'arachne',
      wall_loops: '3',
    });
    const u1ProcessBox = loadFlattenedKeepLeaf('process', '0.28mm Standard @Snapmaker U1 (0.4 nozzle)', {
      enable_support: '0',
      enable_prime_tower: '1',
      prime_tower_width: '24',
      prime_tower_brim_width: '3',
      wipe_tower_x: '45',
      wipe_tower_y: '247',
      sparse_infill_density: '15%',
      sparse_infill_pattern: 'gyroid',
      wall_generator: 'arachne',
      wall_loops: String(Math.max(2, Math.round(config.boxWallMm / 0.56))),
      line_width: '0.56',
      outer_wall_line_width: '0.56',
      inner_wall_line_width: '0.56',
      initial_layer_line_width: '0.56',
      top_surface_line_width: '0.52',
      sparse_infill_line_width: '0.56',
      internal_solid_infill_line_width: '0.56',
    });
    const u1Petg = loadFlattenedKeepLeaf('filament', 'Snapmaker PETG HF @U1 0.4 nozzle');
    const u1Tpu = loadFlattenedKeepLeaf('filament', 'Snapmaker TPU 95A HF @U1 0.4 nozzle');
    const u1Pla = loadFlattenedKeepLeaf('filament', 'Snapmaker PLA SnapSpeed @U1 0.4 nozzle');

    const machinePath = path.join(PROFILES_DIR, 'u1_machine.json');
    const procPlaPath = path.join(PROFILES_DIR, 'u1_process_pla.json');
    const procBoxPath = path.join(PROFILES_DIR, 'u1_process_box_2up.json');
    const petgPath = path.join(PROFILES_DIR, 'u1_petg.json');
    const tpuPath = path.join(PROFILES_DIR, 'u1_tpu.json');
    const plaPath = path.join(PROFILES_DIR, 'u1_pla.json');

    fs.writeFileSync(machinePath, JSON.stringify(u1Machine, null, 2));
    fs.writeFileSync(procPlaPath, JSON.stringify(u1ProcessPla, null, 2));
    fs.writeFileSync(procBoxPath, JSON.stringify(u1ProcessBox, null, 2));
    fs.writeFileSync(petgPath, JSON.stringify(u1Petg, null, 2));
    fs.writeFileSync(tpuPath, JSON.stringify(u1Tpu, null, 2));
    fs.writeFileSync(plaPath, JSON.stringify(u1Pla, null, 2));

    console.log('3. Slicing all 10 U1 build plates (2 fit calibration + 8 production) + individual reference parts with Snapmaker Orca 2.4.2 ...');

    // Merge N-up box geometry along Y (4-up for <= 53 mm depth, 2-up <= 112 mm, leaving rear lane clear for prime tower)
    const boxesPerPlate = specs.boxesPerU1Plate;
    const boxRigidMultiPath = path.join(SCRATCH_DIR, 'box_rigid_multi.stl');
    const boxTpuMultiPath = path.join(SCRATCH_DIR, 'box_tpu_multi.stl');
    const stepY = specs.boxTotalDepthMm + 5.0;
    const yStart = boxesPerPlate >= 2 ? 18 : Math.max(25, Math.round((270 - specs.boxTotalDepthMm) * 0.4));
    const rigidOffsets = [];
    const tpuOffsets = [];
    for (let bi = 0; bi < boxesPerPlate; bi++) {
      const dy = Number((yStart + bi * stepY).toFixed(2));
      rigidOffsets.push({ file: path.join(MODELS_DIR, 'box_rigid_body.stl'), dx: 135.5, dy, dz: 0 });
      tpuOffsets.push({ file: path.join(MODELS_DIR, 'box_tpu_insert.stl'), dx: 135.5, dy, dz: 0 });
    }
    fs.writeFileSync(boxRigidMultiPath, mergeTranslatedStls(rigidOffsets));
    fs.writeFileSync(boxTpuMultiPath, mergeTranslatedStls(tpuOffsets));

    const tileFullStl = path.join(MODELS_DIR, 'stud_tile_full.stl');
    const tileEdgeStl = path.join(MODELS_DIR, 'stud_tile_edge.stl');
    const tileCornerStl = path.join(MODELS_DIR, 'stud_tile_corner.stl');
    const railQuadStl = path.join(MODELS_DIR, 'dovetail_edge_rail_quad.stl');
    const capStl = path.join(MODELS_DIR, 'dovetail_corner_cap.stl');
    const jigStl = path.join(MODELS_DIR, 'tile_alignment_jig.stl');
    const shelfQuadStl = path.join(MODELS_DIR, 'shelf_dovetail_rail_quad.stl');
    const shelfBrkStl = path.join(MODELS_DIR, 'shelf_bracket.stl');
    const testStudStl = path.join(MODELS_DIR, 'test_stud_swatch.stl');
    const testRailStl = path.join(MODELS_DIR, 'test_rail_coupon.stl');
    const testClutchRigidStl = path.join(MODELS_DIR, 'test_box_clutch_rigid.stl');
    const testClutchTpuStl = path.join(MODELS_DIR, 'test_box_clutch_tpu.stl');

    const tileCountOf = (v) => specs.tileVariants.find((tv) => tv.variant === v)?.count ?? 0;

    // Individual reference slices (single-part accurate breakdown for corner cap, alignment jig, test coupons, and 1x box)
    const refCap = runOrcaSlice({
      outDir: SCRATCH_DIR,
      outName: 'ref_corner_cap_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [capStl],
    });
    const refJig = runOrcaSlice({
      outDir: SCRATCH_DIR,
      outName: 'ref_alignment_jig_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [jigStl],
    });
    const refTestStud = runOrcaSlice({
      outDir: SCRATCH_DIR,
      outName: 'ref_test_stud_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [testStudStl],
    });
    const refTestRail = runOrcaSlice({
      outDir: SCRATCH_DIR,
      outName: 'ref_test_rail_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [testRailStl],
    });
    const refBox1x = runOrcaSlice({
      outDir: SCRATCH_DIR,
      outName: 'ref_box_1x.3mf',
      machinePath,
      processPath: procBoxPath,
      filaments: [petgPath, tpuPath, plaPath, plaPath],
      filamentIds: '1,2',
      assemble: true,
      arrange: 1,
      inputs: [path.join(MODELS_DIR, 'box_rigid_body.stl'), path.join(MODELS_DIR, 'box_tpu_insert.stl')],
    });

    // Calibration Plate 00a: 5-Step Stud Interference Strip + 48 mm Vertical Rail Coupon
    const p00a = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_00a_test_pla_stud_and_rail.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [testStudStl, testRailStl],
    });

    // Calibration Plate 00b: Upside-Down 36 mm Multi-Material Box-Rail Clutch Coupon
    const p00b = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_00b_test_box_clutch_t1_t2.3mf',
      machinePath,
      processPath: procBoxPath,
      filaments: [petgPath, tpuPath, plaPath, plaPath],
      filamentIds: '1,2',
      assemble: true,
      arrange: 1,
      inputs: [testClutchRigidStl, testClutchTpuStl],
    });

    // Production Plates 01a/b/c: Center Full Tile + Trimmed Perimeter Edge & Corner Tiles
    const p01a = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_01a_stud_tile_full_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [tileFullStl],
    });
    const p01b = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_01b_stud_tile_edge_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [tileEdgeStl],
    });
    const p01c = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_01c_stud_tile_corner_1x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [tileCornerStl],
    });

    // Production Plate 02: Table Perimeter Dovetail Edge Rail 4-Pack Vertical Tower (1 quad/plate * 3 plates)
    const p02 = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_02_dovetail_edge_rail_quad_4x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [railQuadStl],
    });

    // Production Plate 03: Corner Caps (4x) + Alignment Jigs (2x) (1 plate)
    const p03 = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_03_corner_caps_4x_and_jigs_2x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [capStl, capStl, capStl, capStl, jigStl, jigStl],
    });

    // Production Plate 04: N-Up Upside-Down Multi-Material Boxes
    const plate04File = `plate_04_boxes_multimaterial_${boxesPerPlate}up.3mf`;
    const p04 = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: plate04File,
      machinePath,
      processPath: procBoxPath,
      filaments: [petgPath, tpuPath, plaPath, plaPath],
      filamentIds: '1,2',
      assemble: true,
      arrange: 0,
      inputs: [boxRigidMultiPath, boxTpuMultiPath],
    });

    // Production Plate 05: 1x2 Shelf Dovetail Rail 4-Pack Vertical Tower (1 quad/plate * 4 plates)
    const p05 = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_05_shelf_dovetail_rail_quad_4x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [shelfQuadStl],
    });

    // Production Plate 06: 1x2 Shelf Wrap Brackets (4x/plate * 2 plates)
    const p06 = runOrcaSlice({
      outDir: PLATES_DIR,
      outName: 'plate_06_shelf_brackets_4x.3mf',
      machinePath,
      processPath: procPlaPath,
      filaments: [plaPath],
      assemble: false,
      arrange: 1,
      inputs: [shelfBrkStl, shelfBrkStl, shelfBrkStl, shelfBrkStl],
    });

    // Remove raw plate_1.gcode emitted outside the .3mf files by CLI
    for (const f of fs.readdirSync(PLATES_DIR)) {
      if (f.endsWith('.gcode')) fs.unlinkSync(path.join(PLATES_DIR, f));
    }
    for (const f of fs.readdirSync(SCRATCH_DIR)) {
      if (f.endsWith('.gcode')) fs.unlinkSync(path.join(SCRATCH_DIR, f));
    }

    const plateEntries = [
      {
        plateFile: 'plate_00a_test_pla_stud_and_rail.3mf',
        description: 'Fit Test 00a: 5-Step Stud Interference Strip + 48 mm Vertical Rail Coupon',
        plateCount: 1,
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p00a,
      },
      {
        plateFile: 'plate_00b_test_box_clutch_t1_t2.3mf',
        description: 'Fit Test 00b: 36 mm Box-Rail Clutch Coupon (Upside-Down, 0 Supports)',
        plateCount: 1,
        toolheadSummary: 'T1 PETG HF + T2 TPU 95A HF (Z 14–28 mm)',
        ...p00b,
      },
      {
        plateFile: 'plate_01a_stud_tile_full_1x.3mf',
        description: 'Center Stud-Grid Tile Full (256×256 mm, 1×/plate)',
        plateCount: tileCountOf('full'),
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p01a,
      },
      {
        plateFile: 'plate_01b_stud_tile_edge_1x.3mf',
        description: 'Perimeter Stud-Grid Edge Tile (256×240 mm, 16 mm tucked trim, 1×/plate)',
        plateCount: tileCountOf('edge'),
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p01b,
      },
      {
        plateFile: 'plate_01c_stud_tile_corner_1x.3mf',
        description: 'Perimeter Stud-Grid Corner Tile (240×240 mm, 16 mm dual tucked trim, 1×/plate)',
        plateCount: tileCountOf('corner'),
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p01c,
      },
      {
        plateFile: 'plate_02_dovetail_edge_rail_quad_4x.3mf',
        description: 'Longitudinal Vertical Dovetail Edge Rail 4-Pack w/ Breakaway Webs (4×/tower)',
        plateCount: Math.ceil(specs.totalRailSegments / 4),
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p02,
      },
      {
        plateFile: 'plate_03_corner_caps_4x_and_jigs_2x.3mf',
        description: '4× Tucked Miter Corner Caps + 2× Tile Alignment Jigs',
        plateCount: 1,
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p03,
      },
      {
        plateFile: plate04File,
        description: `${boxesPerPlate}× Upside-Down Conformal Boxes w/ Overhanging Rim + Corner Fins + TPU Latch (${boxesPerPlate}×/plate)`,
        plateCount: Math.ceil(specs.totalBoxCount / boxesPerPlate),
        toolheadSummary: 'T1 PETG HF + T2 TPU 95A HF (Z 14–28 mm)',
        ...p04,
      },
      {
        plateFile: 'plate_05_shelf_dovetail_rail_quad_4x.3mf',
        description: 'Longitudinal Vertical 1×2 Shelf Dovetail Rail 4-Pack w/ Breakaway Webs (4×/tower)',
        plateCount: Math.ceil(specs.totalShelfDovetailSegments / 4),
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p05,
      },
      {
        plateFile: 'plate_06_shelf_brackets_4x.3mf',
        description: '1×2 Wood Shelf Wrap Brackets (4×/plate)',
        plateCount: Math.ceil(specs.totalShelfBrackets / 4),
        toolheadSummary: 'T3 SnapSpeed PLA',
        ...p06,
      },
    ];

    // Derive per-model planned quantities directly from real sliced plates
    const boxRigidPerEach = Number((p04.perToolGrams[0] / boxesPerPlate).toFixed(2));
    const boxTpuPerEach = Number((p04.perToolGrams[1] / boxesPerPlate).toFixed(2));
    const boxTotalMinEach = Number((p04.predictionSec / 60 / boxesPerPlate).toFixed(1));
    const boxRigidMinEach = Number((boxTotalMinEach * (boxRigidPerEach / (boxRigidPerEach + boxTpuPerEach))).toFixed(1));
    const boxTpuMinEach = Number((boxTotalMinEach - boxRigidMinEach).toFixed(1));

    const capJigTotal = 4 * refCap.totalGrams + 2 * refJig.totalGrams;
    const capPlateScale = capJigTotal > 0 ? p03.totalGrams / capJigTotal : 1;

    const p00aRefTotal = refTestStud.totalGrams + refTestRail.totalGrams;
    const p00aScale = p00aRefTotal > 0 ? p00a.totalGrams / p00aRefTotal : 1;
    const p00aStudShare = p00aRefTotal > 0 ? refTestStud.totalGrams / p00aRefTotal : 0.5;
    const p00aRailShare = 1 - p00aStudShare;

    const p00bRigidGrams = Number(p00b.perToolGrams[0].toFixed(2));
    const p00bTpuGrams = Number(p00b.perToolGrams[1].toFixed(2));
    const p00bSumGrams = p00bRigidGrams + p00bTpuGrams;
    const p00bTotalMin = p00b.predictionSec / 60;
    const p00bRigidMin = Number((p00bSumGrams > 0 ? p00bTotalMin * (p00bRigidGrams / p00bSumGrams) : p00bTotalMin * 0.7).toFixed(1));
    const p00bTpuMin = Number((p00bTotalMin - p00bRigidMin).toFixed(1));

    const perModel = [
      {
        partId: 'test_stud_swatch',
        quantity: 1,
        plates: 1,
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.test_stud_swatch,
        slicedGramsEach: Number((refTestStud.totalGrams * p00aScale).toFixed(2)),
        slicedTotalGrams: Number((refTestStud.totalGrams * p00aScale).toFixed(1)),
        effectiveFillFactor: Number(((refTestStud.totalGrams * p00aScale) / (builtVolumesCm3.test_stud_swatch * 1.24)).toFixed(3)),
        slicedMinutesEach: Number(((p00a.predictionSec * p00aStudShare) / 60).toFixed(1)),
        slicedTotalHours: Number(((p00a.predictionSec * p00aStudShare) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'test_rail_coupon',
        quantity: 1,
        plates: 1,
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.test_rail_coupon,
        slicedGramsEach: Number((refTestRail.totalGrams * p00aScale).toFixed(2)),
        slicedTotalGrams: Number((refTestRail.totalGrams * p00aScale).toFixed(1)),
        effectiveFillFactor: Number(((refTestRail.totalGrams * p00aScale) / (builtVolumesCm3.test_rail_coupon * 1.24)).toFixed(3)),
        slicedMinutesEach: Number(((p00a.predictionSec * p00aRailShare) / 60).toFixed(1)),
        slicedTotalHours: Number(((p00a.predictionSec * p00aRailShare) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'test_box_clutch_rigid',
        quantity: 1,
        plates: 1,
        perPlate: 1,
        family: config.boxRigidMaterial,
        toolhead: 'T1',
        solidVolumeCm3Each: builtVolumesCm3.test_box_clutch_rigid,
        slicedGramsEach: p00bRigidGrams,
        slicedTotalGrams: Number(p00bRigidGrams.toFixed(1)),
        effectiveFillFactor: Number((p00bRigidGrams / (builtVolumesCm3.test_box_clutch_rigid * 1.28)).toFixed(3)),
        slicedMinutesEach: p00bRigidMin,
        slicedTotalHours: Number((p00bRigidMin / 60).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'test_box_clutch_tpu',
        quantity: 1,
        plates: 1,
        perPlate: 1,
        family: 'TPU_95A_HF',
        toolhead: 'T2',
        solidVolumeCm3Each: builtVolumesCm3.test_box_clutch_tpu,
        slicedGramsEach: p00bTpuGrams,
        slicedTotalGrams: Number(p00bTpuGrams.toFixed(1)),
        effectiveFillFactor: Number((p00bTpuGrams / (builtVolumesCm3.test_box_clutch_tpu * 1.24)).toFixed(3)),
        slicedMinutesEach: p00bTpuMin,
        slicedTotalHours: Number((p00bTpuMin / 60).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'stud_tile_full',
        quantity: tileCountOf('full'),
        plates: tileCountOf('full'),
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.stud_tile_full,
        slicedGramsEach: Number(p01a.totalGrams.toFixed(2)),
        slicedTotalGrams: Number((p01a.totalGrams * tileCountOf('full')).toFixed(1)),
        effectiveFillFactor: Number((p01a.totalGrams / (builtVolumesCm3.stud_tile_full * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((p01a.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p01a.predictionSec * tileCountOf('full')) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'stud_tile_edge',
        quantity: tileCountOf('edge'),
        plates: tileCountOf('edge'),
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.stud_tile_edge,
        slicedGramsEach: Number(p01b.totalGrams.toFixed(2)),
        slicedTotalGrams: Number((p01b.totalGrams * tileCountOf('edge')).toFixed(1)),
        effectiveFillFactor: Number((p01b.totalGrams / (builtVolumesCm3.stud_tile_edge * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((p01b.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p01b.predictionSec * tileCountOf('edge')) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'stud_tile_corner',
        quantity: tileCountOf('corner'),
        plates: tileCountOf('corner'),
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.stud_tile_corner,
        slicedGramsEach: Number(p01c.totalGrams.toFixed(2)),
        slicedTotalGrams: Number((p01c.totalGrams * tileCountOf('corner')).toFixed(1)),
        effectiveFillFactor: Number((p01c.totalGrams / (builtVolumesCm3.stud_tile_corner * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((p01c.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p01c.predictionSec * tileCountOf('corner')) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'dovetail_edge_rail_quad',
        quantity: Math.ceil(specs.totalRailSegments / 4),
        plates: Math.ceil(specs.totalRailSegments / 4),
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.dovetail_edge_rail_quad,
        slicedGramsEach: Number(p02.totalGrams.toFixed(2)),
        slicedTotalGrams: Number((p02.totalGrams * Math.ceil(specs.totalRailSegments / 4)).toFixed(1)),
        effectiveFillFactor: Number((p02.totalGrams / (builtVolumesCm3.dovetail_edge_rail_quad * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((p02.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p02.predictionSec * Math.ceil(specs.totalRailSegments / 4)) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'dovetail_corner_cap',
        quantity: specs.totalCornerCaps,
        plates: 1,
        perPlate: 4,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.dovetail_corner_cap,
        slicedGramsEach: Number((refCap.totalGrams * capPlateScale).toFixed(2)),
        slicedTotalGrams: Number((refCap.totalGrams * capPlateScale * specs.totalCornerCaps).toFixed(1)),
        effectiveFillFactor: Number(((refCap.totalGrams * capPlateScale) / (builtVolumesCm3.dovetail_corner_cap * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((refCap.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p03.predictionSec * (4 * refCap.totalGrams / capJigTotal)) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'tile_alignment_jig',
        quantity: 2,
        plates: 1,
        perPlate: 2,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.tile_alignment_jig,
        slicedGramsEach: Number((refJig.totalGrams * capPlateScale).toFixed(2)),
        slicedTotalGrams: Number((refJig.totalGrams * capPlateScale * 2).toFixed(1)),
        effectiveFillFactor: Number(((refJig.totalGrams * capPlateScale) / (builtVolumesCm3.tile_alignment_jig * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((refJig.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p03.predictionSec * (2 * refJig.totalGrams / capJigTotal)) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'box_rigid_body',
        quantity: specs.totalBoxCount,
        plates: Math.ceil(specs.totalBoxCount / boxesPerPlate),
        perPlate: boxesPerPlate,
        family: 'PETG_HF',
        toolhead: 'T1',
        solidVolumeCm3Each: builtVolumesCm3.box_rigid_body,
        slicedGramsEach: boxRigidPerEach,
        slicedTotalGrams: Number((boxRigidPerEach * specs.totalBoxCount).toFixed(1)),
        effectiveFillFactor: Number((boxRigidPerEach / (builtVolumesCm3.box_rigid_body * 1.28)).toFixed(3)),
        slicedMinutesEach: boxRigidMinEach,
        slicedTotalHours: Number(((boxRigidMinEach * specs.totalBoxCount) / 60).toFixed(2)),
        supportGramsTotal: 0,
        note: `1-up ref=${refBox1x.perToolGrams[0].toFixed(2)} g PETG + ${refBox1x.perToolGrams[1].toFixed(2)} g TPU (${(refBox1x.predictionSec / 60).toFixed(1)} min); ${boxesPerPlate}-up amortizes prime tower cleanly.`,
      },
      {
        partId: 'box_tpu_insert',
        quantity: specs.totalBoxCount,
        plates: Math.ceil(specs.totalBoxCount / boxesPerPlate),
        perPlate: boxesPerPlate,
        family: 'TPU_95A_HF',
        toolhead: 'T2',
        solidVolumeCm3Each: builtVolumesCm3.box_tpu_insert,
        slicedGramsEach: boxTpuPerEach,
        slicedTotalGrams: Number((boxTpuPerEach * specs.totalBoxCount).toFixed(1)),
        effectiveFillFactor: Number((boxTpuPerEach / (builtVolumesCm3.box_tpu_insert * 1.24)).toFixed(3)),
        slicedMinutesEach: boxTpuMinEach,
        slicedTotalHours: Number(((boxTpuMinEach * specs.totalBoxCount) / 60).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'shelf_dovetail_rail_quad',
        quantity: Math.ceil(specs.totalShelfDovetailSegments / 4),
        plates: Math.ceil(specs.totalShelfDovetailSegments / 4),
        perPlate: 1,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.shelf_dovetail_rail_quad,
        slicedGramsEach: Number(p05.totalGrams.toFixed(2)),
        slicedTotalGrams: Number((p05.totalGrams * Math.ceil(specs.totalShelfDovetailSegments / 4)).toFixed(1)),
        effectiveFillFactor: Number((p05.totalGrams / (builtVolumesCm3.shelf_dovetail_rail_quad * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((p05.predictionSec / 60).toFixed(1)),
        slicedTotalHours: Number(((p05.predictionSec * Math.ceil(specs.totalShelfDovetailSegments / 4)) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
      {
        partId: 'shelf_bracket',
        quantity: specs.totalShelfBrackets,
        plates: Math.ceil(specs.totalShelfBrackets / 4),
        perPlate: 4,
        family: 'PLA_SNAPSPEED',
        toolhead: 'T3',
        solidVolumeCm3Each: builtVolumesCm3.shelf_bracket,
        slicedGramsEach: Number((p06.totalGrams / 4).toFixed(2)),
        slicedTotalGrams: Number(((p06.totalGrams / 4) * specs.totalShelfBrackets).toFixed(1)),
        effectiveFillFactor: Number(((p06.totalGrams / 4) / (builtVolumesCm3.shelf_bracket * 1.24)).toFixed(3)),
        slicedMinutesEach: Number((p06.predictionSec / 60 / 4).toFixed(1)),
        slicedTotalHours: Number(((p06.predictionSec * Math.ceil(specs.totalShelfBrackets / 4)) / 3600).toFixed(2)),
        supportGramsTotal: 0,
      },
    ];

    // Spool totals with +5% safety margin and Snapmaker bulk tiers
    const familyTotals = { PLA_SNAPSPEED: 0, PETG_HF: 0, TPU_95A_HF: 0 };
    for (const m of perModel) {
      familyTotals[m.family] += m.slicedTotalGrams;
    }
    const spoolSummary = Object.entries(familyTotals).map(([family, grams]) => {
      const rolls = Math.max(1, Math.ceil((grams * 1.05) / 1000));
      const tier = materialsMod.getBulkSpoolPrice(family, rolls);
      return {
        family,
        label: materialsMod.FILAMENT_SPECS[family].label,
        netGrams: Number(grams.toFixed(1)),
        spools1KgNeeded: rolls,
        unitPriceUsd: tier.unitPriceUsd,
        discountPct: tier.discountPct,
        subtotalUsd: Number((rolls * tier.unitPriceUsd).toFixed(2)),
      };
    });

    const totalPlates = plateEntries.reduce((s, p) => s + p.plateCount, 0);
    const totalPrintHours = Number(
      plateEntries.reduce((s, p) => s + (p.predictionSec * p.plateCount) / 3600, 0).toFixed(2)
    );
    const totalFilamentGrams = Number(perModel.reduce((s, m) => s + m.slicedTotalGrams, 0).toFixed(1));
    const totalSpools = spoolSummary.reduce((s, x) => s + x.spools1KgNeeded, 0);
    const totalFilamentUsd = Number(spoolSummary.reduce((s, x) => s + x.subtotalUsd, 0).toFixed(2));

    const report = {
      slicer: 'Snapmaker Orca 2.4.2 (Snapmaker_Orca-01.10.01.50 CLI)',
      printer: 'Snapmaker U1 (0.4 nozzle, 270x270x270 mm)',
      process: '0.20mm Standard @Snapmaker U1 (0.4 nozzle) • Arachne • 15% Gyroid • 0.0 g Supports',
      configSummary: {
        grid: `${config.gridPlatesX}x${config.gridPlatesY} (${config.plateType})`,
        boxWallMm: config.boxWallMm,
        boxOuterRadiusMm: config.boxOuterRadiusMm,
        boxCornerFins: config.boxCornerFins,
        totalBoxes: specs.totalBoxCount,
      },
      totals: {
        totalPlates,
        totalPrintHours,
        totalFilamentGrams,
        totalSpools,
        totalFilamentUsd,
        totalSupportGrams: 0,
      },
      spoolSummary,
      perModel,
      perPlate: plateEntries,
    };

    const reportPath = path.join(OUT_DIR, 'snapmaker_u1_slicer_plan.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

    console.log('\n=== SNAPMAKER ORCA 2.4.2 U1 PLANNED MODEL QUANTITIES ===');
    console.table(
      perModel.map((m) => ({
        partId: m.partId,
        qty: m.quantity,
        plates: m.plates,
        'cm3/ea': m.solidVolumeCm3Each,
        'g/ea': m.slicedGramsEach,
        fillRatio: m.effectiveFillFactor,
        'total_g': m.slicedTotalGrams,
        'min/ea': m.slicedMinutesEach,
        'total_h': m.slicedTotalHours,
        tool: `${m.toolhead} (${m.family})`,
      }))
    );

    console.log('\n=== SNAPMAKER ORCA 2.4.2 BUILD PLATES ===');
    console.table(
      plateEntries.map((p) => ({
        file: p.plateFile,
        plates: p.plateCount,
        'g/plate': p.totalGrams,
        'time/plate': p.estimatedTimeLabel,
        'total_h': Number(((p.predictionSec * p.plateCount) / 3600).toFixed(2)),
        support: p.supportUsed,
        outside: p.outside,
      }))
    );

    console.log('\n=== SPOOL & COST SUMMARY ===');
    console.table(spoolSummary);
    console.log('Totals:', report.totals);
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
