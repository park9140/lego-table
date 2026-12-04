import {
  box,
  cone,
  cutAllBisect,
  cylinder,
  fuseAllBisect,
  getBounds,
  intersect,
  isValid,
  loft,
  measureVolume,
  rotate,
  Sketcher,
  sketchWires,
  translate,
  unwrap,
  type ValidSolid,
  type Wire,
} from 'brepjs';
import {
  type BoxMeshPattern,
  computeDerivedSpecs,
  getDovetailProfile,
  getScrewCentersForSpan,
  getStudLocalIndicesFor16,
  LEGO_PITCH_MM,
  type LegoTableConfig,
  SHELF_DOVETAIL_NOSE_TOP_Z,
  type TileVariantCount,
  TOP_FLANGE_WIDTH_MM,
  WOOD_1X2_THICK_MM,
  WOOD_1X2_WIDE_MM,
} from './params';

export type PartId =
  | 'stud_tile_full'
  | 'stud_tile_edge'
  | 'stud_tile_corner'
  | 'stud_tile_halfX'
  | 'stud_tile_halfY'
  | 'stud_tile_quarter'
  | 'dovetail_edge_rail'
  | 'dovetail_edge_rail_quad'
  | 'dovetail_corner_cap'
  | 'box_rigid_body'
  | 'box_tpu_insert'
  | 'shelf_dovetail_rail'
  | 'shelf_dovetail_rail_quad'
  | 'shelf_bracket'
  | 'tile_alignment_jig'
  | 'test_stud_swatch'
  | 'test_rail_coupon'
  | 'test_box_clutch_rigid'
  | 'test_box_clutch_tpu';

export interface BuiltPart {
  id: PartId;
  solid: ValidSolid;
  volumeMm3: number;
  bbox: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
    zMin: number;
    zMax: number;
  };
}

function boxFromMin(x0: number, y0: number, z0: number, dx: number, dy: number, dz: number): ValidSolid {
  return box(dx, dy, dz, {
    at: [x0 + dx * 0.5, y0 + dy * 0.5, z0 + dz * 0.5],
  });
}

function asValidSolid(shape: unknown): ValidSolid {
  return shape as ValidSolid;
}

function fuseBatch(shapes: ValidSolid[]): ValidSolid {
  if (shapes.length === 1) return shapes[0];
  return unwrap(fuseAllBisect(shapes)).shape;
}

function cutBatch(base: ValidSolid, tools: ValidSolid[]): ValidSolid {
  if (tools.length === 0) return base;
  return unwrap(cutAllBisect(base, tools)).shape;
}

function measurePart(id: PartId, solid: ValidSolid): BuiltPart {
  if (!isValid(solid)) {
    throw new Error(`Invalid B-Rep solid generated for ${id}`);
  }
  const volumeMm3 = unwrap(measureVolume(solid));
  const bbox = getBounds(solid);
  return { id, solid, volumeMm3, bbox };
}

function buildSingleStudTemplate(rStud: number, studHeight: number, baseOverlap: number): ValidSolid {
  const bevel = 0.25;
  const shaftH = Math.max(0.4, studHeight - bevel);
  const shaft = cylinder(rStud, shaftH + baseOverlap, {
    at: [0, 0, -baseOverlap],
  });
  const cap = cone(rStud, Math.max(0.5, rStud - bevel), bevel, {
    at: [0, 0, shaftH],
  });
  return fuseBatch([shaft, cap]);
}

function buildVerticalCountersinkCutter(
  x: number,
  y: number,
  topZ: number,
  totalDepth: number,
  shankRadius: number,
  headRadius: number,
  headConeHeight: number
): ValidSolid {
  const shank = cylinder(shankRadius, totalDepth + 1.2, {
    at: [x, y, topZ - totalDepth - 0.6],
  });
  const csk = cone(shankRadius, headRadius, headConeHeight, {
    at: [x, y, topZ - headConeHeight],
  });
  const topExtend = cylinder(headRadius, 0.8, {
    at: [x, y, topZ - 0.05],
  });
  return fuseBatch([shank, csk, topExtend]);
}

function buildUpwardCountersinkCutter(
  x: number,
  y: number,
  bottomZ: number,
  totalDepth: number,
  shankRadius: number,
  headRadius: number,
  headConeHeight: number
): ValidSolid {
  const shank = cylinder(shankRadius, totalDepth + 1.2, {
    at: [x, y, bottomZ - 0.6],
  });
  const csk = cone(headRadius, shankRadius, headConeHeight, {
    at: [x, y, bottomZ],
  });
  const botExtend = cylinder(headRadius, 0.8, {
    at: [x, y, bottomZ - 0.75],
  });
  return fuseBatch([shank, csk, botExtend]);
}

function buildHorizontalCountersinkCutter(
  x: number,
  outerY: number,
  z: number,
  depthIntoPart: number,
  shankRadius: number,
  headRadius: number,
  headConeHeight: number
): ValidSolid {
  const shank = cylinder(shankRadius, depthIntoPart + 1.2, {
    at: [x, outerY + 0.6, z],
    axis: [0, -1, 0],
  });
  const csk = cone(headRadius, shankRadius, headConeHeight, {
    at: [x, outerY, z],
    axis: [0, -1, 0],
  });
  const outsideCap = cylinder(headRadius, 0.8, {
    at: [x, outerY - 0.05, z],
    axis: [0, 1, 0],
  });
  return fuseBatch([shank, csk, outsideCap]);
}

export function getTileStudCoords(
  config: LegoTableConfig,
  studsX: number,
  studsY: number
): Array<{ x: number; y: number }> {
  const localIdx = getStudLocalIndicesFor16(config.studPattern);
  const blocksX = Math.round(studsX / 16);
  const blocksY = Math.round(studsY / 16);
  const coords: Array<{ x: number; y: number }> = [];
  for (let bx = 0; bx < blocksX; bx++) {
    for (const ix of localIdx) {
      const gx = bx * 16 + ix;
      const sx = (gx + 0.5) * LEGO_PITCH_MM;
      for (let by = 0; by < blocksY; by++) {
        for (const iy of localIdx) {
          const gy = by * 16 + iy;
          const sy = (gy + 0.5) * LEGO_PITCH_MM;
          coords.push({ x: sx, y: sy });
        }
      }
    }
  }
  return coords;
}

function buildStrutBar(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  height: number
): ValidSolid | null {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 0.5) return null;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const nx = -uy * width * 0.5;
  const ny = ux * width * 0.5;
  const bar = new Sketcher('XY', 0)
    .movePointerTo([x1 + nx, y1 + ny])
    .lineTo([x2 + nx, y2 + ny])
    .lineTo([x2 - nx, y2 - ny])
    .lineTo([x1 - nx, y1 - ny])
    .close()
    .extrude(height);
  return asValidSolid(bar);
}

function pointToSegDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function buildStudGridTile(
  config: LegoTableConfig,
  variant: TileVariantCount['variant']
): BuiltPart {
  const studsX =
    variant === 'full' || variant === 'edge' || variant === 'corner' || variant === 'halfY' ? 32 : 16;
  const studsY =
    variant === 'full' || variant === 'edge' || variant === 'corner' || variant === 'halfX' ? 32 : 16;
  const nomW = studsX * LEGO_PITCH_MM;
  const nomD = studsY * LEGO_PITCH_MM;
  const clearance = 0.2;
  const plateStuds = config.plateType === '16x16' ? 16 : 32;
  const singleTileTable =
    config.gridPlatesX * plateStuds <= 32 && config.gridPlatesY * plateStuds <= 32;

  let trimXMin = 0;
  let trimXMax = 0;
  let trimYMin = 0;
  let trimYMax = 0;
  if (variant === 'full' && singleTileTable) {
    trimXMin = TOP_FLANGE_WIDTH_MM;
    trimXMax = TOP_FLANGE_WIDTH_MM;
    trimYMin = TOP_FLANGE_WIDTH_MM;
    trimYMax = TOP_FLANGE_WIDTH_MM;
  } else if (variant === 'edge') {
    trimYMin = TOP_FLANGE_WIDTH_MM;
  } else if (variant === 'corner') {
    trimXMin = TOP_FLANGE_WIDTH_MM;
    trimYMin = TOP_FLANGE_WIDTH_MM;
  } else if (variant === 'halfX') {
    trimXMax = TOP_FLANGE_WIDTH_MM;
  } else if (variant === 'halfY') {
    trimYMax = TOP_FLANGE_WIDTH_MM;
  } else if (variant === 'quarter') {
    trimXMax = TOP_FLANGE_WIDTH_MM;
    trimYMax = TOP_FLANGE_WIDTH_MM;
  }

  const xMin = trimXMin + clearance;
  const xMax = nomW - trimXMax - clearance;
  const yMin = trimYMin + clearance;
  const yMax = nomD - trimYMax - clearance;
  const tileT = config.tileThicknessMm;

  const studProto = buildSingleStudTemplate(
    config.studDiameterMm * 0.5,
    config.studHeightMm,
    0.45
  );
  const studCoords = getTileStudCoords(config, studsX, studsY).filter(
    ({ x, y }) => x >= xMin + 2.6 && x <= xMax - 2.6 && y >= yMin + 2.6 && y <= yMax - 2.6
  );

  const screwXs = getScrewCentersForSpan(studsX).filter((sx) => sx >= xMin + 6 && sx <= xMax - 6);
  const screwYs = getScrewCentersForSpan(studsY).filter((sy) => sy >= yMin + 6 && sy <= yMax - 6);

  // Full-height 3.6 mm triangulated pin-truss: Ø10.5 mm stud pads, Ø15 mm screw bosses & 4.6-5.4 mm solid-wall struts
  const blocksX = Math.round(studsX / 16);
  const blocksY = Math.round(studsY / 16);
  const seenSegs = new Set<string>();
  const allSegs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  const pushStrut = (
    target: ValidSolid[],
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number
  ) => {
    const a = `${Math.round(x1 * 10)},${Math.round(y1 * 10)}`;
    const b = `${Math.round(x2 * 10)},${Math.round(y2 * 10)}`;
    const key = a <= b ? `${a}|${b}` : `${b}|${a}`;
    if (seenSegs.has(key)) return;
    seenSegs.add(key);
    const bar = buildStrutBar(x1, y1, x2, y2, width, tileT);
    if (bar) {
      target.push(bar);
      allSegs.push({ x1, y1, x2, y2 });
    }
  };

  const quadrantSolids: ValidSolid[] = [];
  for (let bx = 0; bx < blocksX; bx++) {
    for (let by = 0; by < blocksY; by++) {
      const qStuds = studCoords.filter(
        ({ x, y }) => x >= bx * 128 && x < (bx + 1) * 128 && y >= by * 128 && y < (by + 1) * 128
      );
      if (qStuds.length === 0) continue;

      const blockParts: ValidSolid[] = [];
      for (const { x, y } of qStuds) {
        blockParts.push(cylinder(5.25, tileT, { at: [x, y, 0] }));
      }

      const blockXs = [...new Set(qStuds.map((s) => Number(s.x.toFixed(3))))].sort((a, b) => a - b);
      const blockYs = [...new Set(qStuds.map((s) => Number(s.y.toFixed(3))))].sort((a, b) => a - b);
      if (blockXs.length >= 2 && blockYs.length >= 2) {
        const x0 = blockXs[0];
        const x1 = blockXs[blockXs.length - 1];
        const y0 = blockYs[0];
        const y1 = blockYs[blockYs.length - 1];
        pushStrut(blockParts, x0, y0, x1, y0, 5.2);
        pushStrut(blockParts, x0, y1, x1, y1, 5.2);
        pushStrut(blockParts, x0, y0, x0, y1, 5.2);
        pushStrut(blockParts, x1, y0, x1, y1, 5.2);
        pushStrut(blockParts, x0, y0, x1, y1, 5.2);
        pushStrut(blockParts, x0, y1, x1, y0, 5.2);

        if (blockXs.length === 3 && blockYs.length === 3) {
          const xm = blockXs[1];
          const ym = blockYs[1];
          pushStrut(blockParts, xm, y0, x1, ym, 4.8);
          pushStrut(blockParts, x1, ym, xm, y1, 4.8);
          pushStrut(blockParts, xm, y1, x0, ym, 4.8);
          pushStrut(blockParts, x0, ym, xm, y0, 4.8);
        } else if (blockXs.length > 2 || blockYs.length > 2) {
          for (const ix of blockXs.slice(1, -1)) {
            pushStrut(blockParts, ix, y0, ix, y1, 4.6);
          }
          for (const iy of blockYs.slice(1, -1)) {
            pushStrut(blockParts, x0, iy, x1, iy, 4.6);
          }
        }
      }
      quadrantSolids.push(fuseBatch(blockParts));
    }
  }

  const seamParts: ValidSolid[] = [];
  for (const sx of screwXs) {
    for (const sy of screwYs) {
      seamParts.push(cylinder(7.5, tileT, { at: [sx, sy, 0] }));
      const onSeamX = blocksX >= 2 && Math.abs(sx - 128) < 1.0;
      const onSeamY = blocksY >= 2 && Math.abs(sy - 128) < 1.0;
      const nearest = (list: Array<{ x: number; y: number }>, n: number) =>
        [...list]
          .sort((a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy))
          .slice(0, n);

      if (onSeamX && onSeamY) {
        const targets = [
          ...nearest(studCoords.filter((p) => p.x < sx && p.y < sy), 1),
          ...nearest(studCoords.filter((p) => p.x > sx && p.y < sy), 1),
          ...nearest(studCoords.filter((p) => p.x < sx && p.y > sy), 1),
          ...nearest(studCoords.filter((p) => p.x > sx && p.y > sy), 1),
        ];
        for (const t of targets) pushStrut(seamParts, sx, sy, t.x, t.y, 5.4);
      } else if (onSeamY) {
        const targets = [
          ...nearest(studCoords.filter((p) => p.y < sy), 2),
          ...nearest(studCoords.filter((p) => p.y > sy), 2),
        ];
        for (const t of targets) pushStrut(seamParts, sx, sy, t.x, t.y, 5.2);
      } else if (onSeamX) {
        const targets = [
          ...nearest(studCoords.filter((p) => p.x < sx), 2),
          ...nearest(studCoords.filter((p) => p.x > sx), 2),
        ];
        for (const t of targets) pushStrut(seamParts, sx, sy, t.x, t.y, 5.2);
      } else {
        const onStrut = allSegs.some((seg) => pointToSegDist(sx, sy, seg.x1, seg.y1, seg.x2, seg.y2) <= 1.0);
        if (!onStrut) {
          for (const t of nearest(studCoords, 3)) {
            pushStrut(seamParts, sx, sy, t.x, t.y, 5.0);
          }
        }
      }
    }
  }

  const rawTruss = fuseBatch([...quadrantSolids, ...seamParts]);
  const envelope = boxFromMin(xMin, yMin, -0.5, xMax - xMin, yMax - yMin, tileT + 1.0);
  const base = asValidSolid(unwrap(intersect(rawTruss, envelope)));

  const studs = studCoords.map(({ x, y }) => translate(studProto, [x, y, tileT]));
  const fused = fuseBatch([base, ...studs]);

  // #6 x 1/2" flat-head wood screw countersunk holes
  const cutters: ValidSolid[] = [];
  for (const sx of screwXs) {
    for (const sy of screwYs) {
      cutters.push(
        buildVerticalCountersinkCutter(
          sx,
          sy,
          tileT,
          tileT,
          1.9, // #6 clearance
          3.6, // #6 82-deg head radius
          2.0
        )
      );
    }
  }

  const finalSolid = cutBatch(fused, cutters);
  const idMap: Record<TileVariantCount['variant'], PartId> = {
    full: 'stud_tile_full',
    edge: 'stud_tile_edge',
    corner: 'stud_tile_corner',
    halfX: 'stud_tile_halfX',
    halfY: 'stud_tile_halfY',
    quarter: 'stud_tile_quarter',
  };
  return measurePart(idMap[variant], finalSolid);
}

