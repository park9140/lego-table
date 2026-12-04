import { COLOR_PRESETS, type FilamentFamily, findSwatchById } from './materials';

export type PrinterProfileId = 'bambu-p3c' | 'snapmaker-u1';
export type BoxRigidMaterial = 'PETG_HF' | 'PLA_SNAPSPEED' | 'ASA';
export type BoxTpuMaterial = 'TPU_95A_HF' | 'TPU_85A';

export interface PrinterProfileSpec {
  id: PrinterProfileId;
  name: string;
  shortName: string;
  subtitle: string;
  bedXMm: number;
  bedYMm: number;
  bedZMm: number;
  bedLabel: string;
  slicerName: string;
  toolheadCount: number;
  hasPrimeTower: boolean;
  primeRigidPerPlateG: number;
  primeTpuPerPlateG: number;
  clutchPrimeRigidG: number;
  clutchPrimeTpuG: number;
  boxExtraMinEach: number;
  tpuExtraMinEach: number;
  clutchExtraMinRigid: number;
  clutchExtraMinTpu: number;
  bedMarginFor2UpY: number;
}

export const PRINTER_PROFILES: Record<PrinterProfileId, PrinterProfileSpec> = {
  'bambu-p3c': {
    id: 'bambu-p3c',
    name: 'Bambu Lab P3C',
    shortName: 'P3C',
    subtitle: '7-Slot Swaptek Tool Changer (5× 0.4 mm + AMS 3P)',
    bedXMm: 256,
    bedYMm: 256,
    bedZMm: 260,
    bedLabel: '256×256×260',
    slicerName: 'Bambu Studio',
    toolheadCount: 5,
    hasPrimeTower: false,
    primeRigidPerPlateG: 0.9,
    primeTpuPerPlateG: 0.9,
    clutchPrimeRigidG: 0.9,
    clutchPrimeTpuG: 0.9,
    boxExtraMinEach: 3,
    tpuExtraMinEach: 2,
    clutchExtraMinRigid: 4,
    clutchExtraMinTpu: 2,
    bedMarginFor2UpY: 14,
  },
  'snapmaker-u1': {
    id: 'snapmaker-u1',
    name: 'Snapmaker U1',
    shortName: 'U1',
    subtitle: '4-Toolhead CoreXY (270³ mm PEI)',
    bedXMm: 270,
    bedYMm: 270,
    bedZMm: 270,
    bedLabel: '270³',
    slicerName: 'Snapmaker Orca 2.4.2',
    toolheadCount: 4,
    hasPrimeTower: true,
    primeRigidPerPlateG: 9.8,
    primeTpuPerPlateG: 4.26,
    clutchPrimeRigidG: 6.38,
    clutchPrimeTpuG: 4.29,
    boxExtraMinEach: 12,
    tpuExtraMinEach: 4,
    clutchExtraMinRigid: 20,
    clutchExtraMinTpu: 7,
    bedMarginFor2UpY: 32,
  },
};

export type PlateType = '16x16' | '32x32';
export type StudPattern = 'min3x3' | 'every4' | 'every8';
export type BoxDensity = 'standard' | 'compact';
export type BoxMeshPattern = 'brick-slots' | 'long-slits' | 'diamonds' | 'none';
export type BoxOuterRadiusMm = 16 | 24 | 32;
export type ClipMountMode = 'printed-in' | 'slide-in';
export type ShelfStyle = 'wall-mount' | 'freestanding';

export interface LegoTableConfig {
  printerProfile: PrinterProfileId;
  plateType: PlateType;
  gridPlatesX: number;
  gridPlatesY: number;
  plywoodThicknessMm: number;
  studPattern: StudPattern;
  studDiameterMm: number;
  studHeightMm: number;
  tileThicknessMm: number;
  boxDensity: BoxDensity;
  boxDepthMm: number;
  boxOuterRadiusMm: BoxOuterRadiusMm;
  boxHeightMm: number;
  boxBottomScoopRadiusMm: number;
  boxCornerFins: boolean;
  boxBottomMesh: boolean;
  boxMeshPattern: BoxMeshPattern;
  boxWallMm: number;
  boxDividers: number;
  boxRigidMaterial: BoxRigidMaterial;
  boxTpuMaterial: BoxTpuMaterial;
  clipMountMode: ClipMountMode;
  railClutchClearanceMm: number;
  tpuSnapPreloadMm: number;
  shelfTiers: number;
  shelfBoxesPerTier: number;
  shelfStyle: ShelfStyle;
  includeTableLegs: boolean;
  tableLegHeightMm: number;
  studTileColorId: string;
  railColorId: string;
  boxRigidColorId: string;
  boxTpuColorId: string;
  shelfPartColorId: string;
  platePaletteHex: readonly string[];
}

