import {
  FILAMENT_SPECS,
  type FilamentFamily,
  findSwatchById,
  getPrinterBulkSpoolPrice,
  getPrinterFilamentInfo,
} from './materials';
import {
  computeDerivedSpecs,
  type LegoTableConfig,
  type PrinterProfileSpec,
} from './params';
import type { PartId } from './parts';
import type { SerializedPartMesh } from './cadWorker';

export interface PartMaterialUsage {
  partId: PartId;
  label: string;
  quantity: number;
  family: FilamentFamily;
  swatchId: string;
  swatchName: string;
  swatchHex: string;
  rawVolumeCm3Each: number;
  fillFactor: number;
  gramsEach: number;
  totalGrams: number;
  printMinutesEach: number;
  totalPrintHours: number;
  bedFitOk: boolean;
}

export interface SpoolSummary {
  key: string;
  family: FilamentFamily;
  familyLabel: string;
  shortLabel: string;
  packLabel: string;
  storeLabel: string;
  swatchId: string;
  swatchName: string;
  swatchHex: string;
  gramsNeeded: number;
  spoolsNeeded: number;
  unitPriceUsd: number;
  discountPct: number;
  subtotalUsd: number;
  amazonSearchUrl: string;
  note?: string;
}

export interface BomLineItem {
  id: string;
  category: 'Bricks' | 'Fasteners' | 'Lumber' | 'Filament' | 'Accessories';
  name: string;
  spec: string;
  requiredQtyLabel: string;
  packLabel: string;
  packsNeeded: number;
  defaultUnitPriceUsd: number;
  amazonUrl: string;
  note?: string;
}

export interface MaterialAndBomReport {
  printer: PrinterProfileSpec;
  partUsages: PartMaterialUsage[];
  spools: SpoolSummary[];
  totalFilamentGrams: number;
  totalPrintHours: number;
  totalPlatesToPrint: number;
  bomItems: BomLineItem[];
  totalEstimatedCostUsd: number;
}

const PART_LABELS: Record<PartId, string> = {
  stud_tile_full: 'Stud-Grid Triangulated Pin-Truss Tile (32×32 grid, 256×256 mm)',
  stud_tile_edge: 'Stud-Grid Triangulated Pin-Truss Edge Tile (Trimmed 16 mm, 256×240 mm)',
  stud_tile_corner: 'Stud-Grid Triangulated Pin-Truss Corner Tile (Trimmed 16×16 mm, 240×240 mm)',
  stud_tile_halfX: 'Stud-Grid Triangulated Pin-Truss Half-Tile X (112×256 mm)',
  stud_tile_halfY: 'Stud-Grid Triangulated Pin-Truss Half-Tile Y (256×112 mm)',
  stud_tile_quarter: 'Stud-Grid Triangulated Pin-Truss Quarter-Tile (112×112 mm)',
  dovetail_edge_rail: 'Table Perimeter Dovetail Edge Rail (Single)',
  dovetail_edge_rail_quad: 'Table Perimeter Dovetail Rail 4-Pack Tower (Vertical)',
  dovetail_corner_cap: 'Table Mitered Corner Cap',
  box_rigid_body: 'Detachable Box Conformal Shell w/ High-Speed Dust-Sifting Slots, Overhanging Rim & Corner Fins (0.28×0.56 mm, 0 Supports)',
  box_tpu_insert: 'Twin-Zone TPU 95A HF Bow-Arch Positive Lock',
  shelf_dovetail_rail: '1×2 Shelf Dovetail Mounting Rail (Single)',
  shelf_dovetail_rail_quad: '1×2 Shelf Dovetail Rail 4-Pack Tower (Vertical)',
  shelf_bracket: '1×2 Wood Shelf Wrap Bracket',
  tile_alignment_jig: 'Tile Seam LEGO Pitch Alignment Jig',
  test_stud_swatch: 'Test 1: 5-Step Stud Interference & #6 Screw Strip',
  test_rail_coupon: 'Test 2: 48 mm Vertical Dovetail Rail Coupon',
  test_box_clutch_rigid: 'Test 3a: 48 mm Box-Rail Clutch Sleeve (T1)',
  test_box_clutch_tpu: 'Test 3b: 36 mm TPU Bow-Arch Detent Lock (T2)',
};