function buildTeardropShaft(
  sx: number,
  sy: number,
  r: number,
  zMin: number,
  zMax: number
): ValidSolid {
  // 45-deg roof prism along +X (becomes +Z_print when rail stands vertically via rotateY(-90))
  const k = Math.SQRT1_2 * r;
  const apex = r * Math.SQRT2;
  const raw = new Sketcher('XY', zMin)
    .movePointerTo([sx + k, sy - k])
    .lineTo([sx + apex, sy])
    .lineTo([sx + k, sy + k])
    .close()
    .extrude(zMax - zMin);
  return asValidSolid(raw);
}

function assembleLongitudinalRailQuad(
  rail0: ValidSolid,
  usableLen: number,
  bridges: ValidSolid[]
): ValidSolid {
  // 4 proper rotations (det = +1) arranged in a 2x2 D2 vertical print tower
  const rail1 = rotate(rail0, 180, { axis: [0, 0, 1] });
  const rail2 = translate(rotate(rail0, 180, { axis: [0, 1, 0] }), [0, 0, usableLen]);
  const rail3 = translate(rotate(rail0, 180, { axis: [1, 0, 0] }), [0, 0, usableLen]);
  return fuseBatch([rail0, rail1, rail2, rail3, ...bridges]);
}

function buildDovetailEdgeRailGeometry(
  config: LegoTableConfig,
  lengthMm: number,
  screwXs: readonly number[]
): ValidSolid {
  const dp = getDovetailProfile(config);
  const topW = dp.topFlangeWidthMm; // 16.0 mm flange tucked underneath outer 16 mm of LEGO plates
  const botW = dp.bottomWrapWidthMm; // 14.0 mm C-wrap flange hugging plywood underside
  const plyBotZ = -config.plywoodThicknessMm;
  const botWrapZ = dp.bottomWrapBottomZ;
  const ySpine = dp.spineDepthMm; // 3.5 mm slimmed spine
  const yNeck = ySpine + dp.neckDepthMm; // 7.5 mm
  const yGrooveTop = yNeck + dp.upperGrooveDraftMm; // 8.6 mm (steep 76.3 deg drop-in groove wall)
  const yNose = dp.totalProjectionMm; // 12.0 mm
  const yPocket = yNose - dp.detentPocketDepthMm; // 9.0 mm recessed positive-lock pocket

  // Full C-channel clamping both top (+3.6 mm under plates) and bottom (-plyT - 3.6 mm under plywood)
  // Vertical longitudinal print orientation puts the entire C-wrap, pocket & bearing heel in XY (0 supports!).
  const usableLen = lengthMm - 0.4;
  const raw = new Sketcher('YZ')
    .movePointerTo([-topW, 0])
    .lineTo([0, 0])
    .lineTo([0, plyBotZ])
    .lineTo([-botW, plyBotZ])
    .lineTo([-botW, botWrapZ])
    .lineTo([0, botWrapZ])
    .lineTo([ySpine, dp.railBottomZ])
    .lineTo([yNose, dp.railBottomZ])
    .lineTo([yNose, dp.lowerHeelTopZ])
    .lineTo([yPocket, dp.detentPocketBottomZ])
    .lineTo([yPocket, dp.detentPocketTopZ])
    .lineTo([yNose, dp.noseBottomZ])
    .lineTo([yNose, dp.noseTopZ])
    .lineTo([yGrooveTop, dp.noseTopZ])
    .lineTo([yNeck, dp.neckTopZ])
    .lineTo([ySpine, dp.neckTopZ])
    .lineTo([ySpine, dp.spineTopZ])
    .lineTo([dp.sealWallWidthMm, dp.spineTopZ])
    .lineTo([dp.sealWallWidthMm, dp.boxTopRimZ])
    .lineTo([0, dp.boxTopRimZ])
    .lineTo([0, dp.railTopZ])
    .lineTo([-topW, dp.railTopZ])
    .close()
    .extrude(usableLen);

  const railBody = translate(asValidSolid(raw), [0.2, 0, 0]);

  // Flush #6 x 1/2" countersunk pockets from railTopZ (+3.6 mm) + staggered under-board wrap pockets (botWrapZ)
  const sy = -topW * 0.5;
  const syBot = -botW * 0.5;
  const botScrewXs =
    lengthMm >= 180
      ? [lengthMm * 0.25, lengthMm * 0.5, lengthMm * 0.75]
      : [Math.max(12, lengthMm * 0.25), Math.min(lengthMm - 12, lengthMm * 0.75)];
  const cutters = [
    ...screwXs.map((sx) =>
      fuseBatch([
        buildVerticalCountersinkCutter(sx, sy, dp.railTopZ, dp.railTopZ, 1.9, 3.6, 2.0),
        buildTeardropShaft(sx, sy, 1.9, -0.5, dp.railTopZ + 0.5),
      ])
    ),
    ...botScrewXs.map((sx) =>
      fuseBatch([
        buildUpwardCountersinkCutter(sx, syBot, botWrapZ, dp.bottomWrapThickMm, 1.9, 3.6, 2.0),
        buildTeardropShaft(sx, syBot, 1.9, botWrapZ - 0.5, plyBotZ + 0.5),
      ])
    ),
  ];

  const assembled = cutBatch(railBody, cutters);

  // Emit LONGITUDINALLY vertical along +Z_print so horizontal XY extrusion strands run perpendicular to board!
  return translate(rotate(assembled, -90, { axis: [0, 1, 0] }), [0, 0, -0.2]);
}

export function buildDovetailEdgeRail(config: LegoTableConfig, lengthMm: number): BuiltPart {
  const screwXs =
    lengthMm >= 180
      ? [34, lengthMm * 0.36, lengthMm * 0.64, lengthMm - 34]
      : [30, lengthMm - 30];
  return measurePart('dovetail_edge_rail', buildDovetailEdgeRailGeometry(config, lengthMm, screwXs));
}

export function buildDovetailEdgeRailQuad(config: LegoTableConfig, lengthMm: number): BuiltPart {
  const dp = getDovetailProfile(config);
  const usableLen = lengthMm - 0.4;
  const screwXs =
    lengthMm >= 180
      ? [34, lengthMm * 0.36, lengthMm * 0.64, lengthMm - 34]
      : [30, lengthMm - 30];
  const single = buildDovetailEdgeRailGeometry(config, lengthMm, screwXs);
  const rail0 = translate(single, [dp.railLowestZ - 4.0, 20.0, 0]);

  // Thin breakaway stabilizer webs between the 4 vertical rails (clear of all top & under-board screw pockets)
  const flangeMidX = -dp.railLowestZ + 4.0 + dp.railTopZ * 0.5;
  const xHeelReach = Math.max(5.5, 4.0 + (dp.railBottomZ - dp.railLowestZ) + 1.8);
  const zLevels = [0.0, usableLen * 0.25, usableLen * 0.5, usableLen * 0.75, usableLen - 10.0];
  const bridges: ValidSolid[] = [];
  for (const z of zLevels) {
    const dz = z === 0 ? 1.2 : 1.4;
    bridges.push(boxFromMin(-xHeelReach, 20.5, z, xHeelReach * 2, 3.0, dz));
    bridges.push(boxFromMin(-xHeelReach, -23.5, z, xHeelReach * 2, 3.0, dz));
    bridges.push(boxFromMin(-flangeMidX - 1.2, -5.2, z, 2.4, 10.4, dz));
    bridges.push(boxFromMin(flangeMidX - 1.2, -5.2, z, 2.4, 10.4, dz));
  }

  return measurePart('dovetail_edge_rail_quad', assembleLongitudinalRailQuad(rail0, usableLen, bridges));
}