export const DEFAULT_CONFIG: LegoTableConfig = {
  printerProfile: 'bambu-p3c',
  plateType: '16x16',
  gridPlatesX: 6,
  gridPlatesY: 6,
  plywoodThicknessMm: 19.05, // 3/4" nominal plywood
  studPattern: 'min3x3',
  studDiameterMm: 4.82,
  studHeightMm: 1.75,
  tileThicknessMm: 3.6,
  boxDensity: 'standard',
  boxDepthMm: 102, // 2x 51 mm deep hand-scoopable basket (25% corner overhang leaves slightly clipped corners)
  boxOuterRadiusMm: 16, // 2 LEGO studs = 0.630" >= 1/2", matches LEGO 4x4 Round Brick / 2x2 Quarter Tile
  boxHeightMm: 85,
  boxBottomScoopRadiusMm: 20, // 2.5 LEGO studs self-supporting <=45 deg conformal bottom curve
  boxCornerFins: true, // 4x diagonal corner stabilizer fins (~3 g/box, 0 deg support-free)
  boxBottomMesh: true, // dust-sifting mesh (< 3.18 mm LEGO bar, 0 supports upside-down)
  boxMeshPattern: 'brick-slots', // chamfered horizontal brick slots (-60% print time vs dense diamonds)
  boxWallMm: 1.68, // 3 x 0.56 mm high-speed Arachne solid perimeters
  boxDividers: 1,
  boxRigidMaterial: 'PETG_HF',
  boxTpuMaterial: 'TPU_95A_HF',
  clipMountMode: 'printed-in',
  railClutchClearanceMm: 0.25, // upper rigid dovetail hook clearance onto rail neck/nose
  tpuSnapPreloadMm: 0.35, // elastic snap preload of TPU 95A HF flex-jaw onto 45 deg bevel
  shelfTiers: 4,
  shelfBoxesPerTier: 4,
  shelfStyle: 'wall-mount',
  includeTableLegs: false,
  tableLegHeightMm: 508, // 20" kids LEGO table height
  studTileColorId: COLOR_PRESETS[0].studTileColorId,
  railColorId: COLOR_PRESETS[0].railColorId,
  boxRigidColorId: COLOR_PRESETS[0].boxRigidColorId,
  boxTpuColorId: COLOR_PRESETS[0].boxTpuColorId,
  shelfPartColorId: COLOR_PRESETS[0].shelfPartColorId,
  platePaletteHex: COLOR_PRESETS[0].platePaletteHex,
};

export const SNAPMAKER_U1_BED_MM = 270;
export const LEGO_PITCH_MM = 8.0;
export const PLATE_BASE_THICKNESS_MM = 3.2;
export const PLATE_STUD_HEIGHT_MM = 1.7;
export const WOOD_1X2_THICK_MM = 19.05; // 3/4"
export const WOOD_1X2_WIDE_MM = 38.1; // 1-1/2"
export const PINWHEEL_BOX_GAP_MM = 1.0;
export const TOP_FLANGE_WIDTH_MM = 16.0; // 2-stud perimeter flange tucked under outer 16 mm of LEGO plates (+6.8 mm plate top)
export const SHELF_DOVETAIL_NOSE_TOP_Z = 35.0; // positions shelf box overhanging flush rim (+3.8 mm) above 38.1 mm 1x2 crossbar

export const LEGO_RADIUS_DESCRIPTIONS: Record<BoxOuterRadiusMm, string> = {
  16: '2-Stud Radius (0.63") • Matches LEGO 4×4 Round Brick / 2×2 Quarter-Tile (60474/27925)',
  24: '3-Stud Radius (0.94") • Matches LEGO 6×6 Round Plate (11213)',
  32: '4-Stud Radius (1.26") • Matches LEGO 8×8 Round Plate / Dish (74611)',
};

export interface DovetailProfile {
  spineDepthMm: number;
  sealWallWidthMm: number;
  neckDepthMm: number;
  flareDepthMm: number;
  upperGrooveDraftMm: number;
  totalProjectionMm: number;
  topFlangeWidthMm: number;
  bottomWrapWidthMm: number;
  bottomWrapThickMm: number;
  bottomWrapBottomZ: number;
  railBottomZ: number;
  railLowestZ: number;
  railTopZ: number;
  spineTopZ: number;
  boxTopRimZ: number;
  noseBottomZ: number;
  detentPocketDepthMm: number;
  detentPocketTopZ: number;
  detentPocketBottomZ: number;
  lowerHeelTopZ: number;
  neckBottomZ: number;
  neckTopZ: number;
  noseTopZ: number;
}