export function computeMaterialAndBomReport(
  config: LegoTableConfig,
  meshes: Partial<Record<PartId, SerializedPartMesh>>,
  priceOverrides: Record<string, number> = {}
): MaterialAndBomReport {
  const specs = computeDerivedSpecs(config);
  const printer = specs.printer;

  const rawVol = (id: PartId, fallbackCm3: number) =>
    meshes[id]?.volumeMm3 ? meshes[id]!.volumeMm3 / 1000 : fallbackCm3;

  const partUsages: PartMaterialUsage[] = [];

  const pushUsage = (
    partId: PartId,
    quantity: number,
    family: FilamentFamily,
    swatchId: string,
    fallbackCm3: number,
    fillFactor: number,
    extraGramsEach: number,
    cm3PerHour: number,
    bedFitOk = true,
    extraPrintMinEach = 0
  ) => {
    if (quantity <= 0) return;
    const sw = findSwatchById(swatchId);
    const fSpec = FILAMENT_SPECS[family];
    const cm3Each = rawVol(partId, fallbackCm3);
    const gramsEach = cm3Each * fillFactor * fSpec.densityGcm3 + extraGramsEach;
    const totalGrams = gramsEach * quantity;
    const printMinutesEach = (cm3Each * fillFactor / cm3PerHour) * 60 + extraPrintMinEach;

    partUsages.push({
      partId,
      label: PART_LABELS[partId],
      quantity,
      family,
      swatchId,
      swatchName: sw?.name ?? 'Default',
      swatchHex: sw?.hex ?? '#888888',
      rawVolumeCm3Each: cm3Each,
      fillFactor,
      gramsEach,
      totalGrams,
      printMinutesEach,
      totalPrintHours: (printMinutesEach * quantity) / 60,
      bedFitOk,
    });
  };

  const tileSpecMap: Record<
    typeof specs.tileVariants[number]['variant'],
    { id: PartId; fallbackCm3: number; fill: number; rate: number }
  > = {
    full: { id: 'stud_tile_full', fallbackCm3: 71.78, fill: 0.756, rate: 22.5 },
    edge: { id: 'stud_tile_edge', fallbackCm3: 71.62, fill: 0.756, rate: 22.5 },
    corner: { id: 'stud_tile_corner', fallbackCm3: 71.47, fill: 0.756, rate: 22.5 },
    halfX: { id: 'stud_tile_halfX', fallbackCm3: 33.5, fill: 0.756, rate: 22.5 },
    halfY: { id: 'stud_tile_halfY', fallbackCm3: 33.5, fill: 0.756, rate: 22.5 },
    quarter: { id: 'stud_tile_quarter', fallbackCm3: 16.6, fill: 0.756, rate: 22.5 },
  };
  for (const tv of specs.tileVariants) {
    const m = tileSpecMap[tv.variant];
    pushUsage(m.id, tv.count, 'PLA_SNAPSPEED', config.studTileColorId, m.fallbackCm3, m.fill, 0, m.rate, true);
  }

  pushUsage(
    'dovetail_edge_rail_quad',
    Math.ceil(specs.totalRailSegments / 4),
    'PLA_SNAPSPEED',
    config.railColorId,
    324.72,
    0.62,
    0,
    22.5,
    specs.railSegmentLengthMm <= 270
  );
  pushUsage('dovetail_corner_cap', specs.totalCornerCaps, 'PLA_SNAPSPEED', config.railColorId, 2.38, 0.925, 0, 15.9, true);

  // Calibrated directly against slicer profiles (P3C Swaptek ~0.038 g/swap vs Snapmaker U1 27 mm prime tower)
  const isPrintedIn = config.clipMountMode === 'printed-in';
  const primeAmortizedRigid = isPrintedIn
    ? Number((printer.primeRigidPerPlateG / Math.max(1, specs.boxesPerU1Plate)).toFixed(2))
    : 0;
  const primeAmortizedTpu = isPrintedIn
    ? Number((printer.primeTpuPerPlateG / Math.max(1, specs.boxesPerU1Plate)).toFixed(2))
    : 0;
  const boxExtraMin = isPrintedIn ? printer.boxExtraMinEach : 1;
  const tpuExtraMin = isPrintedIn ? printer.tpuExtraMinEach : 1;
  const meshPat = !config.boxBottomMesh ? 'none' : config.boxMeshPattern;
  const boxCalMap = {
    'brick-slots': { cm3: specs.boxWidthMm >= 200 ? 104.8 : 89.0, fill: 0.897, rate: 32.2 },
    'long-slits': { cm3: specs.boxWidthMm >= 200 ? 98.5 : 83.6, fill: 0.895, rate: 31.0 },
    diamonds: { cm3: specs.boxWidthMm >= 200 ? 99.24 : 84.49, fill: 0.888, rate: 16.6 },
    none: { cm3: specs.boxWidthMm >= 200 ? 120.39 : 102.3, fill: 0.903, rate: 41.9 },
  } as const;
  const boxCal = boxCalMap[meshPat];
  pushUsage(
    'box_rigid_body',
    specs.totalBoxCount,
    config.boxRigidMaterial,
    config.boxRigidColorId,
    boxCal.cm3,
    boxCal.fill,
    primeAmortizedRigid,
    boxCal.rate,
    specs.allPartsFitU1Bed,
    boxExtraMin
  );

  pushUsage(
    'box_tpu_insert',
    specs.totalBoxCount,
    config.boxTpuMaterial,
    config.boxTpuColorId,
    3.11,
    1.023,
    primeAmortizedTpu,
    config.boxTpuMaterial === 'TPU_85A' ? 28.0 : 38.2,
    true,
    tpuExtraMin
  );

  pushUsage('shelf_dovetail_rail_quad', Math.ceil(specs.totalShelfDovetailSegments / 4), 'PLA_SNAPSPEED', config.shelfPartColorId, 284.78, 0.488, 0, 22.2, true);
  pushUsage('shelf_bracket', specs.totalShelfBrackets, 'PLA_SNAPSPEED', config.shelfPartColorId, 64.09, 0.636, 0, 34.0, true);
  pushUsage('tile_alignment_jig', 2, 'PLA_SNAPSPEED', config.studTileColorId, 63.79, 0.362, 0, 27.9, true);

  // Fit Calibration Test Kit (plate_00a + plate_00b)
  pushUsage('test_stud_swatch', 1, 'PLA_SNAPSPEED', config.studTileColorId, 7.81, 0.693, 0, 18.8, true);
  pushUsage('test_rail_coupon', 1, 'PLA_SNAPSPEED', config.railColorId, 15.63, 0.639, 0, 19.2, true);
  const clutchPrimeRigid = isPrintedIn ? printer.clutchPrimeRigidG : 0;
  const clutchExtraMinRigid = isPrintedIn ? printer.clutchExtraMinRigid : 4.0;
  const clutchPrimeTpu = isPrintedIn ? printer.clutchPrimeTpuG : 0;
  const clutchExtraMinTpu = isPrintedIn ? printer.clutchExtraMinTpu : 2.0;
  pushUsage('test_box_clutch_rigid', 1, config.boxRigidMaterial, config.boxRigidColorId, 11.61, 0.913, clutchPrimeRigid, 32.0, true, clutchExtraMinRigid);
  pushUsage('test_box_clutch_tpu', 1, config.boxTpuMaterial, config.boxTpuColorId, 1.55, 0.89, clutchPrimeTpu, 16.9, true, clutchExtraMinTpu);

  // Aggregate spool requirements by (family, swatchId) — zero breakaway support spool needed!
  const spoolGroups = new Map<string, { family: FilamentFamily; swatchId: string; grams: number }>();
  for (const u of partUsages) {
    const key = `${u.family}::${u.swatchId}`;
    const existing = spoolGroups.get(key);
    if (existing) {
      existing.grams += u.totalGrams;
    } else {
      spoolGroups.set(key, { family: u.family, swatchId: u.swatchId, grams: u.totalGrams });
    }
  }

  // Count total rolls per family for printer-specific Bulk-Save discount tier calculation
  const familyRollCounts: Record<FilamentFamily, number> = {
    PLA_SNAPSPEED: 0,
    PETG_HF: 0,
    TPU_95A_HF: 0,
    ASA: 0,
    TPU_85A: 0,
  };
  const preliminarySpools = Array.from(spoolGroups.entries()).map(([key, g]) => {
    const spoolsNeeded = Math.max(1, Math.ceil((g.grams * 1.05) / 1000)); // +5% skirt/safety margin
    familyRollCounts[g.family] += spoolsNeeded;
    return { key, ...g, spoolsNeeded };
  });

  // On Bambu P3C, PLA Basic + PETG HF refills pool together in mix-and-match bulk refill tiers
  const bambuMixedRefillRolls = familyRollCounts.PLA_SNAPSPEED + familyRollCounts.PETG_HF;
  const isP3C = printer.id === 'bambu-p3c';
  const storeLabel = isP3C ? 'Bambu Store' : 'Amazon';

  const spools: SpoolSummary[] = preliminarySpools.map((entry) => {
    const fInfo = getPrinterFilamentInfo(printer.id, entry.family);
    const sw = findSwatchById(entry.swatchId);
    const eligibleRolls =
      isP3C && fInfo.mixMatchRefill ? bambuMixedRefillRolls : familyRollCounts[entry.family];
    const tier = getPrinterBulkSpoolPrice(printer.id, entry.family, eligibleRolls);
    return {
      key: entry.key,
      family: entry.family,
      familyLabel: fInfo.label,
      shortLabel: fInfo.shortLabel,
      packLabel: fInfo.packLabel,
      storeLabel,
      swatchId: entry.swatchId,
      swatchName: sw?.name ?? 'Standard',
      swatchHex: sw?.hex ?? '#D9DFE5',
      gramsNeeded: entry.grams,
      spoolsNeeded: entry.spoolsNeeded,
      unitPriceUsd: tier.unitPriceUsd,
      discountPct: tier.discountPct,
      subtotalUsd: entry.spoolsNeeded * tier.unitPriceUsd,
      amazonSearchUrl: isP3C
        ? fInfo.storeUrl
        : `${fInfo.storeUrl}+${encodeURIComponent(sw?.name ?? '')}`,
      note: fInfo.note,
    };
  });

  const totalFilamentGrams = partUsages.reduce((sum, u) => sum + u.totalGrams, 0);
  const totalPrintHours = partUsages.reduce((sum, u) => sum + u.totalPrintHours, 0);

  const totalPlatesToPrint =
    specs.totalTileCount +
    Math.ceil(specs.totalRailSegments / 4) +
    1 + // corner caps + alignment jigs
    Math.ceil(specs.totalBoxCount / specs.boxesPerU1Plate) +
    Math.ceil(specs.totalShelfDovetailSegments / 4) +
    Math.ceil(specs.totalShelfBrackets / 4) +
    2; // fit calibration plates: 00a (stud strip + rail coupon) + 00b (box-rail clutch coupon)

  // Build full Amazon Shopping List
  const bomItems: BomLineItem[] = [];

  if (config.plateType === '16x16') {
    const packSize = 10;
    const packs = Math.ceil(specs.totalPlates / packSize);
    bomItems.push({
      id: 'lego-plates-16x16',
      category: 'Bricks',
      name: '16×16 Stackable LEGO-Compatible Building Plates (5"×5", 3.2 mm)',
      spec: 'Full bottom anti-stud clutch tubes for snapping onto table studs',
      requiredQtyLabel: `${specs.totalPlates} plates`,
      packLabel: '10-Pack Multi-Color',
      packsNeeded: packs,
      defaultUnitPriceUsd: 16.99,
      amazonUrl: 'https://www.amazon.com/s?k=Strictly+Briks+16x16+stackable+baseplates+5x5',
      note: 'Ensure plates have bottom anti-stud clutch tubes (3.2 mm thick), NOT thin 1.6 mm smooth baseplates.',
    });
  } else {
    const packSize = 4;
    const packs = Math.ceil(specs.totalPlates / packSize);
    bomItems.push({
      id: 'lego-plates-32x32',
      category: 'Bricks',
      name: '32×32 Stackable LEGO-Compatible Building Plates (10"×10", 3.2 mm)',
      spec: 'Full bottom anti-stud clutch tubes for snapping onto table studs',
      requiredQtyLabel: `${specs.totalPlates} plates`,
      packLabel: '4-Pack Assorted',
      packsNeeded: packs,
      defaultUnitPriceUsd: 19.99,
      amazonUrl: 'https://www.amazon.com/s?k=Strictly+Briks+32x32+stackable+baseplates+10x10',
    });
  }

  // Unified Wood Screw SKU (#6 x 1/2" Flat-Head Phillips for 100% of wood-to-plastic joints)
  const unifiedCount = specs.totalUnifiedWoodScrews;
  const useBulk500 = unifiedCount > 200;
  const packQty = useBulk500 ? 500 : 100;
  const packsNeeded = Math.ceil(unifiedCount / packQty);
  bomItems.push({
    id: 'screws-6-half',
    category: 'Fasteners',
    name: '#6 × 1/2" Flat-Head Phillips Wood Screws (Unified Single Length)',
    spec: `Fastens tiles (${specs.totalTileScrews}) + edge rails (${specs.totalRailScrews}) + corner caps (${specs.totalCornerCapScrews}) + 1×2 shelf rails (${specs.totalShelfDovetailScrews}) + shelf brackets (${specs.totalShelfBracketScrews})`,
    requiredQtyLabel: `${unifiedCount} screws`,
    packLabel: useBulk500 ? '500-Pack Bulk Box' : '100-Pack Box',
    packsNeeded,
    defaultUnitPriceUsd: useBulk500 ? 19.99 : 10.99,
    amazonUrl: useBulk500
      ? 'https://www.amazon.com/s?k=%236+x+1%2F2+flat+head+phillips+wood+screws+500+pack'
      : 'https://www.amazon.com/s?k=Bolt+Dropper+%236+x+1%2F2+stainless+flat+head+wood+screws+100+pack',
    note: 'Single unified fastener SKU fastens everything cleanly — perimeter rail flanges & screws tuck underneath removable outer LEGO plates.',
  });

  if (config.shelfStyle === 'wall-mount') {
    const wallAnchorCount = config.shelfTiers * 2;
    bomItems.push({
      id: 'wall-anchors',
      category: 'Fasteners',
      name: '#10 × 2-1/2" Wall-Mount Screws & Heavy-Duty Anchor Kit',
      spec: 'Optional wall anchors to mount the 1×2 shelf brackets into drywall/studs (switch to Freestanding shelf for 1-SKU wood hardware)',
      requiredQtyLabel: `${wallAnchorCount} anchors`,
      packLabel: '25-Pack Kit',
      packsNeeded: 1,
      defaultUnitPriceUsd: 9.99,
      amazonUrl: 'https://www.amazon.com/s?k=%2310+x+2-1%2F2+wall+anchor+screw+kit',
    });
  }

  // Plywood + 1x2 Wood Stock
  const plyInchLabel =
    config.plywoodThicknessMm >= 18
      ? '3/4"'
      : config.plywoodThicknessMm >= 15
        ? '5/8"'
        : '1/2"';
  bomItems.push({
    id: 'plywood-top',
    category: 'Lumber',
    name: `${plyInchLabel} Baltic Birch Plywood Tabletop Panel`,
    spec: `Cut exact to ${specs.plywoodWidthMm.toFixed(0)} × ${specs.plywoodDepthMm.toFixed(0)} mm (${specs.plywoodWidthIn.toFixed(2)}" × ${specs.plywoodDepthIn.toFixed(2)}" — exact playfield size)`,
    requiredQtyLabel: `1 sheet (${specs.fits48x48Panel ? '48"×48"' : "4'×8'"})`,
    packLabel: specs.fits48x48Panel ? '48"×48" Sheet' : "4'×8' Full Sheet",
    packsNeeded: 1,
    defaultUnitPriceUsd: 64.99,
    amazonUrl: 'https://www.amazon.com/s?k=3%2F4+inch+48+x+48+birch+plywood+sheet',
    note: 'Tip: Home Depot / Lowe’s cuts a 4×8 sheet (~$55–$65) to exact dimensions for free/cheap with no freight surcharge.',
  });

  const boards8FtNeeded = Math.max(1, Math.ceil(specs.total1x2LinearFt / 8));
  bomItems.push({
    id: 'wood-1x2-stock',
    category: 'Lumber',
    name: '1×2 Select Pine or Poplar Lumber (Actual 3/4" × 1-1/2")',
    spec: `${config.shelfTiers} crossbars @ ${(specs.shelfWidthMm / 25.4).toFixed(1)}" + stiles @ ${(specs.shelfHeightMm / 25.4).toFixed(1)}" (${specs.total1x2LinearFt.toFixed(1)} linear ft total)`,
    requiredQtyLabel: `${specs.total1x2LinearFt.toFixed(1)} lin. ft`,
    packLabel: '8-ft Board Equivalent',
    packsNeeded: boards8FtNeeded,
    defaultUnitPriceUsd: 14.99,
    amazonUrl: 'https://www.amazon.com/s?k=3%2F4+x+1-1%2F2+x+48+inch+poplar+pine+wood+strips',
    note: 'Amazon sells 36"/48" hobby strips; local Home Depot/Lowe’s 1×2×8\' pine is ~$4.50/board.',
  });

  // Filament Spools
  const brandTierLabel = isP3C ? 'Bambu bulk tier' : 'Snapmaker bulk tier';
  for (const sp of spools) {
    bomItems.push({
      id: `spool-${sp.key}`,
      category: 'Filament',
      name: `${sp.shortLabel} — ${sp.swatchName} (${sp.packLabel})`,
      spec: `Requires ${sp.gramsNeeded.toFixed(0)} g (${sp.discountPct > 0 ? `${sp.discountPct}% ${brandTierLabel}` : 'single-roll retail'})`,
      requiredQtyLabel: `${sp.gramsNeeded.toFixed(0)} g`,
      packLabel: sp.packLabel,
      packsNeeded: sp.spoolsNeeded,
      defaultUnitPriceUsd: sp.unitPriceUsd,
      amazonUrl: sp.amazonSearchUrl,
      note: sp.note,
    });
  }

  // Optional table legs + shop consumables
  if (config.includeTableLegs) {
    const legIn = Math.round(config.tableLegHeightMm / 25.4);
    bomItems.push({
      id: 'table-legs',
      category: 'Accessories',
      name: `Heavy-Duty Steel Furniture Table Legs (${legIn}" Set of 4)`,
      spec: 'Bolt-on steel legs with mounting plates & screws for underside of plywood',
      requiredQtyLabel: '4 legs',
      packLabel: 'Set of 4',
      packsNeeded: 1,
      defaultUnitPriceUsd: 42.99,
      amazonUrl: `https://www.amazon.com/s?k=${legIn}+inch+heavy+duty+metal+table+legs+set+of+4`,
    });
  }

  bomItems.push({
    id: 'countersink-bit',
    category: 'Accessories',
    name: '#6 Tapered Wood Countersink Drill Bit + Titebond II Wood Glue',
    spec: 'Single #6 pilot bit pre-drills plywood & 1×2 stock; glues shelf joints',
    requiredQtyLabel: '1 shop kit',
    packLabel: 'Bit + Glue Kit',
    packsNeeded: 1,
    defaultUnitPriceUsd: 14.99,
    amazonUrl: 'https://www.amazon.com/s?k=%236+tapered+countersink+drill+bit+woodworking',
  });

  const totalEstimatedCostUsd = bomItems.reduce((sum, item) => {
    const price = priceOverrides[item.id] ?? item.defaultUnitPriceUsd;
    return sum + price * item.packsNeeded;
  }, 0);

  return {
    printer,
    partUsages,
    spools,
    totalFilamentGrams,
    totalPrintHours,
    totalPlatesToPrint,
    bomItems,
    totalEstimatedCostUsd,
  };
}

export function exportBomCsv(
  report: MaterialAndBomReport,
  priceOverrides: Record<string, number> = {}
): string {
  const header = ['Category', 'Item', 'Specification', 'Required Qty', 'Pack Size', 'Packs', 'Unit Price (USD)', 'Line Total (USD)', 'Amazon Link'];
  const rows = report.bomItems.map((item) => {
    const unit = priceOverrides[item.id] ?? item.defaultUnitPriceUsd;
    const total = unit * item.packsNeeded;
    return [
      item.category,
      `"${item.name.replace(/"/g, '""')}"`,
      `"${item.spec.replace(/"/g, '""')}"`,
      `"${item.requiredQtyLabel}"`,
      `"${item.packLabel}"`,
      String(item.packsNeeded),
      unit.toFixed(2),
      total.toFixed(2),
      item.amazonUrl,
    ].join(',');
  });
  return [header.join(','), ...rows].join('\n');
}