export function buildDovetailCornerCap(config: LegoTableConfig): BuiltPart {
  const dp = getDovetailProfile(config);
  const sealW = dp.sealWallWidthMm; // 1.8 mm flush +6.8 mm dust-seal L-skirt
  const topW = dp.topFlangeWidthMm; // 16.0 mm tucked corner flange
  const totalW = sealW + topW; // 17.8 mm

  // Tucked L-corner cap flush at railTopZ (+3.6 mm) below LEGO plate + full +6.8 mm dust-seal L-skirt
  const topPlate = boxFromMin(0, 0, 0, totalW - 0.2, totalW - 0.2, dp.railTopZ);
  const skirtX = boxFromMin(0, 0, dp.railBottomZ, sealW, totalW - 0.2, dp.boxTopRimZ - dp.railBottomZ);
  const skirtY = boxFromMin(0, 0, dp.railBottomZ, totalW - 0.2, sealW, dp.boxTopRimZ - dp.railBottomZ);
  const fused = fuseBatch([topPlate, skirtX, skirtY]);

  // 1 centered flush #6 x 1/2" countersunk pocket at (sealW + 8, sealW + 8) w/ 45-deg +Y teardrop roof (0 supports)
  const sx = sealW + topW * 0.5;
  const sy = sealW + topW * 0.5;
  const shaftR = 1.9;
  const headR = 3.6;
  const headDepth = 2.0;
  const sc = buildVerticalCountersinkCutter(sx, sy, dp.railTopZ, dp.railTopZ, shaftR, headR, headDepth);

  const kShaft = shaftR * Math.SQRT1_2;
  const teardropShaft = new Sketcher('XY', -0.5)
    .movePointerTo([sx - kShaft, sy + kShaft])
    .lineTo([sx, sy + shaftR * Math.SQRT2])
    .lineTo([sx + kShaft, sy + kShaft])
    .close()
    .extrude(dp.railTopZ + 1.0);

  const zConeBot = dp.railTopZ - headDepth;
  const zConeTop = dp.railTopZ + 0.5;
  const topConeR = headR + (headR - shaftR) * (0.5 / headDepth);
  const teardropAt = (r: number, z: number) => {
    const k = r * Math.SQRT1_2;
    return new Sketcher('XY', z)
      .movePointerTo([sx - k, sy + k])
      .lineTo([sx, sy + r * Math.SQRT2])
      .lineTo([sx + k, sy + k])
      .close()
      .wire;
  };
  const teardropHead = asValidSolid(
    unwrap(loft([teardropAt(shaftR, zConeBot), teardropAt(topConeR, zConeTop)], { ruled: true }))
  );

  const assembled = cutBatch(fused, [sc, asValidSolid(teardropShaft), teardropHead]);

  // Rotate +Y -> +Z_print so outer Y=0 face rests flat on PEI bed (Z_print = 0, 0 supports)
  const printReady = translate(rotate(assembled, 90, { axis: [1, 0, 0] }), [0, dp.boxTopRimZ, 0]);
  return measurePart('dovetail_corner_cap', printReady);
}

interface BoxLatchMetrics {
  W: number;
  D: number;
  H: number;
  wall: number;
  floorT: number;
  R: number;
  latchW: number;
  totalProjectionMm: number;
  sealWallWidthMm: number;
  zShift: number;
  zNoseTop: number;
  zNeckTop: number;
  zNeckBot: number;
  zNoseBot: number;
  ySpine: number;
  yNeck: number;
  yGrooveTop: number;
}

function getBoxLatchMetrics(config: LegoTableConfig): BoxLatchMetrics {
  const specs = computeDerivedSpecs(config);
  const dp = specs.dovetail;
  const W = specs.boxWidthMm;
  const D = specs.boxBodyDepthMm;
  const H = config.boxHeightMm;
  const wall = config.boxWallMm;
  const floorT = wall;
  const R = specs.effectiveOuterRadiusMm;
  const latchW = Math.max(76, W - 12);
  const zShift = H - dp.boxTopRimZ;

  return {
    W,
    D,
    H,
    wall,
    floorT,
    R,
    latchW,
    totalProjectionMm: dp.totalProjectionMm,
    sealWallWidthMm: dp.sealWallWidthMm,
    zShift,
    zNoseTop: dp.noseTopZ + zShift,
    zNeckTop: dp.neckTopZ + zShift,
    zNeckBot: dp.neckBottomZ + zShift,
    zNoseBot: dp.noseBottomZ + zShift,
    ySpine: -(dp.neckDepthMm + dp.flareDepthMm),
    yNeck: -dp.flareDepthMm,
    yGrooveTop: -(dp.flareDepthMm - dp.upperGrooveDraftMm),
  };
}

function sketchRoundedProfile(
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  rBack: number,
  rFront: number,
  z: number
) {
  const k = 1 - Math.SQRT1_2;
  const w = xMax - xMin;
  const d = yMax - yMin;
  const rb = Math.max(0.5, Math.min(rBack, w * 0.45, d * 0.45));
  const rf = Math.max(0.5, Math.min(rFront, w * 0.45, d * 0.45));
  return new Sketcher('XY', z)
    .movePointerTo([xMin + rb, yMin])
    .lineTo([xMax - rb, yMin])
    .threePointsArcTo([xMax, yMin + rb], [xMax - rb * k, yMin + rb * k])
    .lineTo([xMax, yMax - rf])
    .threePointsArcTo([xMax - rf, yMax], [xMax - rf * k, yMax - rf * k])
    .lineTo([xMin + rf, yMax])
    .threePointsArcTo([xMin, yMax - rf], [xMin + rf * k, yMax - rf * k])
    .lineTo([xMin, yMin + rb])
    .threePointsArcTo([xMin + rb, yMin], [xMin + rb * k, yMin + rb * k])
    .close();
}

function makeRoundedProfileWire(
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  rBack: number,
  rFront: number,
  z: number
): Wire {
  return sketchWires(sketchRoundedProfile(xMin, xMax, yMin, yMax, rBack, rFront, z));
}

function yFrontAtX(x: number, halfW: number, D: number, inset: number, rf: number): number {
  const xEdge = halfW - inset;
  const yEdge = D - inset;
  const xStraight = xEdge - rf;
  const ax = Math.abs(x);
  if (ax <= xStraight) return yEdge;
  const dx = Math.min(Math.max(0, rf - 0.1), ax - xStraight);
  return yEdge - rf + Math.sqrt(Math.max(0, rf * rf - dx * dx));
}

function flipBoxUpsideDown(solid: ValidSolid, heightMm: number): ValidSolid {
  // Exact coordinate involution (x, y, z) -> (-x, y, heightMm - z):
  // keeps Y unchanged while seating the flat box top rim flush at Z_print = 0 on the PEI bed.
  return translate(rotate(solid, 180, { axis: [0, 1, 0] }), [0, 0, heightMm]);
}

function buildCornerStabilizerFins(
  m: BoxLatchMetrics,
  R: number,
  inMax: number,
  hCurve: number
): ValidSolid[] {
  // 4 lightweight symmetric tapered corner fins (1.68 mm = 4 Arachne lines, ~1.5–2.2 cm³ / ~1.8 g/box):
  // sculpted inward taper from Z_box = hCurve (setback 4.5 mm) to Z_box = 0 (setback 8.0 mm)
  // eliminates sharp corners while stabilizing detached boxes against rocking on flat tables (0 supports).
  const finT = 1.68;
  const sbTop = Math.min(4.5, inMax * 0.45);
  const sbBot = Math.min(8.0, inMax * 0.72);
  const rRearBot = Math.min(14.0, Math.max(8.0, R - sbBot));
  const rRearTop = Math.min(14.0, Math.max(8.0, R - sbTop));
  const rFrontBot = Math.max(4.0, R - sbBot);
  const rFrontTop = Math.max(4.0, R - sbTop);

  const clipFrustum = asValidSolid(
    unwrap(
      loft(
        [
          makeRoundedProfileWire(
            -m.W * 0.5 + sbBot,
            m.W * 0.5 - sbBot,
            sbBot,
            m.D - sbBot,
            rRearBot,
            rFrontBot,
            0
          ),
          makeRoundedProfileWire(
            -m.W * 0.5 + sbTop,
            m.W * 0.5 - sbTop,
            sbTop,
            m.D - sbTop,
            rRearTop,
            rFrontTop,
            hCurve
          ),
        ],
        { ruled: true }
      )
    )
  );

  const finLen = inMax * Math.SQRT2 + R * 0.5 + 16;
  const rRearAnchor = Math.min(14.0, Math.max(8.0, R * 0.65));
  const placedFins = [
    translate(
      rotate(translate(box(finLen, finT, hCurve), [-finLen * 0.5, -finT * 0.5, 0]), 45, { at: [0, 0, 0] }),
      [-m.W * 0.5 + rRearAnchor, rRearAnchor, 0]
    ),
    translate(
      rotate(translate(box(finLen, finT, hCurve), [-finLen * 0.5, -finT * 0.5, 0]), 135, { at: [0, 0, 0] }),
      [m.W * 0.5 - rRearAnchor, rRearAnchor, 0]
    ),
    translate(
      rotate(translate(box(finLen, finT, hCurve), [-finLen * 0.5, -finT * 0.5, 0]), 45, { at: [0, 0, 0] }),
      [m.W * 0.5 - R, m.D - R, 0]
    ),
    translate(
      rotate(translate(box(finLen, finT, hCurve), [-finLen * 0.5, -finT * 0.5, 0]), 135, { at: [0, 0, 0] }),
      [-m.W * 0.5 + R, m.D - R, 0]
    ),
  ];

  return placedFins.map((f) => asValidSolid(unwrap(intersect(f, clipFrustum))));
}

interface DetentZoneLayout {
  zoneWidth: number;
  zoneCenters: number[];
}

function getBoxDetentZoneLayout(W: number, latchW: number, boxDividers: number): DetentZoneLayout {
  if (boxDividers <= 1) {
    const zoneWidth = Math.min(36, Math.max(22, Math.floor(latchW * 0.22)));
    const cx = Math.min(latchW * 0.28, W * 0.25);
    return { zoneWidth, zoneCenters: [-cx, cx] };
  }
  const bays = boxDividers + 1;
  const bayWidth = W / bays;
  const zoneWidth = Math.min(36, Math.max(16, Math.floor(bayWidth - 11)));
  if (boxDividers === 2) {
    // Symmetric outer bays (centers at +/- W/3, well clear of dividers at +/- W/6)
    const cx = Math.min(latchW * 0.34, W / 3);
    return { zoneWidth, zoneCenters: [-cx, cx] };
  }
  // Even/odd >= 3 dividers: pick symmetric inner pair clear of all blades
  const cx = Math.floor(bays / 2) % 2 === 1 ? bayWidth * 0.5 : bayWidth;
  return { zoneWidth, zoneCenters: [-cx, cx] };
}

function buildXKeywaySolid(
  cx: number,
  zTop: number,
  zBot: number,
  yFront: number,
  yBack: number,
  wNeck: number,
  wHead: number
): ValidSolid {
  const roofH = yBack - yFront;
  const xyRaw = new Sketcher('XY', zBot - roofH - 0.2)
    .movePointerTo([cx - wNeck * 0.5, yFront - 0.2])
    .lineTo([cx + wNeck * 0.5, yFront - 0.2])
    .lineTo([cx + wHead * 0.5, yBack])
    .lineTo([cx - wHead * 0.5, yBack])
    .close()
    .extrude(zTop - (zBot - roofH) + 0.4);
  const yzRaw = new Sketcher('YZ')
    .movePointerTo([yFront, zTop])
    .lineTo([yBack + 0.1, zTop])
    .lineTo([yBack + 0.1, zBot])
    .lineTo([yFront, zBot - roofH])
    .close()
    .extrude(wHead + 1.0);
  const yzSlab = translate(asValidSolid(yzRaw), [cx - (wHead + 1.0) * 0.5, 0, 0]);
  return asValidSolid(unwrap(intersect(asValidSolid(xyRaw), yzSlab)));
}

function buildRecessedPocketSolids(
  zShift: number,
  zoneWidth: number,
  zoneCenters: readonly number[],
  wall: number
): { innerBosses: ValidSolid[]; outerCuts: ValidSolid[]; keywayCuts: ValidSolid[] } {
  const innerBosses: ValidSolid[] = [];
  const outerCuts: ValidSolid[] = [];
  const keywayCuts: ValidSolid[] = [];

  for (const cx of zoneCenters) {
    const bossW = zoneWidth + wall * 2;
    const bossDepth = 4.2 + wall;
    const bossRaw = new Sketcher('YZ')
      .movePointerTo([0.2, zShift - 3.2 + wall])
      .lineTo([bossDepth, zShift - 7.0])
      .lineTo([bossDepth, zShift - 17.6])
      .lineTo([0.2, zShift - 21.4 - wall])
      .close()
      .extrude(bossW);
    innerBosses.push(translate(asValidSolid(bossRaw), [cx - bossW * 0.5, 0, 0]));

    const cutRaw = new Sketcher('YZ')
      .movePointerTo([-0.6, zShift - 3.2])
      .lineTo([0.0, zShift - 3.2])
      .lineTo([2.8, zShift - 6.0])
      .lineTo([2.8, zShift - 18.6])
      .lineTo([0.0, zShift - 21.4])
      .lineTo([-0.6, zShift - 21.4])
      .close()
      .extrude(zoneWidth);
    outerCuts.push(translate(asValidSolid(cutRaw), [cx - zoneWidth * 0.5, 0, 0]));

    const kwOff = zoneWidth * 0.26;
    for (const kx of [cx - kwOff, cx + kwOff]) {
      // Top and bottom X-dovetail keyways w/ 45-deg upside-down roofs (0 supports, 3-axis interlock)
      keywayCuts.push(
        buildXKeywaySolid(kx, zShift - 6.1, zShift - 7.3, 2.75, 4.0, 3.2, 5.4),
        buildXKeywaySolid(kx, zShift - 16.65, zShift - 17.5, 2.75, 3.8, 3.2, 5.4)
      );
    }
  }

  return { innerBosses, outerCuts, keywayCuts };
}