export function getDovetailProfile(config: LegoTableConfig): DovetailProfile {
  const railTopZ = config.tileThicknessMm; // default +3.6 mm: flush with stud tiles, tucked beneath LEGO plates
  const boxTopRimZ = config.tileThicknessMm + PLATE_BASE_THICKNESS_MM; // default +6.8 mm: flush with LEGO plate tops
  const spineDepthMm = 3.5; // slim structural spine (down from 8.0 mm) backed by bottom C-wrap flange
  const sealWallWidthMm = 1.8; // flush +6.8 mm dust-seal rib against LEGO plate edge (Y = 0..1.8)
  const neckDepthMm = 4.0;
  const flareDepthMm = 4.5;
  const upperGrooveDraftMm = 1.1; // 76.3 deg drop-in groove resists outside leaning ~4x better than 45 deg while lifting straight up
  const totalProjectionMm = spineDepthMm + neckDepthMm + flareDepthMm; // 12.0 mm
  const topFlangeWidthMm = TOP_FLANGE_WIDTH_MM;
  const bottomWrapWidthMm = 14.0; // wraps underneath plywood bottom to form full structural C-channel clamp
  const bottomWrapThickMm = 3.6;
  const bottomWrapBottomZ = -config.plywoodThicknessMm - bottomWrapThickMm;
  const spineTopZ = boxTopRimZ - 2.0; // stepped +4.8 mm labyrinth shelf (0.20 mm below +5.0 mm box rim underside)

  const noseTopZ = 1.2;
  const neckTopZ = noseTopZ - flareDepthMm; // -3.3 mm
  const noseBottomZ = -7.0; // 8.2 mm upper rigid bearing wall (also fits shelf 8 mm screw head cleanly)
  const detentPocketDepthMm = 3.0; // recessed positive-lock pocket in rail underside
  const detentPocketTopZ = -9.8; // steep ~47 deg retention shoulder (anti-bump)
  const detentPocketBottomZ = -14.0;
  const lowerHeelTopZ = -16.4; // lower rigid lean-stop heel at full 12.0 mm projection
  const neckBottomZ = -18.5; // unified rail lock datum across 1/2", 5/8", 3/4" ply & 1x2 shelf
  const railBottomZ = Math.min(-config.plywoodThicknessMm, neckBottomZ);
  const railLowestZ = Math.min(railBottomZ, bottomWrapBottomZ);

  return {
    spineDepthMm,
    sealWallWidthMm,
    neckDepthMm,
    flareDepthMm,
    upperGrooveDraftMm,
    totalProjectionMm,
    topFlangeWidthMm,
    bottomWrapWidthMm,
    bottomWrapThickMm,
    bottomWrapBottomZ,
    railBottomZ,
    railLowestZ,
    railTopZ,
    spineTopZ,
    boxTopRimZ,
    noseBottomZ,
    detentPocketDepthMm,
    detentPocketTopZ,
    detentPocketBottomZ,
    lowerHeelTopZ,
    neckBottomZ,
    neckTopZ,
    noseTopZ,
  };
}

export interface PinwheelBorderSolution {
  boxesPerSideX: number;
  boxesPerSideY: number;
  boxPitchMm: number;
  boxWidthMm: number;
  boxGapMm: number;
  boxTotalDepthMm: number;
  boxBodyDepthMm: number;
  effectiveOuterRadiusMm: number;
  cornerRailSupportMm: number;
  cornerSupportPct: number;
  cornerOverhangMm: number;
  cornerClipMm: number;
  outerTableBorderWidthMm: number;
  outerTableBorderDepthMm: number;
}