function buildUpperHookAndFlange(
  H: number,
  zNoseTop: number,
  zNeckTop: number,
  ySpine: number,
  yNeck: number,
  yGrooveTop: number,
  totalProjectionMm: number,
  sealWallWidthMm: number,
  latchW: number,
  flangeWidth: number,
  hookClearMm: number
): [ValidSolid, ValidSolid] {
  const hookBackY = ySpine + hookClearMm;
  const hookRaw = new Sketcher('YZ')
    .movePointerTo([0.5, H])
    .lineTo([hookBackY, H])
    .lineTo([hookBackY, zNeckTop + hookClearMm + 0.8])
    .lineTo([hookBackY + 0.8, zNeckTop + hookClearMm])
    .lineTo([yNeck - hookClearMm, zNeckTop + hookClearMm])
    .lineTo([yGrooveTop - hookClearMm, zNoseTop + hookClearMm])
    .lineTo([0.5, zNoseTop + hookClearMm])
    .close()
    .extrude(latchW);
  const upperHook = translate(asValidSolid(hookRaw), [-latchW * 0.5, 0, 0]);

  // Overhanging flush top flange spans Y in [-(totalProjectionMm - sealWallWidthMm - 0.25) .. +0.5] (+6.8 mm top rim stops 0.25 mm from +6.8 mm seal wall)
  const overhangY = -(totalProjectionMm - sealWallWidthMm - 0.25);
  const flangeRaw = new Sketcher('YZ')
    .movePointerTo([overhangY, H])
    .lineTo([0.5, H])
    .lineTo([0.5, H - 1.8])
    .lineTo([overhangY + 0.4, H - 1.8])
    .lineTo([overhangY, H - 1.4])
    .close()
    .extrude(flangeWidth);
  const flushTopFlange = translate(asValidSolid(flangeRaw), [-flangeWidth * 0.5, 0, 0]);
  return [upperHook, flushTopFlange];
}

function buildTpuBowArchSolid(
  zShift: number,
  zoneWidth: number,
  zoneCenters: readonly number[],
  preloadMm: number,
  slideGap: number,
  heightMm: number
): ValidSolid {
  const archW = zoneWidth - slideGap * 2;
  const p = preloadMm;
  const lugInset = slideGap > 0 ? 0.14 : 0.0;
  const parts: ValidSolid[] = [];

  for (const cx of zoneCenters) {
    // 14-vertex hollow compliant 95A TPU bow-arch (all upside-down print faces <= 45 deg -> 0 supports!)
    const archRaw = new Sketcher('YZ')
      .movePointerTo([2.8, zShift - 7.4])
      .lineTo([2.8, zShift - 6.0])
      .lineTo([0.2, zShift - 3.4])
      .lineTo([0.0, zShift - 3.6])
      .lineTo([0.0, zShift - 7.0])
      .lineTo([-(3.0 + p), zShift - (10.0 + p)])
      .lineTo([-(3.0 + p), zShift - 12.8])
      .lineTo([0.0, zShift - 16.4])
      .lineTo([0.0, zShift - 20.6])
      .lineTo([0.4, zShift - 21.0])
      .lineTo([2.8, zShift - 18.6])
      .lineTo([2.8, zShift - 16.6])
      .lineTo([-1.0, zShift - 12.8])
      .lineTo([-1.0, zShift - 11.2])
      .close()
      .extrude(archW);
    parts.push(translate(asValidSolid(archRaw), [cx - archW * 0.5, 0, 0]));

    const kwOff = zoneWidth * 0.26;
    for (const kx of [cx - kwOff, cx + kwOff]) {
      parts.push(
        buildXKeywaySolid(
          kx,
          zShift - 6.1 - lugInset,
          zShift - 7.3 + lugInset,
          2.75,
          4.0 - lugInset,
          3.2 - lugInset * 2,
          5.4 - lugInset * 2
        ),
        buildXKeywaySolid(
          kx,
          zShift - 16.65 - lugInset,
          zShift - 17.5 + lugInset,
          2.75,
          3.8 - lugInset,
          3.2 - lugInset * 2,
          5.4 - lugInset * 2
        )
      );
    }
  }

  const rightSideUpTpu = fuseBatch(parts);
  return flipBoxUpsideDown(rightSideUpTpu, heightMm);
}

type Pt2 = [number, number];

function clipPolygonHalfPlane(
  poly: readonly Pt2[],
  inside: (p: Pt2) => boolean,
  intersectEdge: (a: Pt2, b: Pt2) => Pt2
): Pt2[] {
  if (poly.length === 0) return [];
  const out: Pt2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn) {
      if (!prevIn) out.push(intersectEdge(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersectEdge(prev, cur));
    }
  }
  return out;
}

function clipStripToRect(
  p0: Pt2,
  p1: Pt2,
  halfWidth: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number
): Pt2[] | null {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const nx = (-dy / len) * halfWidth;
  const ny = (dx / len) * halfWidth;
  let poly: Pt2[] = [
    [p0[0] + nx, p0[1] + ny],
    [p1[0] + nx, p1[1] + ny],
    [p1[0] - nx, p1[1] - ny],
    [p0[0] - nx, p0[1] - ny],
  ];

  poly = clipPolygonHalfPlane(
    poly,
    (p) => p[0] >= xMin,
    (a, b) => {
      const t = (xMin - a[0]) / (b[0] - a[0]);
      return [xMin, a[1] + t * (b[1] - a[1])];
    }
  );
  poly = clipPolygonHalfPlane(
    poly,
    (p) => p[0] <= xMax,
    (a, b) => {
      const t = (xMax - a[0]) / (b[0] - a[0]);
      return [xMax, a[1] + t * (b[1] - a[1])];
    }
  );
  poly = clipPolygonHalfPlane(
    poly,
    (p) => p[1] >= yMin,
    (a, b) => {
      const t = (yMin - a[1]) / (b[1] - a[1]);
      return [a[0] + t * (b[0] - a[0]), yMin];
    }
  );
  poly = clipPolygonHalfPlane(
    poly,
    (p) => p[1] <= yMax,
    (a, b) => {
      const t = (yMax - a[1]) / (b[1] - a[1]);
      return [a[0] + t * (b[0] - a[0]), yMax];
    }
  );

  // Deduplicate near-identical clipped corners
  const clean: Pt2[] = [];
  for (const pt of poly) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-3) {
      clean.push(pt);
    }
  }
  if (clean.length > 1 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) <= 1e-3) {
    clean.pop();
  }
  if (clean.length < 3) return null;

  let area2 = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area2) * 0.5 > 0.05 ? clean : null;
}

function extrudePolygon(poly: readonly Pt2[], z0: number, dz: number): ValidSolid {
  const sk = new Sketcher('XY', z0).movePointerTo(poly[0]);
  for (let i = 1; i < poly.length; i++) {
    sk.lineTo(poly[i]);
  }
  return asValidSolid(sk.close().extrude(dz));
}

function buildChamferedHorizontalSlot(
  slotW: number,
  slotH: number,
  cutIn: number,
  cutOut: number
): ValidSolid {
  const hh = slotH * 0.5;
  const hw = Math.max(hh + 0.5, slotW * 0.5);
  // 45°-chamfered horizontal slot in XZ extruded along -Y (Y in [-cutIn, +cutOut])
  const raw = new Sketcher('XZ', -cutOut)
    .movePointerTo([-hw, 0])
    .lineTo([-hw + hh, -hh])
    .lineTo([hw - hh, -hh])
    .lineTo([hw, 0])
    .lineTo([hw - hh, hh])
    .lineTo([-hw + hh, hh])
    .close()
    .extrude(cutIn + cutOut);
  return asValidSolid(raw);
}