export function solvePinwheelBorder(
  config: LegoTableConfig,
  tableWidthMm: number,
  tableDepthMm: number
): PinwheelBorderSolution {
  const spineHalfAdd = 0; // 16 mm rail flange tucks beneath plate border -> rail nose sits cleanly at table edge
  const lX = tableWidthMm + spineHalfAdd * 2;
  const lY = tableDepthMm + spineHalfAdd * 2;
  const gap = PINWHEEL_BOX_GAP_MM;
  const targetDepth = config.boxDepthMm;
  const targetPitch = config.boxDensity === 'compact' ? 148 : 228;

  let nX = 4;
  let nY = 4;
  let pitch = 204.8;
  const resolvedDepth = targetDepth;

  if (Math.abs(lX - lY) < 0.01) {
    // Size uniform boxes so each corner basket overhangs by 1/4 (25%) of its pitch regardless of box depth
    if (config.boxDensity === 'standard') {
      nX = Math.max(3, Math.ceil(lX / 258 + 0.25));
    } else {
      nX = Math.max(4, Math.round(lX / 150 + 0.25));
    }
    nY = nX;
    pitch = lX / (nX - 0.25);
  } else {
    const diff = Math.abs(lX - lY);
    let bestScore = Infinity;

    for (let d = 1; d <= 32; d++) {
      const candPitch = diff / d;
      if (candPitch < 108 || candPitch > 260) continue;
      const baseNx = Math.round(lX / candPitch + 0.25);
      for (const nxTry of [baseNx - 1, baseNx, baseNx + 1]) {
        if (nxTry < 2) continue;
        const overhangTry = nxTry * candPitch - lX;
        const nyTry = Math.round((lY + overhangTry) / candPitch);
        if (nyTry < 2) continue;
        if (overhangTry < 0 || overhangTry > Math.min(targetDepth, candPitch * 0.45)) continue;
        const score =
          Math.abs(candPitch - targetPitch) * 0.8 +
          Math.abs(overhangTry - candPitch * 0.25) * 2.0;
        if (score < bestScore) {
          bestScore = score;
          nX = nxTry;
          nY = nyTry;
          pitch = candPitch;
        }
      }
    }
  }

  const dp = getDovetailProfile(config);
  const boxWidthMm = Number((pitch - gap).toFixed(3));
  const boxTotalDepthMm = Number(resolvedDepth.toFixed(3));
  const boxBodyDepthMm = Number((boxTotalDepthMm - dp.totalProjectionMm).toFixed(3));
  const maxSafeRadius = Math.max(12.7, Math.floor((Math.min(boxWidthMm * 0.42, boxBodyDepthMm * 0.55)) * 2) / 2);
  const effectiveOuterRadiusMm = Math.min(config.boxOuterRadiusMm, maxSafeRadius);
  const cornerOverhangMm = Math.max(0, Number((nX * pitch - lX).toFixed(3)));
  const cornerRailSupportMm = Math.max(0, Number((boxWidthMm - cornerOverhangMm).toFixed(3)));
  const cornerSupportPct = (cornerRailSupportMm / boxWidthMm) * 100;
  const cornerClipMm = Math.max(0, Number((boxTotalDepthMm - cornerOverhangMm).toFixed(3)));

  return {
    boxesPerSideX: nX,
    boxesPerSideY: nY,
    boxPitchMm: Number(pitch.toFixed(3)),
    boxWidthMm,
    boxGapMm: gap,
    boxTotalDepthMm,
    boxBodyDepthMm,
    effectiveOuterRadiusMm,
    cornerRailSupportMm,
    cornerSupportPct,
    cornerOverhangMm,
    cornerClipMm,
    outerTableBorderWidthMm: lX + 2 * boxTotalDepthMm,
    outerTableBorderDepthMm: lY + 2 * boxTotalDepthMm,
  };
}

export function getStudLocalIndicesFor16(pattern: StudPattern): readonly number[] {
  if (pattern === 'min3x3') return [2, 7, 13];
  if (pattern === 'every4') return [2, 6, 10, 14];
  return [2, 10];
}

export function getScrewCentersForSpan(studsSpan: number): readonly number[] {
  if (studsSpan >= 32) return [36, 128, 220];
  return [36, 92];
}

export interface TileVariantCount {
  variant: 'full' | 'edge' | 'corner' | 'halfX' | 'halfY' | 'quarter';
  widthMm: number;
  depthMm: number;
  studsX: number;
  studsY: number;
  count: number;
  screwsPerTile: number;
  studsPerTile: number;
}