function buildCurvedBottomDustMesh(
  shellOnly: ValidSolid,
  m: BoxLatchMetrics,
  rArc: number,
  inMax: number,
  dzBevel: number,
  hCurve: number,
  inFloorInner: number,
  divXs: readonly number[],
  divT: number,
  pattern: Exclude<BoxMeshPattern, 'none'>
): ValidSolid {
  const rf = Math.max(1.5, m.R - inFloorInner * 0.55 - m.wall * 0.45);
  const rb = Math.max(1.0, 2.0 + inFloorInner * 0.15);
  const marginX = Math.max(3.2, Math.max(rb, rf) * (1 - Math.SQRT1_2) + 1.4);
  const marginY = Math.min(marginX, Math.max(1.8, (m.D - 2 * inFloorInner) * 0.16));

  const meshXMin = -m.W * 0.5 + inFloorInner + marginX;
  const meshXMax = m.W * 0.5 - inFloorInner - marginX;
  const meshYMin = inFloorInner + marginY;
  const meshYMax = m.D - inFloorInner - marginY;
  const meshW = meshXMax - meshXMin;
  const meshD = meshYMax - meshYMin;

  const cutters: ValidSolid[] = [];
  const ribs: ValidSolid[] = [];
  const hasFlatMesh = meshW >= 16 && meshD >= 6.0;

  // 1. Flat-center dust sifting floor (fast front-to-back 2.35 mm slots for horizontal patterns, or 2-tier ±26° diamond lattice)
  if (hasFlatMesh) {
    const interiorDivs = divXs.filter((dx) => dx > meshXMin + 2.0 && dx < meshXMax - 2.0);
    const pierW = Math.max(divT, 1.5);

    if (pattern !== 'diamonds') {
      const pierGuardFlat = pierW * 0.5 + 1.5;
      const bayStarts = [meshXMin, ...interiorDivs.map((dx) => dx + pierGuardFlat)];
      const bayEnds = [...interiorDivs.map((dx) => dx - pierGuardFlat), meshXMax];
      const slotW = 2.35;
      const pitch = 4.6;
      for (let b = 0; b < bayStarts.length; b++) {
        const bx0 = bayStarts[b];
        const bx1 = bayEnds[b];
        const mid = (bx0 + bx1) * 0.5;
        const half = (bx1 - bx0) * 0.5 - slotW * 0.5;
        if (half < 0.2) continue;
        const kMax = Math.floor(half / pitch);
        for (let k = -kMax; k <= kMax; k++) {
          cutters.push(
            box(slotW, meshD, m.wall + 2.0, {
              at: [mid + k * pitch, (meshYMin + meshYMax) * 0.5, m.wall * 0.5],
            })
          );
        }
      }
    } else {
      cutters.push(boxFromMin(meshXMin, meshYMin, -0.6, meshW, meshD, m.wall + 1.2));

      const ribMm = 1.45;
      const pitchPerp = 3.6; // perpendicular hole clearance = 2.15 mm < Ø3.18 mm LEGO bar
      const zMid = Number((m.wall * 0.5).toFixed(2));
      const bayStarts = [meshXMin, ...interiorDivs.map((dx) => dx + pierW * 0.5)];
      const bayEnds = [...interiorDivs.map((dx) => dx - pierW * 0.5), meshXMax];

      for (const dx of interiorDivs) {
        ribs.push(boxFromMin(dx - pierW * 0.5, meshYMin - 1.0, 0, pierW, meshD + 2.0, m.wall));
      }

      const thetaRad = (26 * Math.PI) / 180;
      const sinT = Math.sin(thetaRad);
      const cosT = Math.cos(thetaRad);
      const halfExt = meshW + meshD + 40;
      const yClipMin = meshYMin - 1.0;
      const yClipMax = meshYMax + 1.0;

      for (let b = 0; b < bayStarts.length; b++) {
        const bx0 = bayStarts[b] - 0.8;
        const bx1 = bayEnds[b] + 0.8;
        if (bx1 - bx0 < 4.0) continue;

        for (const tier of [1, 2] as const) {
          const ux = tier === 1 ? sinT : -sinT;
          const uy = cosT;
          const nx = uy; // normal to strip axis
          const ny = -ux;
          const corners: Pt2[] = [
            [bx0, yClipMin],
            [bx1, yClipMin],
            [bx1, yClipMax],
            [bx0, yClipMax],
          ];
          let dMin = Infinity;
          let dMax = -Infinity;
          for (const [cx, cy] of corners) {
            const d = cx * nx + cy * ny;
            if (d < dMin) dMin = d;
            if (d > dMax) dMax = d;
          }
          const z0 = tier === 1 ? zMid : 0;
          const dz = tier === 1 ? m.wall - zMid : zMid + 0.08;
          const dMid = (dMin + dMax) * 0.5;
          const kMin = Math.ceil((dMin - dMid - ribMm * 0.5) / pitchPerp);
          const kMax = Math.floor((dMax - dMid + ribMm * 0.5) / pitchPerp);
          for (let k = kMin; k <= kMax; k++) {
            const d = dMid + k * pitchPerp;
            const cx = d * nx;
            const cy = d * ny;
            const poly = clipStripToRect(
              [cx - ux * halfExt, cy - uy * halfExt],
              [cx + ux * halfExt, cy + uy * halfExt],
              ribMm * 0.5,
              bx0,
              bx1,
              yClipMin,
              yClipMax
            );
            if (poly) {
              ribs.push(extrudePolygon(poly, z0, dz));
            }
          }
        }
      }
    }
  }

  // 2. Meridian-projected dust-sifting perforations wrapping across the full curved bottom and up the walls to 1/4" (6.35 mm) shy of latch
  const sBevel = dzBevel * Math.SQRT2;
  const sArc = rArc * (Math.PI / 4);
  const evalMeridian = (s: number): { inset: number; z: number; theta: number } => {
    if (s <= sBevel) {
      const f = sBevel > 1e-6 ? s / sBevel : 0;
      return { inset: inMax - dzBevel * f, z: dzBevel * f, theta: Math.PI / 4 };
    }
    if (s <= sBevel + sArc) {
      const theta = Math.PI / 4 - (s - sBevel) / rArc;
      return {
        inset: rArc * (1 - Math.cos(theta)),
        z: dzBevel + rArc * (Math.SQRT1_2 - Math.sin(theta)),
        theta,
      };
    }
    return { inset: 0, z: hCurve + (s - sBevel - sArc), theta: 0 };
  };
  const zToMeridianS = (z: number): number => {
    if (z <= dzBevel) return Math.max(0, z) * Math.SQRT2;
    if (z <= hCurve) {
      const ratio = Math.max(0, Math.min(Math.SQRT1_2, Math.SQRT1_2 - (z - dzBevel) / rArc));
      return sBevel + rArc * (Math.PI / 4 - Math.asin(ratio));
    }
    return sBevel + sArc + (z - hCurve);
  };

  const zMaxSide = Math.min(m.H - 8.5, m.zNeckTop - 6.35);
  const zMaxRear = Math.min(zMaxSide, m.zShift - 21.4 - m.wall - 6.35);
  const cutIn = m.wall + 2.6;
  const cutOut = 2.0;
  const pierGuard = Math.max(divT, 1.5) * 0.5 + 1.5;

  const isDiamonds = pattern === 'diamonds';
  const isBrickSlots = pattern === 'brick-slots';
  const aDia = 1.45;
  const bDia = 3.55;
  const slotH = 2.40;
  const brickW = 18.0;
  const halfV = isDiamonds ? bDia : slotH * 0.5;
  const pitchRow = isDiamonds ? 5.5 : isBrickSlots ? 5.4 : 6.0;
  const pitchCol = isDiamonds ? 5.2 : 22.0;
  const sStart = halfV + (isDiamonds ? Math.max(1.4, m.wall * 0.65 + 0.8) : Math.max(1.8, m.wall * 0.65 + 1.0));

  // Sketcher('XZ', -cutOut) starts at Y=+cutOut and extrudes along -Y to Y=-cutIn (into box interior)
  const fixedProto = isDiamonds
    ? asValidSolid(
        new Sketcher('XZ', -cutOut)
          .movePointerTo([0, -bDia])
          .lineTo([aDia, 0])
          .lineTo([0, bDia])
          .lineTo([-aDia, 0])
          .close()
          .extrude(cutIn + cutOut)
      )
    : isBrickSlots
      ? buildChamferedHorizontalSlot(brickW, slotH, cutIn, cutOut)
      : null;

  const slotProtoCache = new Map<string, ValidSolid>();
  const getLongSlotProto = (w: number): ValidSolid => {
    const key = w.toFixed(2);
    let p = slotProtoCache.get(key);
    if (!p) {
      p = buildChamferedHorizontalSlot(Number(key), slotH, cutIn, cutOut);
      slotProtoCache.set(key, p);
    }
    return p;
  };

  // Front & rear walls (normal tilts from 45° bevel -> curve -> vertical, stopping 6.35 mm shy of latch / TPU bosses)
  for (const side of ['front', 'rear'] as const) {
    const sEnd = zToMeridianS(side === 'front' ? zMaxSide : zMaxRear) - halfV - 0.4;
    if (sEnd < sStart) continue;
    const nRows = Math.max(1, Math.floor((sEnd - sStart) / pitchRow) + 1);
    for (let r = 0; r < nRows; r++) {
      const s = nRows === 1 ? (sStart + sEnd) * 0.5 : sStart + ((sEnd - sStart) * r) / (nRows - 1);
      const { inset, z, theta } = evalMeridian(s);
      const rfRow = Math.max(2.0, m.R - inset * 0.55);
      const rbRow = Math.max(1.2, 2.0 + inset * 0.15);
      const guard = inset + (side === 'front' ? rfRow + 1.2 : rbRow + 1.6);
      const xMinSlope = -m.W * 0.5 + guard;
      const xMaxSlope = m.W * 0.5 - guard;
      const slopeDivs = divXs.filter((dx) => dx > xMinSlope + 2.0 && dx < xMaxSlope - 2.0);
      const sBayStarts = [xMinSlope, ...slopeDivs.map((dx) => dx + pierGuard)];
      const sBayEnds = [...slopeDivs.map((dx) => dx - pierGuard), xMaxSlope];
      const deg = (theta * 180) / Math.PI;
      const orientFrontRear = (base: ValidSolid) =>
        side === 'front'
          ? rotate(base, -deg, { axis: [1, 0, 0] })
          : rotate(rotate(base, 180, { axis: [0, 0, 1] }), deg, { axis: [1, 0, 0] });
      const yPos = side === 'front' ? m.D - inset : inset;

      if (fixedProto) {
        const rowProto = orientFrontRear(fixedProto);
        const stag = r % 2 === 1 ? pitchCol * 0.5 : 0;
        const marginEnd = isDiamonds ? aDia : brickW * 0.5;
        for (let bi = 0; bi < sBayStarts.length; bi++) {
          const bx0 = sBayStarts[bi] + marginEnd;
          const bx1 = sBayEnds[bi] - marginEnd;
          if (bx1 <= bx0) continue;
          const kMin = Math.ceil((bx0 - stag) / pitchCol);
          const kMax = Math.floor((bx1 - stag) / pitchCol);
          for (let k = kMin; k <= kMax; k++) {
            const cx = stag + k * pitchCol;
            cutters.push(translate(rowProto, [cx, yPos, z]));
          }
        }
      } else {
        for (let bi = 0; bi < sBayStarts.length; bi++) {
          const bx0 = sBayStarts[bi] + 0.5;
          const bx1 = sBayEnds[bi] - 0.5;
          const span = bx1 - bx0;
          if (span < 12.0) continue;
          if (span >= 28.0) {
            const subW = (span - 4.0) * 0.5;
            const rp = orientFrontRear(getLongSlotProto(subW));
            cutters.push(
              translate(rp, [bx0 + subW * 0.5, yPos, z]),
              translate(rp, [bx1 - subW * 0.5, yPos, z])
            );
          } else {
            const rp = orientFrontRear(getLongSlotProto(span));
            cutters.push(translate(rp, [(bx0 + bx1) * 0.5, yPos, z]));
          }
        }
      }
    }
  }

  // Left & right walls (full curve + side walls up to zMaxSide, 1/4" shy of latch)
  const sEndLR = zToMeridianS(zMaxSide) - halfV - 0.4;
  if (sEndLR >= sStart) {
    const nRowsLR = Math.max(1, Math.floor((sEndLR - sStart) / pitchRow) + 1);
    for (let r = 0; r < nRowsLR; r++) {
      const s = nRowsLR === 1 ? (sStart + sEndLR) * 0.5 : sStart + ((sEndLR - sStart) * r) / (nRowsLR - 1);
      const { inset, z, theta } = evalMeridian(s);
      const rfRow = Math.max(2.0, m.R - inset * 0.55);
      const rbRow = Math.max(1.2, 2.0 + inset * 0.15);
      const deg = (theta * 180) / Math.PI;
      const orientRight = (base: ValidSolid) => rotate(rotate(base, -90, { axis: [0, 0, 1] }), deg, { axis: [0, 1, 0] });
      const orientLeft = (base: ValidSolid) => rotate(rotate(base, 90, { axis: [0, 0, 1] }), -deg, { axis: [0, 1, 0] });

      if (fixedProto) {
        const marginSide = isDiamonds ? aDia : brickW * 0.5;
        const y0Side = inset + rbRow + 1.8 + marginSide;
        const y1Side = m.D - inset - rfRow - 1.2 - marginSide;
        if (y1Side <= y0Side) continue;
        const stag = r % 2 === 1 ? pitchCol * 0.5 : 0;
        const rightProto = orientRight(fixedProto);
        const leftProto = orientLeft(fixedProto);
        const yAnchor = m.D * 0.5;
        const kMin = Math.ceil((y0Side - yAnchor - stag) / pitchCol);
        const kMax = Math.floor((y1Side - yAnchor - stag) / pitchCol);
        for (let k = kMin; k <= kMax; k++) {
          const cy = yAnchor + stag + k * pitchCol;
          cutters.push(
            translate(leftProto, [-m.W * 0.5 + inset, cy, z]),
            translate(rightProto, [m.W * 0.5 - inset, cy, z])
          );
        }
      } else {
        const y0Side = inset + rbRow + 2.2;
        const y1Side = m.D - inset - rfRow - 1.5;
        const span = y1Side - y0Side;
        if (span < 10.0) continue;
        if (span >= 48.0) {
          const subW = (span - 4.0) * 0.5;
          const proto = getLongSlotProto(subW);
          const lp = orientLeft(proto);
          const rp = orientRight(proto);
          const c0 = y0Side + subW * 0.5;
          const c1 = y1Side - subW * 0.5;
          cutters.push(
            translate(lp, [-m.W * 0.5 + inset, c0, z]),
            translate(lp, [-m.W * 0.5 + inset, c1, z]),
            translate(rp, [m.W * 0.5 - inset, c0, z]),
            translate(rp, [m.W * 0.5 - inset, c1, z])
          );
        } else {
          const proto = getLongSlotProto(span);
          const cy = (y0Side + y1Side) * 0.5;
          cutters.push(
            translate(orientLeft(proto), [-m.W * 0.5 + inset, cy, z]),
            translate(orientRight(proto), [m.W * 0.5 - inset, cy, z])
          );
        }
      }
    }
  }

  const perforatedShell = cutters.length > 0 ? cutBatch(shellOnly, cutters) : shellOnly;
  return ribs.length > 0 ? fuseBatch([perforatedShell, ...ribs]) : perforatedShell;
}