export interface DerivedSpecs {
  printer: PrinterProfileSpec;
  plateStuds: number;
  plateSpanMm: number;
  plateActualMm: number;
  totalPlates: number;
  totalStudsX: number;
  totalStudsY: number;
  tableWidthMm: number;
  tableDepthMm: number;
  tableWidthIn: number;
  tableDepthIn: number;
  plywoodWidthMm: number;
  plywoodDepthMm: number;
  plywoodWidthIn: number;
  plywoodDepthIn: number;
  fitsSingle4x8Sheet: boolean;
  fits48x48Panel: boolean;
  studsPerPlateAxis: number;
  studsPerPlateTotal: number;
  meetsMin3PerAxis: boolean;
  zElevations: {
    plywoodBottom: number;
    plywoodTop: number;
    tileTop: number;
    studTop: number;
    plateBaseTop: number;
    plateStudTop: number;
    railTop: number;
    boxTopRim: number;
  };
  tileVariants: TileVariantCount[];
  totalTileCount: number;
  totalTileScrews: number;
  railSegmentLengthMm: number;
  railSegmentsPerSide: number;
  totalRailSegments: number;
  totalCornerCaps: number;
  railScrewsPerSegment: number;
  totalRailScrews: number;
  totalCornerCapScrews: number;
  totalShelfDovetailScrews: number;
  totalShelfBracketScrews: number;
  totalUnifiedWoodScrews: number;
  pinwheel: PinwheelBorderSolution;
  boxWidthMm: number;
  boxTotalDepthMm: number;
  boxBodyDepthMm: number;
  effectiveOuterRadiusMm: number;
  boxTotalFootprintY: number;
  tableBoxCount: number;
  shelfBoxCount: number;
  totalBoxCount: number;
  boxesPerU1Plate: number;
  shelfWidthMm: number;
  shelfHeightMm: number;
  shelfRailSegmentsPerTier: number;
  totalShelfDovetailSegments: number;
  totalShelfBrackets: number;
  total1x2LinearFt: number;
  allPartsFitU1Bed: boolean;
  dovetail: DovetailProfile;
  warnings: string[];
  colors: {
    studTileHex: string;
    railHex: string;
    boxRigidHex: string;
    boxTpuHex: string;
    shelfPartHex: string;
    studTileName: string;
    railName: string;
    boxRigidName: string;
    boxTpuName: string;
    shelfPartName: string;
  };
}