export function buildBoxRigidBody(config: LegoTableConfig): BuiltPart {
  const m = getBoxLatchMetrics(config);
  const R = m.R;

  // Conformal <= 45-deg self-supporting curved bottom + compact flat center bridge floor.
  // When flipped upside down onto the PEI plate, both interior & exterior bottom arch smoothly
  // at <= 45 deg so zero supports are needed and thin walls save ~45% filament!
  const maxSafeInset = Math.min(m.D * 0.30, m.W * 0.30, m.H * 0.45);
  let rArc = Math.min(config.boxBottomScoopRadiusMm * 1.1, maxSafeInset / 0.95);
  let dzBevel = Math.min(
    config.boxBottomScoopRadiusMm * 0.95,
    Math.max(4.0, maxSafeInset - rArc * (1 - Math.SQRT1_2))
  );
  // Keep curved bottom strictly below the upper tongue, lower rigid heel & recessed pocket bosses (top 31.0 mm)
  const rawCurveH = rArc * Math.SQRT1_2 + dzBevel;
  const maxCurveH = Math.max(18.0, m.H - 31.0);
  if (rawCurveH > maxCurveH) {
    const kCurve = maxCurveH / rawCurveH;
    rArc *= kCurve;
    dzBevel *= kCurve;
  }
  const inArc = rArc * (1 - Math.SQRT1_2);
  const inMax = inArc + dzBevel;
  const hCurve = rArc * Math.SQRT1_2 + dzBevel;

  const arcSteps = 6;
  const stations: Array<{ z: number; inset: number }> = [{ z: 0, inset: inMax }];
  for (let i = 0; i <= arcSteps; i++) {
    const theta = (Math.PI / 4) * (1 - i / arcSteps); // 45 deg -> 0 deg (G1 into vertical wall)
    const z = dzBevel + rArc * (Math.SQRT1_2 - Math.sin(theta));
    const inset = rArc * (1 - Math.cos(theta));
    stations.push({ z, inset });
  }

  // Outer conformal loft (curved bottom -> vertical walls -> flat top rim at Z = H)
  const outerWires = stations.map((st) => {
    const rf = Math.max(2.0, R - st.inset * 0.55);
    const rb = Math.max(1.2, 2.0 + st.inset * 0.15);
    return makeRoundedProfileWire(
      -m.W * 0.5 + st.inset,
      m.W * 0.5 - st.inset,
      st.inset,
      m.D - st.inset,
      rb,
      rf,
      st.z
    );
  });
  outerWires.push(makeRoundedProfileWire(-m.W * 0.5, m.W * 0.5, 0, m.D, 2.0, R, m.H));
  const outerSolid = asValidSolid(unwrap(loft(outerWires, { ruled: true })));

  // Inner cavity loft offset inward along surface normal by m.wall
  const inFloorInner = inMax + m.wall * (Math.SQRT2 - 1);
  const innerStations: Array<{ z: number; inset: number }> = [{ z: m.wall, inset: inFloorInner }];
  for (let i = 0; i <= arcSteps; i++) {
    const theta = (Math.PI / 4) * (1 - i / arcSteps);
    const zOut = dzBevel + rArc * (Math.SQRT1_2 - Math.sin(theta));
    const inOut = rArc * (1 - Math.cos(theta));
    const zIn = zOut + m.wall * Math.sin(theta);
    const inIn = inOut + m.wall * Math.cos(theta);
    if (zIn > m.wall + 0.05) {
      innerStations.push({ z: zIn, inset: inIn });
    }
  }
  const innerWires = innerStations.map((st) => {
    const rf = Math.max(1.5, R - st.inset * 0.55 - m.wall * 0.45);
    const rb = Math.max(1.0, 2.0 + st.inset * 0.15);
    return makeRoundedProfileWire(
      -m.W * 0.5 + st.inset,
      m.W * 0.5 - st.inset,
      st.inset,
      m.D - st.inset,
      rb,
      rf,
      st.z
    );
  });
  innerWires.push(
    makeRoundedProfileWire(
      -m.W * 0.5 + m.wall,
      m.W * 0.5 - m.wall,
      m.wall,
      m.D - m.wall,
      2.0,
      Math.max(2.0, R - m.wall),
      m.H + 1.5
    )
  );
  const innerSolid = asValidSolid(unwrap(loft(innerWires, { ruled: true })));

  // Upper drop-in tongue + overhanging flush top rim (Z_print = 0 on PEI plate)
  const [upperHook, flushTopFlange] = buildUpperHookAndFlange(
    m.H,
    m.zNoseTop,
    m.zNeckTop,
    m.ySpine,
    m.yNeck,
    m.yGrooveTop,
    m.totalProjectionMm,
    m.sealWallWidthMm,
    m.latchW,
    m.W,
    config.railClutchClearanceMm
  );

  const finSolids = config.boxCornerFins
    ? [cutBatch(fuseBatch(buildCornerStabilizerFins(m, R, inMax, hCurve)), [innerSolid])]
    : [];
  let shellOnly = cutBatch(outerSolid, [innerSolid]);

  // Integral conformal dividers start flush at Z = H (Z_print = 0 on PEI bed) -> 0 supports!
  const divT = Math.max(1.26, Math.min(1.68, m.wall));
  const divXs: number[] = [];
  const divSolids: ValidSolid[] = [];
  if (config.boxDividers > 0) {
    for (let i = 1; i <= config.boxDividers; i++) {
      const dx = -m.W * 0.5 + (m.W * i) / (config.boxDividers + 1);
      divXs.push(dx);
      const yMaxBot = yFrontAtX(dx, m.W * 0.5, m.D, inMax, Math.max(2.0, R - inMax * 0.55));
      const sk = new Sketcher('YZ')
        .movePointerTo([inMax + m.wall * 0.5, m.wall * 0.5])
        .lineTo([yMaxBot - m.wall * 0.5, m.wall * 0.5]);
      for (let s = 1; s < stations.length; s++) {
        const st = stations[s];
        const rf = Math.max(2.0, R - st.inset * 0.55);
        const yf = yFrontAtX(dx, m.W * 0.5, m.D, st.inset, rf);
        sk.lineTo([yf - m.wall * 0.45, st.z + m.wall * 0.35]);
      }
      const yfTop = yFrontAtX(dx, m.W * 0.5, m.D, 0, R);
      sk.lineTo([yfTop - m.wall * 0.45, m.H]).lineTo([m.wall * 0.45, m.H]);
      for (let s = stations.length - 1; s >= 1; s--) {
        sk.lineTo([stations[s].inset + m.wall * 0.45, stations[s].z + m.wall * 0.35]);
      }
      const blade = translate(asValidSolid(sk.close().extrude(divT)), [dx - divT * 0.5, 0, 0]);
      divSolids.push(blade);
    }
  }

  const meshPattern: BoxMeshPattern = !config.boxBottomMesh ? 'none' : config.boxMeshPattern;
  if (meshPattern !== 'none') {
    shellOnly = buildCurvedBottomDustMesh(shellOnly, m, rArc, inMax, dzBevel, hCurve, inFloorInner, divXs, divT, meshPattern);
  }
  let body = fuseBatch([shellOnly, upperHook, flushTopFlange, ...finSolids, ...divSolids]);

  // Twin-zone recessed flex-pockets + X-dovetail keyways for double-anchored TPU bow-arches
  const layout = getBoxDetentZoneLayout(m.W, m.latchW, config.boxDividers);
  const { innerBosses, outerCuts, keywayCuts } = buildRecessedPocketSolids(
    m.zShift,
    layout.zoneWidth,
    layout.zoneCenters,
    m.wall
  );
  body = cutBatch(fuseBatch([body, ...innerBosses]), [...outerCuts, ...keywayCuts]);

  // Flip upside down so emitted STL / STEP / 3MF land directly support-free on the U1 PEI plate!
  const flipped = flipBoxUpsideDown(body, m.H);
  return measurePart('box_rigid_body', flipped);
}

export function buildBoxTpuInsert(config: LegoTableConfig): BuiltPart {
  const m = getBoxLatchMetrics(config);
  const slideGap = config.clipMountMode === 'slide-in' ? 0.22 : 0.0;
  const layout = getBoxDetentZoneLayout(m.W, m.latchW, config.boxDividers);
  const flippedTpu = buildTpuBowArchSolid(
    m.zShift,
    layout.zoneWidth,
    layout.zoneCenters,
    config.tpuSnapPreloadMm,
    slideGap,
    m.H
  );
  return measurePart('box_tpu_insert', flippedTpu);
}

function buildShelfDovetailRailGeometry(config: LegoTableConfig, lengthMm: number): ValidSolid {
  const dp = getDovetailProfile(config);
  const railH = 35.8; // sits just below top of 38.1 mm 1x2 crossbar so box flush rim clears bar by 0.7 mm
  const spineT = 6.0;
  const yNeck = spineT + dp.neckDepthMm; // 10.0 mm
  const yGrooveTop = yNeck + dp.upperGrooveDraftMm; // 11.1 mm (76.3 deg drop-in groove wall)
  const yNose = yNeck + dp.flareDepthMm; // 14.5 mm
  const yPocket = yNose - dp.detentPocketDepthMm; // 11.5 mm

  const zNoseTop = SHELF_DOVETAIL_NOSE_TOP_Z; // 35.0 mm
  const dz = zNoseTop - dp.noseTopZ; // 33.8 mm
  const zNeckTop = dp.neckTopZ + dz; // 30.5 mm
  const zNoseBot = dp.noseBottomZ + dz; // 26.8 mm
  const zPocketTop = dp.detentPocketTopZ + dz; // 24.0 mm
  const zPocketBot = dp.detentPocketBottomZ + dz; // 19.8 mm
  const zLowerHeelTop = dp.lowerHeelTopZ + dz; // 17.4 mm
  const zNeckBot = dp.neckBottomZ + dz; // 15.3 mm (identical across ply thicknesses)
  const zScrew = (zNoseBot + zNoseTop) * 0.5; // 30.9 mm -> Ø8 mm driver bore fits cleanly inside 26.8..35.0

  const usableLen = lengthMm - 0.4;
  const raw = new Sketcher('YZ')
    .movePointerTo([0, 0])
    .lineTo([spineT, 0])
    .lineTo([spineT, zNeckBot])
    .lineTo([yNose, zNeckBot])
    .lineTo([yNose, zLowerHeelTop])
    .lineTo([yPocket, zPocketBot])
    .lineTo([yPocket, zPocketTop])
    .lineTo([yNose, zNoseBot])
    .lineTo([yNose, zNoseTop])
    .lineTo([yGrooveTop, zNoseTop])
    .lineTo([yNeck, zNeckTop])
    .lineTo([spineT, zNeckTop])
    .lineTo([spineT, railH])
    .lineTo([0, railH])
    .close()
    .extrude(usableLen);

  const rail = translate(asValidSolid(raw), [0.2, 0, 0]);
  const screwXs = [36, lengthMm * 0.5, lengthMm - 36];
  // Deep-counterbored #6 x 1/2" pockets centered on the vertical nose face: bites 8.9 mm into 1x2 face
  const cutters = screwXs.map((sx) => {
    const driverBore = cylinder(4.0, yNose - 3.8 + 0.8, {
      at: [sx, yNose + 0.8, zScrew],
      axis: [0, -1, 0],
    });
    const csk = cone(3.6, 1.9, 2.0, {
      at: [sx, 3.8, zScrew],
      axis: [0, -1, 0],
    });
    const shank = cylinder(1.9, 2.6, {
      at: [sx, 2.0, zScrew],
      axis: [0, -1, 0],
    });
    return fuseBatch([driverBore, csk, shank]);
  });

  const assembled = cutBatch(rail, cutters);
  // Emit LONGITUDINALLY vertical along +Z_print so horizontal XY strands run perpendicular to the shelf bar!
  return translate(rotate(assembled, -90, { axis: [0, 1, 0] }), [0, 0, -0.2]);
}

export function buildShelfDovetailRail(config: LegoTableConfig, lengthMm: number): BuiltPart {
  return measurePart('shelf_dovetail_rail', buildShelfDovetailRailGeometry(config, lengthMm));
}