export function computeDerivedSpecs(config: LegoTableConfig): DerivedSpecs {
  const printer = PRINTER_PROFILES[config.printerProfile];
  const plateStuds = config.plateType === '16x16' ? 16 : 32;
  const plateSpanMm = plateStuds * LEGO_PITCH_MM;
  const plateActualMm = plateSpanMm - 0.2;
  const totalPlates = config.gridPlatesX * config.gridPlatesY;
  const totalStudsX = config.gridPlatesX * plateStuds;
  const totalStudsY = config.gridPlatesY * plateStuds;
  const tableWidthMm = totalStudsX * LEGO_PITCH_MM;
  const tableDepthMm = totalStudsY * LEGO_PITCH_MM;
  const tableWidthIn = tableWidthMm / 25.4;
  const tableDepthIn = tableDepthMm / 25.4;
  const plywoodWidthMm = tableWidthMm;
  const plywoodDepthMm = tableDepthMm;
  const plywoodWidthIn = plywoodWidthMm / 25.4;
  const plywoodDepthIn = plywoodDepthMm / 25.4;

  const fitsSingle4x8Sheet =
    (plywoodWidthMm <= 1219.2 && plywoodDepthMm <= 2438.4) ||
    (plywoodDepthMm <= 1219.2 && plywoodWidthMm <= 2438.4);
  const fits48x48Panel = plywoodWidthMm <= 1219.2 && plywoodDepthMm <= 1219.2;

  const baseIndices = getStudLocalIndicesFor16(config.studPattern);
  const studsPerPlateAxis = config.plateType === '16x16' ? baseIndices.length : baseIndices.length * 2;
  const studsPerPlateTotal = studsPerPlateAxis * studsPerPlateAxis;
  const meetsMin3PerAxis = studsPerPlateAxis >= 3;

  const dovetail = getDovetailProfile(config);
  const plateBaseTop = config.tileThicknessMm + PLATE_BASE_THICKNESS_MM;
  const zElevations = {
    plywoodBottom: -config.plywoodThicknessMm,
    plywoodTop: 0,
    tileTop: config.tileThicknessMm,
    studTop: config.tileThicknessMm + config.studHeightMm,
    plateBaseTop,
    plateStudTop: plateBaseTop + PLATE_STUD_HEIGHT_MM,
    railTop: dovetail.railTopZ,
    boxTopRim: dovetail.boxTopRimZ,
  };

  const fullX = Math.floor(totalStudsX / 32);
  const fullY = Math.floor(totalStudsY / 32);
  const remX = totalStudsX % 32;
  const remY = totalStudsY % 32;

  let fullCount = 0;
  let edgeCount = 0;
  let cornerCount = 0;
  if (fullX === 1 && fullY === 1 && remX === 0 && remY === 0) {
    fullCount = 1;
  } else {
    for (let cy = 0; cy < fullY; cy++) {
      for (let cx = 0; cx < fullX; cx++) {
        const trims =
          (cx === 0 ? 1 : 0) +
          (cx === fullX - 1 && remX === 0 ? 1 : 0) +
          (cy === 0 ? 1 : 0) +
          (cy === fullY - 1 && remY === 0 ? 1 : 0);
        if (trims === 0) fullCount++;
        else if (trims === 1) edgeCount++;
        else cornerCount++;
      }
    }
  }

  const tileVariants: TileVariantCount[] = [];
  if (fullCount > 0) {
    const trimmedAll = fullX === 1 && fullY === 1 && remX === 0 && remY === 0;
    tileVariants.push({
      variant: 'full',
      widthMm: trimmedAll ? 224 : 256,
      depthMm: trimmedAll ? 224 : 256,
      studsX: 32,
      studsY: 32,
      count: fullCount,
      screwsPerTile: 9,
      studsPerTile: baseIndices.length * 2 * (baseIndices.length * 2),
    });
  }
  if (edgeCount > 0) {
    tileVariants.push({
      variant: 'edge',
      widthMm: 256,
      depthMm: 240,
      studsX: 32,
      studsY: 32,
      count: edgeCount,
      screwsPerTile: 9,
      studsPerTile: baseIndices.length * 2 * (baseIndices.length * 2),
    });
  }
  if (cornerCount > 0) {
    tileVariants.push({
      variant: 'corner',
      widthMm: 240,
      depthMm: 240,
      studsX: 32,
      studsY: 32,
      count: cornerCount,
      screwsPerTile: 9,
      studsPerTile: baseIndices.length * 2 * (baseIndices.length * 2),
    });
  }
  if (remX > 0 && fullY > 0) {
    tileVariants.push({
      variant: 'halfX',
      widthMm: remX * LEGO_PITCH_MM - TOP_FLANGE_WIDTH_MM,
      depthMm: 256,
      studsX: remX,
      studsY: 32,
      count: fullY,
      screwsPerTile: 6,
      studsPerTile: baseIndices.length * (baseIndices.length * 2),
    });
  }
  if (remY > 0 && fullX > 0) {
    tileVariants.push({
      variant: 'halfY',
      widthMm: 256,
      depthMm: remY * LEGO_PITCH_MM - TOP_FLANGE_WIDTH_MM,
      studsX: 32,
      studsY: remY,
      count: fullX,
      screwsPerTile: 6,
      studsPerTile: baseIndices.length * 2 * baseIndices.length,
    });
  }
  if (remX > 0 && remY > 0) {
    tileVariants.push({
      variant: 'quarter',
      widthMm: remX * LEGO_PITCH_MM - TOP_FLANGE_WIDTH_MM,
      depthMm: remY * LEGO_PITCH_MM - TOP_FLANGE_WIDTH_MM,
      studsX: remX,
      studsY: remY,
      count: 1,
      screwsPerTile: 4,
      studsPerTile: baseIndices.length * baseIndices.length,
    });
  }

  const totalTileCount = tileVariants.reduce((sum, t) => sum + t.count, 0);
  const totalTileScrews = tileVariants.reduce((sum, t) => sum + t.count * t.screwsPerTile, 0);

  const railRunX = Math.max(64, tableWidthMm - 2 * TOP_FLANGE_WIDTH_MM);
  const railRunY = Math.max(64, tableDepthMm - 2 * TOP_FLANGE_WIDTH_MM);
  const railSegmentsPerSideX = Math.ceil(railRunX / 256);
  const railSegmentsPerSideY = Math.ceil(railRunY / 256);
  const railSegmentLengthMm = railRunX / railSegmentsPerSideX;
  const totalRailSegments = 2 * railSegmentsPerSideX + 2 * railSegmentsPerSideY;
  const totalCornerCaps = 4;
  const railScrewsPerSegment = railSegmentLengthMm >= 180 ? 4 : 2;
  const totalRailScrews = totalRailSegments * railScrewsPerSegment;
  const totalCornerCapScrews = totalCornerCaps * 1; // 1 centered top-down #6 x 1/2" screw in each corner ledge

  // Pinwheel Corner-Wrapping Box Solver
  const pinwheel = solvePinwheelBorder(config, tableWidthMm, tableDepthMm);
  const boxWidthMm = pinwheel.boxWidthMm;
  const boxTotalDepthMm = pinwheel.boxTotalDepthMm;
  const boxBodyDepthMm = pinwheel.boxBodyDepthMm;
  const effectiveOuterRadiusMm = pinwheel.effectiveOuterRadiusMm;
  const boxTotalFootprintY = boxTotalDepthMm; // boxBodyDepthMm + 8.25 mm flush hook
  const tableBoxCount = 2 * pinwheel.boxesPerSideX + 2 * pinwheel.boxesPerSideY;
  const shelfBoxCount = config.shelfTiers * config.shelfBoxesPerTier;
  const totalBoxCount = tableBoxCount + shelfBoxCount;

  const boxesPerU1Plate =
    boxWidthMm <= Math.floor((printer.bedXMm - 14) / 2) && 2 * boxTotalFootprintY + printer.bedMarginFor2UpY <= printer.bedYMm
      ? 4
      : 4 * boxTotalFootprintY + 56 <= printer.bedYMm && boxWidthMm <= printer.bedXMm
        ? 4
        : 3 * boxTotalFootprintY + 46 <= printer.bedYMm && boxWidthMm <= printer.bedXMm
          ? 3
          : 2 * boxTotalFootprintY + printer.bedMarginFor2UpY <= printer.bedYMm && boxWidthMm <= printer.bedXMm
            ? 2
            : 1;

  // 1x2 Wood Storage Shelf
  const shelfInnerSpanMm = config.shelfBoxesPerTier * (boxWidthMm + 6) + 12;
  const shelfWidthMm = shelfInnerSpanMm + 2 * WOOD_1X2_THICK_MM;
  const tierPitchMm = config.boxHeightMm + 48;
  const shelfHeightMm = (config.shelfTiers - 1) * tierPitchMm + 95 + 27;
  const shelfRailSegmentsPerTier = Math.ceil(shelfInnerSpanMm / 256);
  const totalShelfDovetailSegments = config.shelfTiers * shelfRailSegmentsPerTier;
  const totalShelfBrackets = config.shelfTiers * 2 + (config.shelfStyle === 'freestanding' ? 2 : 0);
  const totalShelfDovetailScrews = totalShelfDovetailSegments * 3;
  const totalShelfBracketScrews = totalShelfBrackets * 4;
  const totalUnifiedWoodScrews =
    totalTileScrews +
    totalCornerCapScrews +
    totalRailScrews +
    totalShelfDovetailScrews +
    totalShelfBracketScrews;

  const railLengthEachMm = shelfWidthMm;
  const stileCount = config.shelfStyle === 'freestanding' ? 4 : 2;
  const total1x2Mm =
    config.shelfTiers * railLengthEachMm +
    stileCount * shelfHeightMm +
    (config.shelfStyle === 'freestanding' ? 4 * 260 : 0);
  const total1x2LinearFt = total1x2Mm / 304.8;

  const allPartsFitU1Bed =
    railSegmentLengthMm <= printer.bedZMm &&
    boxWidthMm <= printer.bedXMm &&
    boxTotalFootprintY <= printer.bedYMm &&
    config.boxHeightMm <= printer.bedZMm;

  const warnings: string[] = [];
  if (!meetsMin3PerAxis) {
    warnings.push(
      `Stud pattern "${config.studPattern}" yields ${studsPerPlateAxis}×${studsPerPlateAxis} (${studsPerPlateTotal} studs) per ${config.plateType} plate — below 3×3 (9 studs). Switch to "Min 3×3" or "Every 4 Pips" for full 9+ stud holding power.`
    );
  }
  if (!fitsSingle4x8Sheet) {
    warnings.push(
      `Plywood panel (${plywoodWidthIn.toFixed(1)}" × ${plywoodDepthIn.toFixed(1)}") exceeds a single 4'×8' plywood sheet (48"×96"). Reduce grid size.`
    );
  }
  if (pinwheel.cornerSupportPct < 50) {
    warnings.push(
      `Rectangular grid pinwheel box width (${boxWidthMm.toFixed(1)} mm) leaves only ${pinwheel.cornerSupportPct.toFixed(0)}% rail grip on corner-overhanging boxes. Use a square grid or "Standard" density for ≥ 50% corner support.`
    );
  }
  if (config.boxRigidMaterial === 'PLA_SNAPSPEED' && config.clipMountMode === 'printed-in') {
    warnings.push(
      `PLA + TPU has weak chemical bonding; our CAD engine automatically enables deep T-anchor mechanical interlock cavities + ${printer.slicerName} Beam Interlocking.`
    );
  }
  if (config.boxRigidMaterial === 'ASA' && config.printerProfile === 'snapmaker-u1') {
    warnings.push(
      `ASA requires an enclosed 105–110°C bed + HEPA filtration (native on Bambu Lab P3C). Switch printer preset to P3C or pick PETG HF / PLA.`
    );
  }
  if (config.boxTpuMaterial === 'TPU_85A' && config.printerProfile === 'snapmaker-u1') {
    warnings.push(
      `Soft 85A TPU is tailored for the Bambu Lab P3C FlexFeed extruder; on Snapmaker U1 use 95A HF TPU.`
    );
  }
  if (boxesPerU1Plate === 1) {
    const max2UpDepthMm = Math.floor((printer.bedYMm - printer.bedMarginFor2UpY) / 2);
    warnings.push(
      `Box border depth (${boxTotalDepthMm.toFixed(0)} mm) allows 1 box per ${printer.bedXMm}×${printer.bedYMm} ${printer.shortName} plate. Lower depth to ≤ ${max2UpDepthMm} mm to nest 2 boxes/plate.`
    );
  }

  const studTileSw = findSwatchById(config.studTileColorId);
  const railSw = findSwatchById(config.railColorId);
  const boxRigidSw = findSwatchById(config.boxRigidColorId);
  const boxTpuSw = findSwatchById(config.boxTpuColorId);
  const shelfSw = findSwatchById(config.shelfPartColorId);

  return {
    printer,
    plateStuds,
    plateSpanMm,
    plateActualMm,
    totalPlates,
    totalStudsX,
    totalStudsY,
    tableWidthMm,
    tableDepthMm,
    tableWidthIn,
    tableDepthIn,
    plywoodWidthMm,
    plywoodDepthMm,
    plywoodWidthIn,
    plywoodDepthIn,
    fitsSingle4x8Sheet,
    fits48x48Panel,
    studsPerPlateAxis,
    studsPerPlateTotal,
    meetsMin3PerAxis,
    zElevations,
    tileVariants,
    totalTileCount,
    totalTileScrews,
    railSegmentLengthMm,
    railSegmentsPerSide: railSegmentsPerSideX,
    totalRailSegments,
    totalCornerCaps,
    railScrewsPerSegment,
    totalRailScrews,
    totalCornerCapScrews,
    totalShelfDovetailScrews,
    totalShelfBracketScrews,
    totalUnifiedWoodScrews,
    pinwheel,
    boxWidthMm,
    boxTotalDepthMm,
    boxBodyDepthMm,
    effectiveOuterRadiusMm,
    boxTotalFootprintY,
    tableBoxCount,
    shelfBoxCount,
    totalBoxCount,
    boxesPerU1Plate,
    shelfWidthMm,
    shelfHeightMm,
    shelfRailSegmentsPerTier,
    totalShelfDovetailSegments,
    totalShelfBrackets,
    total1x2LinearFt,
    allPartsFitU1Bed,
    dovetail,
    warnings,
    colors: {
      studTileHex: studTileSw?.hex ?? '#485259',
      railHex: railSw?.hex ?? '#485259',
      boxRigidHex: boxRigidSw?.hex ?? '#FB7E1B',
      boxTpuHex: boxTpuSw?.hex ?? '#F5CE00',
      shelfPartHex: shelfSw?.hex ?? '#485259',
      studTileName: studTileSw?.name ?? 'Charcoal Gray',
      railName: railSw?.name ?? 'Charcoal Gray',
      boxRigidName: boxRigidSw?.name ?? 'Orange',
      boxTpuName: boxTpuSw?.name ?? 'Yellow',
      shelfPartName: shelfSw?.name ?? 'Charcoal Gray',
    },
  };
}