export function buildShelfDovetailRailQuad(config: LegoTableConfig, lengthMm: number): BuiltPart {
  const usableLen = lengthMm - 0.4;
  const single = buildShelfDovetailRailGeometry(config, lengthMm);
  const rail0 = translate(single, [-4.0, 4.0, 0]);

  const zLevels = [0.0, usableLen * 0.32, usableLen * 0.68, usableLen - 10.0];
  const bridges: ValidSolid[] = [];
  for (const z of zLevels) {
    const dz = z === 0 ? 1.2 : 1.4;
    bridges.push(boxFromMin(-5.2, 5.0, z, 10.4, 3.0, dz));
    bridges.push(boxFromMin(-5.2, -8.0, z, 10.4, 3.0, dz));
    bridges.push(boxFromMin(-19.5, -5.2, z, 3.0, 10.4, dz));
    bridges.push(boxFromMin(16.5, -5.2, z, 3.0, 10.4, dz));
  }

  return measurePart('shelf_dovetail_rail_quad', assembleLongitudinalRailQuad(rail0, usableLen, bridges));
}

export function buildShelfBracket(config: LegoTableConfig): BuiltPart {
  // Wrap bracket that joins horizontal 1x2 rail (38.1 tall x 19.05 deep) to vertical 1x2 stile
  const wallT = 4.2;
  const stileW = WOOD_1X2_WIDE_MM + 0.4; // 38.5 mm slot
  const woodD = WOOD_1X2_THICK_MM + 0.4; // 19.45 mm slot
  const pocketH = 54;
  const armLen = 64;

  const stileOuter = boxFromMin(0, 0, 0, stileW + wallT * 2, woodD + wallT * 2, pocketH);
  const railSleeve = boxFromMin(
    stileW + wallT,
    0,
    (pocketH - (WOOD_1X2_WIDE_MM + wallT * 2)) * 0.5,
    armLen,
    woodD + wallT * 2,
    WOOD_1X2_WIDE_MM + wallT * 2
  );
  const ear =
    config.shelfStyle === 'wall-mount'
      ? boxFromMin(0, 0, pocketH - 2, stileW + wallT * 2, wallT + 0.5, 22)
      : boxFromMin(0, 0, 0, 12, 12, 8);

  const partsToFuse =
    config.shelfStyle === 'wall-mount' ? [stileOuter, railSleeve, ear] : [stileOuter, railSleeve];
  const body = fuseBatch(partsToFuse);

  const stileCut = boxFromMin(wallT, wallT, -1, stileW, woodD, pocketH + 2);
  const railCut = boxFromMin(
    stileW + wallT - 0.5,
    wallT,
    (pocketH - WOOD_1X2_WIDE_MM) * 0.5,
    armLen + 2,
    woodD,
    WOOD_1X2_WIDE_MM
  );

  // 4 front-wall #6 x 1/2" countersunk screw holes (bites 8.5 mm into 19 mm 1x2 wood, zero back poke-through)
  const frontWallY = woodD + wallT * 2;
  const s1 = buildHorizontalCountersinkCutter(wallT + stileW * 0.5, frontWallY, 14, wallT + 0.8, 1.9, 3.6, 2.0);
  const s2 = buildHorizontalCountersinkCutter(wallT + stileW * 0.5, frontWallY, pocketH - 14, wallT + 0.8, 1.9, 3.6, 2.0);
  const s3 = buildHorizontalCountersinkCutter(stileW + wallT + 20, frontWallY, pocketH * 0.5, wallT + 0.8, 1.9, 3.6, 2.0);
  const s4 = buildHorizontalCountersinkCutter(stileW + wallT + 46, frontWallY, pocketH * 0.5, wallT + 0.8, 1.9, 3.6, 2.0);

  const cutters: ValidSolid[] = [stileCut, railCut, s1, s2, s3, s4];
  if (config.shelfStyle === 'wall-mount') {
    cutters.push(
      cylinder(2.8, wallT + 4, {
        at: [wallT + stileW * 0.5, -1, pocketH + 10],
        axis: [0, 1, 0],
      })
    );
  }

  const finalSolid = cutBatch(body, cutters);
  return measurePart('shelf_bracket', finalSolid);
}

export function buildTileAlignmentJig(config: LegoTableConfig): BuiltPart {
  // Seam-bridging LEGO registration jig: dynamically locates exact studs straddling
  // a tile-to-tile seam at X=256 so every stud pattern locks to 8.00 mm pitch.
  const localIdx = getStudLocalIndicesFor16(config.studPattern);
  const leftIdx = localIdx[localIdx.length - 1]; // e.g. 13 (236 mm) -> -20 mm from seam
  const rightIdx = localIdx[0]; // e.g. 2 (20 mm) -> +20 mm from seam
  const y0Idx = localIdx[0];
  const y1Idx = localIdx[localIdx.length - 1];

  const leftDx = (leftIdx - 15.5) * LEGO_PITCH_MM; // negative mm from seam
  const rightDx = (rightIdx + 0.5) * LEGO_PITCH_MM; // positive mm from seam
  const ySpan = Math.max(24, (y1Idx - y0Idx) * LEGO_PITCH_MM);

  const margin = 12;
  const jigW = Math.ceil(rightDx - leftDx + margin * 2);
  const jigD = Math.ceil(ySpan + margin * 2);
  const seamX = margin - leftDx;

  const jigH = 6.8;
  const body = boxFromMin(0, 0, 0, jigW, jigD, jigH);
  const grip = boxFromMin(
    Math.max(8, jigW * 0.25),
    Math.max(6, jigD * 0.22),
    jigH - 0.4,
    Math.max(16, jigW * 0.5),
    Math.max(12, jigD * 0.56),
    8.0
  );
  const fused = fuseBatch([body, grip]);

  const rSocket = config.studDiameterMm * 0.5 + 0.14;
  const socketXs = [seamX + leftDx, seamX + rightDx];
  const socketYs = y1Idx === y0Idx ? [jigD * 0.5] : [margin, margin + ySpan];
  const cutters: ValidSolid[] = [];
  for (const sx of socketXs) {
    for (const sy of socketYs) {
      cutters.push(
        cylinder(rSocket, config.studHeightMm + 1.2, {
          at: [sx, sy, -0.4],
        })
      );
    }
  }

  const finalSolid = cutBatch(fused, cutters);
  return measurePart('tile_alignment_jig', finalSolid);
}

export function buildTestStudSwatch(config: LegoTableConfig): BuiltPart {
  // 5 snap-off calibration pads (-0.04 .. +0.04 mm around config.studDiameterMm) with 1..5 front tactile index notches
  // plus a rear #6 x 1/2" screw flush-seat check tab on the nominal (3-notch) pad.
  const deltas = [-0.04, -0.02, 0.0, 0.02, 0.04];
  const padW = 18.0;
  const padD = 20.0;
  const gap = 2.5;
  const stepX = padW + gap; // 20.5 mm
  const tileT = config.tileThicknessMm;

  const solidsToFuse: ValidSolid[] = [];
  const notchCutters: ValidSolid[] = [];

  for (let i = 0; i < deltas.length; i++) {
    const x0 = i * stepX;
    const cx = x0 + padW * 0.5;
    solidsToFuse.push(boxFromMin(x0, 0, 0, padW, padD, tileT));

    const studProto = buildSingleStudTemplate(
      (config.studDiameterMm + deltas[i]) * 0.5,
      config.studHeightMm,
      0.45
    );
    for (const sx of [cx - 4.0, cx + 4.0]) {
      for (const sy of [8.0, 16.0]) {
        solidsToFuse.push(translate(studProto, [sx, sy, tileT]));
      }
    }

    if (i === 2) {
      // Nominal pad includes rear screw-check tab for #6 x 1/2" countersink depth test
      solidsToFuse.push(boxFromMin(x0, padD - 0.5, 0, padW, 14.5, tileT));
    }

    if (i < deltas.length - 1) {
      // Thin breakaway bridge connects pads into one print while snapping cleanly for 16x16 clutch check
      solidsToFuse.push(boxFromMin(x0 + padW - 0.4, 10.5, 0, gap + 0.8, 3.0, 1.2));
    }

    const notchCount = i + 1;
    const notchPitch = 3.0;
    const nStart = cx - ((notchCount - 1) * notchPitch) * 0.5;
    for (let n = 0; n < notchCount; n++) {
      const nx = nStart + n * notchPitch;
      notchCutters.push(boxFromMin(nx - 0.8, -0.5, -0.5, 1.6, 2.5, tileT + 1.0));
    }
  }

  const nominalCenterX = 2 * stepX + padW * 0.5; // 50.0 mm
  const screwCut = buildVerticalCountersinkCutter(nominalCenterX, 27.0, tileT, tileT, 1.9, 3.6, 2.0);
  const fused = fuseBatch(solidsToFuse);
  const finalSolid = cutBatch(fused, [...notchCutters, screwCut]);
  return measurePart('test_stud_swatch', finalSolid);
}

export function buildTestRailCoupon(config: LegoTableConfig): BuiltPart {
  // Exact 48 mm slice of dovetail_edge_rail at -45 deg X-roll with 1 centered top-down #6 x 1/2" pocket
  const solid = buildDovetailEdgeRailGeometry(config, 48.0, [24.0]);
  return measurePart('test_rail_coupon', solid);
}

interface TestBoxClutchMetrics {
  W: number;
  D: number;
  H: number;
  wall: number;
  totalProjectionMm: number;
  sealWallWidthMm: number;
  zShift: number;
  zNoseTop: number;
  zNeckTop: number;
  zNeckBot: number;
  zNoseBot: number;
  ySpine: number;
  yNeck: number;
  yGrooveTop: number;
  zoneWidth: number;
  zoneCenters: readonly number[];
}

function getTestBoxClutchMetrics(config: LegoTableConfig): TestBoxClutchMetrics {
  const dp = getDovetailProfile(config);
  const W = 48.0; // 36 mm centered bow-arch detent pocket flanked by two 6 mm rigid bearing walls
  const D = 24.0;
  const H = Math.ceil(dp.boxTopRimZ - dp.railBottomZ + 7.5);
  const wall = config.boxWallMm;
  const zShift = H - dp.boxTopRimZ;

  return {
    W,
    D,
    H,
    wall,
    totalProjectionMm: dp.totalProjectionMm,
    sealWallWidthMm: dp.sealWallWidthMm,
    zShift,
    zNoseTop: dp.noseTopZ + zShift,
    zNeckTop: dp.neckTopZ + zShift,
    zNeckBot: dp.neckBottomZ + zShift,
    zNoseBot: dp.noseBottomZ + zShift,
    ySpine: -(dp.neckDepthMm + dp.flareDepthMm),
    yNeck: -dp.flareDepthMm,
    yGrooveTop: -(dp.flareDepthMm - dp.upperGrooveDraftMm),
    zoneWidth: 36.0,
    zoneCenters: [0],
  };
}

export function buildTestBoxClutchRigid(config: LegoTableConfig): BuiltPart {
  const m = getTestBoxClutchMetrics(config);
  const outer = asValidSolid(
    unwrap(
      loft(
        [
          makeRoundedProfileWire(-m.W * 0.5, m.W * 0.5, 0, m.D, 2.0, 4.0, 0),
          makeRoundedProfileWire(-m.W * 0.5, m.W * 0.5, 0, m.D, 2.0, 4.0, m.H),
        ],
        { ruled: true }
      )
    )
  );
  const inner = asValidSolid(
    unwrap(
      loft(
        [
          makeRoundedProfileWire(-m.W * 0.5 + m.wall, m.W * 0.5 - m.wall, m.wall, m.D - m.wall, 1.2, Math.max(1.5, 4.0 - m.wall), -1),
          makeRoundedProfileWire(-m.W * 0.5 + m.wall, m.W * 0.5 - m.wall, m.wall, m.D - m.wall, 1.2, Math.max(1.5, 4.0 - m.wall), m.H + 1),
        ],
        { ruled: true }
      )
    )
  );

  const [upperHook, flushTopFlange] = buildUpperHookAndFlange(
    m.H,
    m.zNoseTop,
    m.zNeckTop,
    m.ySpine,
    m.yNeck,
    m.yGrooveTop,
    m.totalProjectionMm,
    m.sealWallWidthMm,
    m.W,
    m.W,
    config.railClutchClearanceMm
  );
  const shellWithHook = fuseBatch([outer, upperHook, flushTopFlange]);
  let body = cutBatch(shellWithHook, [inner]);
  const { innerBosses, outerCuts, keywayCuts } = buildRecessedPocketSolids(
    m.zShift,
    m.zoneWidth,
    m.zoneCenters,
    m.wall
  );
  body = cutBatch(fuseBatch([body, ...innerBosses]), [...outerCuts, ...keywayCuts]);
  return measurePart('test_box_clutch_rigid', flipBoxUpsideDown(body, m.H));
}

export function buildTestBoxClutchTpu(config: LegoTableConfig): BuiltPart {
  const m = getTestBoxClutchMetrics(config);
  const slideGap = config.clipMountMode === 'slide-in' ? 0.22 : 0.0;
  const flippedTpu = buildTpuBowArchSolid(
    m.zShift,
    m.zoneWidth,
    m.zoneCenters,
    config.tpuSnapPreloadMm,
    slideGap,
    m.H
  );
  return measurePart('test_box_clutch_tpu', flippedTpu);
}

export function buildPartById(config: LegoTableConfig, id: PartId): BuiltPart {
  const specs = computeDerivedSpecs(config);
  const railLen = specs.railSegmentLengthMm;
  const shelfInnerSpan = config.shelfBoxesPerTier * (specs.boxWidthMm + 6) + 12;
  const shelfRailLen = shelfInnerSpan / Math.ceil(shelfInnerSpan / 256);

  switch (id) {
    case 'stud_tile_full':
      return buildStudGridTile(config, 'full');
    case 'stud_tile_edge':
      return buildStudGridTile(config, 'edge');
    case 'stud_tile_corner':
      return buildStudGridTile(config, 'corner');
    case 'stud_tile_halfX':
      return buildStudGridTile(config, 'halfX');
    case 'stud_tile_halfY':
      return buildStudGridTile(config, 'halfY');
    case 'stud_tile_quarter':
      return buildStudGridTile(config, 'quarter');
    case 'dovetail_edge_rail':
      return buildDovetailEdgeRail(config, railLen);
    case 'dovetail_edge_rail_quad':
      return buildDovetailEdgeRailQuad(config, railLen);
    case 'dovetail_corner_cap':
      return buildDovetailCornerCap(config);
    case 'box_rigid_body':
      return buildBoxRigidBody(config);
    case 'box_tpu_insert':
      return buildBoxTpuInsert(config);
    case 'shelf_dovetail_rail':
      return buildShelfDovetailRail(config, shelfRailLen);
    case 'shelf_dovetail_rail_quad':
      return buildShelfDovetailRailQuad(config, shelfRailLen);
    case 'shelf_bracket':
      return buildShelfBracket(config);
    case 'tile_alignment_jig':
      return buildTileAlignmentJig(config);
    case 'test_stud_swatch':
      return buildTestStudSwatch(config);
    case 'test_rail_coupon':
      return buildTestRailCoupon(config);
    case 'test_box_clutch_rigid':
      return buildTestBoxClutchRigid(config);
    case 'test_box_clutch_tpu':
      return buildTestBoxClutchTpu(config);
  }
}

export function getActivePartIds(config: LegoTableConfig): PartId[] {
  const specs = computeDerivedSpecs(config);
  const idMap: Record<TileVariantCount['variant'], PartId> = {
    full: 'stud_tile_full',
    edge: 'stud_tile_edge',
    corner: 'stud_tile_corner',
    halfX: 'stud_tile_halfX',
    halfY: 'stud_tile_halfY',
    quarter: 'stud_tile_quarter',
  };

  const ids: PartId[] = specs.tileVariants.map((tv) => idMap[tv.variant]);

  ids.push(
    'dovetail_edge_rail',
    'dovetail_edge_rail_quad',
    'dovetail_corner_cap',
    'box_rigid_body',
    'box_tpu_insert',
    'shelf_dovetail_rail',
    'shelf_dovetail_rail_quad',
    'shelf_bracket',
    'tile_alignment_jig',
    'test_stud_swatch',
    'test_rail_coupon',
    'test_box_clutch_rigid',
    'test_box_clutch_tpu'
  );
  return ids;
}

export function getSnapmakerU1PrintPlan(config: LegoTableConfig) {
  const specs = computeDerivedSpecs(config);
  const printer = specs.printer;
  const isP3C = printer.id === 'bambu-p3c';
  const boxW = specs.boxWidthMm;
  const rigidLabel =
    config.boxRigidMaterial === 'ASA'
      ? 'Bambu ASA (105°C bed + HEPA)'
      : config.boxRigidMaterial === 'PETG_HF'
        ? isP3C
          ? 'Bambu PETG HF'
          : 'PETG HF'
        : isP3C
          ? 'Bambu PLA Basic'
          : 'SnapSpeed PLA';
  const tpuLabel = config.boxTpuMaterial === 'TPU_85A' ? 'TPU 85A (Soft FlexFeed)' : 'TPU 95A HF';
  const boxesOnPlate = specs.boxesPerU1Plate;
  const wallLines = Math.max(2, Math.round(config.boxWallMm / 0.56));
  const meshPattern: BoxMeshPattern = !config.boxBottomMesh ? 'none' : config.boxMeshPattern;

  const toolheadSetup: Record<string, string> = {
    T1: `${rigidLabel} (0.4 mm nozzle, 0.28 mm × 0.56 mm high-speed) — Upside-down thin conformal shell (${config.boxWallMm.toFixed(2)} mm), dividers & hook`,
    T2: `${tpuLabel} (0.4 mm ${isP3C ? 'FlexFeed ' : ''}nozzle) — Bottom 31% only (Z = 12–27 mm), parks cold for top 69%`,
    T3: `${isP3C ? 'Bambu PLA Basic' : 'SnapSpeed PLA'} (0.4 mm nozzle) — Stud tiles, edge rails, shelf dovetails`,
    T4: isP3C
      ? `Open Swaptek Slot #4 (Optional 2nd bin color / lip labels at ~0.038 g/swap — 0.0 g supports!)`
      : `Unused / Optional 2nd Box Color — ZERO breakaway support spool needed!`,
  };
  if (isP3C) {
    toolheadSetup.T5 = `Open Swaptek Slot #5 (Optional 3rd bin color for color-coded LEGO sorting — ~0.038 g/swap)`;
  }

  return {
    printer: `${printer.name} (${printer.subtitle}, ${printer.bedLabel} mm PEI)`,
    boxesPerPlate: specs.boxesPerU1Plate,
    boxPlateFootprintMm: `${boxW.toFixed(1)} × ${(boxesOnPlate >= 2 ? boxesOnPlate * specs.boxTotalDepthMm + (boxesOnPlate - 1) * 5 : specs.boxTotalDepthMm).toFixed(1)} × ${config.boxHeightMm}`,
    toolheadSetup,
    supportStrategy: {
      placement: 'NONE (0.0 g) — Boxes print UPSIDE DOWN with flat top rim & dovetail flange directly on PEI plate',
      interiorSupports: config.boxCornerFins
        ? 'NONE — Conformal ≤ 45° curved bottom + 4× symmetric tapered corner anti-tip fins (1.68 mm, 0°–11° inward taper, ~1.8 g/box) flush with center bridge floor'
        : 'NONE — Thin conformal outer & inner curved bottom align at ≤ 45° max overhang into a compact ~43 mm bridged flat center floor',
      interfaceMaterial: 'None required (zero breakaway support spool needed — saves ~$23/build)',
      topZDistanceMm: 0.0,
      interfacePattern: 'Support-Free 45° Self-Supporting Geometry + 100% Fan Short Bridge',
      supportGramsPerBox: 0.0,
    },
    pathOptimization: [
      `Arachne high-speed box profile: 0.28 mm layers × ${wallLines} walls × 0.56 mm (= ${config.boxWallMm.toFixed(2)} mm conformal shell, -60% bin time on 0.4 mm nozzle)`,
      'Upside-down PEI bed seating: flat box rim + flush dovetail flange print directly on bed with maximum adhesion and zero hook supports',
      config.boxCornerFins
        ? '4× tapered corner stabilizer fins (1.68 mm) rise at 0°–11° inward taper on upside-down corners to coplanar Z_print = H plane (~1.8 g/box, 0 supports)'
        : 'Smooth full-arc underside with zero feet',
      'Longitudinal vertical 4-pack rail towers: dovetail_edge_rail_quad (245.2 mm Z) & shelf_dovetail_rail_quad (212.8 mm Z) fit cleanly inside Z ≤ 260 mm with XY layers perpendicular to the board (0.0 g supports)',
      'Tucked below-plate rails + flush +6.8 mm rims: 16 mm rail flange & #6 × 1/2" screws hide cleanly under removable outer LEGO plates (+3.6 mm) while box rims rise flush to +6.8 mm plate tops',
      'Pre-print fit calibration kit (~37 g total, 0 supports): Plate 00a prints the 5-step stud swatch (-0.04..+0.04 mm + #6 screw hole) & 48 mm vertical rail coupon on T3; Plate 00b prints the 48 mm upside-down T1+T2 push-down / pull-up clutch coupon',
      meshPattern === 'brick-slots'
        ? 'Fast Staggered Horizontal Brick Slots (2.40 × 18 mm, 45° chamfered ends < Ø 3.18 mm LEGO bar) across full curve + side walls to 1/4" below latch + 2.35 mm bottom floor slots (0.0 g supports)'
        : meshPattern === 'long-slits'
          ? 'Fastest Long Horizontal Vent Slits (2.40 mm tall, 45° chamfered ends < Ø 3.18 mm LEGO bar) across full curve + side walls to 1/4" below latch + 2.35 mm bottom floor slots (0.0 g supports)'
          : meshPattern === 'diamonds'
            ? 'Elongated diamond dust-sifting mesh (long points toward box bottom): ±26° 2-tier flat lattice (Ø ≤ 2.15 mm) + full curved & vertical side wall projection up to 1/4" below rail latch (Ø ≤ 2.68 mm < Ø 3.18 mm LEGO bar, 0.0 g supports)'
            : 'Conformal ≤ 45° curved bottom: outer wall and inner scoop floor taper together at ≤ 45° into a short ~43 mm center bridge (100% part cooling fan)',
      'Wall order: Inner → Outer so 45° curved ceiling layers anchor cleanly onto inner perimeters',
      'Scarf Joint Seam pinned to inner rear corner (hidden from exterior view)',
      config.clipMountMode === 'printed-in'
        ? `Twin-zone ${tpuLabel} bow-arch positive detent lock w/ 45°-roofed X-dovetail keyway anchors + rigid lower lean-stop heel (put on & push down to lock, pull straight up to lift)`
        : `Twin-zone snap-in ${tpuLabel} bow-arch cartridges printed separately on T2 w/ 0.22 mm pocket clearance (zero toolchanges)`,
      isP3C
        ? 'Swaptek ~0.038 g/swap + FlexFeed direct TPU: eliminates U1 27 mm prime tower (~220 g purge saved across 32 bins); T2 FlexFeed feeds 85A–95A TPU cleanly with zero AMS jams'
        : 'Early T2 park: TPU finishes at Z = 27 mm (31% print height), prime tower ends at 27 mm (~1.8 g/box), T2 stays off for remaining 69%',
      isP3C
        ? `${boxesOnPlate}-box Swaptek plate nesting (zero prime tower needed — fits 256×256 mm bed cleanly with ~0.9 g rigid / ~0.9 g TPU total purge/plate)`
        : boxesOnPlate >= 2
          ? `${boxesOnPlate}-box plate nesting amortizes the short 27 mm prime tower across ${boxesOnPlate} boxes (~${(4.9 * 2 / boxesOnPlate).toFixed(1)} g rigid / ~${(2.13 * 2 / boxesOnPlate).toFixed(1)} g TPU purge per box)`
          : 'Single-box bed layout (reduce box depth ≤ 112 mm to nest 2–4 boxes per plate)',
    ],
    tpuExtruderSettings: {
      nozzleTempC: config.boxTpuMaterial === 'TPU_85A' ? 225 : 228,
      bedTempC:
        config.boxRigidMaterial === 'ASA'
          ? 105
          : config.boxRigidMaterial === 'PETG_HF'
            ? 68
            : 62,
      maxPrintSpeedMmS: config.boxTpuMaterial === 'TPU_85A' ? 28 : 35,
      volumetricCapMm3S: config.boxTpuMaterial === 'TPU_85A' ? 2.4 : 3.2,
      retractionMm: 0.5,
      retractionSpeedMmS: 25,
    },
  };
}

export const getPrinterPrintPlan = getSnapmakerU1PrintPlan;