export function getToolheadMapping(config: LegoTableConfig): {
  T1: { role: string; family: FilamentFamily; swatchId: string };
  T2: { role: string; family: FilamentFamily; swatchId: string };
  T3: { role: string; family: FilamentFamily; swatchId: string };
  T4: { role: string; family: FilamentFamily; swatchId: string };
  T5?: { role: string; family: FilamentFamily; swatchId: string };
} {
  const tpuLabel = config.boxTpuMaterial === 'TPU_85A' ? 'TPU 85A Soft FlexFeed' : 'TPU 95A HF';
  const isP3C = config.printerProfile === 'bambu-p3c';
  return {
    T1: {
      role: 'Rigid Thin Conformal Box Shell, Dividers & Upper Dovetail Hook (Upside-Down)',
      family: config.boxRigidMaterial,
      swatchId: config.boxRigidColorId,
    },
    T2: {
      role: `Compliant ${tpuLabel} 45° Dovetail Flex-Jaw (Parks Cold Above Z = 27 mm)`,
      family: config.boxTpuMaterial,
      swatchId: config.boxTpuColorId,
    },
    T3: {
      role: 'Stud-Grid Tiles, Vertical 4-Pack Edge Rails & Shelf Hardware',
      family: 'PLA_SNAPSPEED',
      swatchId: config.studTileColorId,
    },
    T4: {
      role: isP3C
        ? 'Swaptek Tool 4 — Optional 2nd Bin Color (~0.038 g/swap, 0.0 g Supports)'
        : 'Unused / Optional 2nd Box Color (0.0 g Supports — Upside-Down Support-Free)',
      family: config.boxRigidMaterial,
      swatchId: config.boxRigidColorId,
    },
    ...(isP3C
      ? {
          T5: {
            role: 'Swaptek Tool 5 — Optional 3rd Bin Color / Front-Lip Labels (~0.038 g/swap)',
            family: config.boxRigidMaterial,
            swatchId: config.boxRigidColorId,
          },
        }
      : {}),
  };
}
