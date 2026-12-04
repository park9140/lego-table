import type { BoxRigidMaterial, PrinterProfileId } from './params';

export type FilamentFamily = 'PLA_SNAPSPEED' | 'PETG_HF' | 'TPU_95A_HF' | 'ASA' | 'TPU_85A';

export interface FilamentSwatch {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly family: FilamentFamily;
  readonly rfid: boolean;
}

export interface FilamentFamilySpec {
  readonly family: FilamentFamily;
  readonly label: string;
  readonly shortLabel: string;
  readonly densityGcm3: number;
  readonly basePriceUsd: number;
  readonly spoolWeightG: number;
  readonly nozzleTempC: number;
  readonly bedTempC: number;
  readonly standbyTempC: number;
  readonly maxPrintSpeedMmS: number;
  readonly amazonSearchUrl: string;
  readonly bulkTiers: ReadonlyArray<{ minRolls: number; discountPct: number; unitPriceUsd: number }>;
}

export const FILAMENT_SPECS: Record<FilamentFamily, FilamentFamilySpec> = {
  PLA_SNAPSPEED: {
    family: 'PLA_SNAPSPEED',
    label: 'Snapmaker SnapSpeed PLA (RFID, 1 kg)',
    shortLabel: 'SnapSpeed PLA',
    densityGcm3: 1.24,
    basePriceUsd: 22.99,
    spoolWeightG: 1000,
    nozzleTempC: 220,
    bedTempC: 60,
    standbyTempC: 150,
    maxPrintSpeedMmS: 300,
    amazonSearchUrl: 'https://www.amazon.com/s?k=Snapmaker+SnapSpeed+PLA+Filament+1kg',
    bulkTiers: [
      { minRolls: 10, discountPct: 43, unitPriceUsd: 13.11 },
      { minRolls: 6, discountPct: 35, unitPriceUsd: 14.95 },
      { minRolls: 4, discountPct: 30, unitPriceUsd: 16.10 },
      { minRolls: 2, discountPct: 20, unitPriceUsd: 18.40 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 22.99 },
    ],
  },
  PETG_HF: {
    family: 'PETG_HF',
    label: 'Snapmaker PETG HF (RFID, 1 kg)',
    shortLabel: 'PETG HF',
    densityGcm3: 1.27,
    basePriceUsd: 22.99,
    spoolWeightG: 1000,
    nozzleTempC: 242,
    bedTempC: 70,
    standbyTempC: 170,
    maxPrintSpeedMmS: 250,
    amazonSearchUrl: 'https://www.amazon.com/s?k=Snapmaker+PETG+HF+Filament+1kg',
    bulkTiers: [
      { minRolls: 10, discountPct: 35, unitPriceUsd: 14.95 },
      { minRolls: 6, discountPct: 30, unitPriceUsd: 16.10 },
      { minRolls: 4, discountPct: 25, unitPriceUsd: 17.25 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 22.99 },
    ],
  },
  TPU_95A_HF: {
    family: 'TPU_95A_HF',
    label: 'Snapmaker TPU 95A HF (RFID, 1 kg)',
    shortLabel: 'TPU 95A HF',
    densityGcm3: 1.21,
    basePriceUsd: 39.99,
    spoolWeightG: 1000,
    nozzleTempC: 228,
    bedTempC: 65,
    standbyTempC: 165,
    maxPrintSpeedMmS: 60,
    amazonSearchUrl: 'https://www.amazon.com/s?k=Snapmaker+TPU+95A+HF+Filament+1kg',
    bulkTiers: [
      { minRolls: 6, discountPct: 35, unitPriceUsd: 25.99 },
      { minRolls: 4, discountPct: 30, unitPriceUsd: 27.99 },
      { minRolls: 2, discountPct: 20, unitPriceUsd: 31.99 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 39.99 },
    ],
  },
  ASA: {
    family: 'ASA',
    label: 'Bambu ASA (RFID, 1 kg)',
    shortLabel: 'Bambu ASA',
    densityGcm3: 1.07,
    basePriceUsd: 24.99,
    spoolWeightG: 1000,
    nozzleTempC: 260,
    bedTempC: 105,
    standbyTempC: 180,
    maxPrintSpeedMmS: 220,
    amazonSearchUrl: 'https://us.store.bambulab.com/products/asa-filament',
    bulkTiers: [
      { minRolls: 8, discountPct: 32, unitPriceUsd: 16.99 },
      { minRolls: 4, discountPct: 24, unitPriceUsd: 18.99 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 24.99 },
    ],
  },
  TPU_85A: {
    family: 'TPU_85A',
    label: 'Bambu TPU 85A (1 kg, FlexFeed)',
    shortLabel: 'TPU 85A Soft',
    densityGcm3: 1.19,
    basePriceUsd: 39.99,
    spoolWeightG: 1000,
    nozzleTempC: 225,
    bedTempC: 50,
    standbyTempC: 160,
    maxPrintSpeedMmS: 45,
    amazonSearchUrl: 'https://us.store.bambulab.com/products/tpu-85a-tpu-90a',
    bulkTiers: [
      { minRolls: 2, discountPct: 15, unitPriceUsd: 33.99 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 39.99 },
    ],
  },
};

export interface PrinterFilamentCatalogEntry {
  readonly label: string;
  readonly shortLabel: string;
  readonly packLabel: string;
  readonly storeUrl: string;
  readonly basePriceUsd: number;
  readonly mixMatchRefill: boolean;
  readonly note?: string;
  readonly bulkTiers: ReadonlyArray<{ minRolls: number; discountPct: number; unitPriceUsd: number }>;
}

const BAMBU_FILAMENT_CATALOG: Record<FilamentFamily, PrinterFilamentCatalogEntry> = {
  PLA_SNAPSPEED: {
    label: 'Bambu PLA Basic Refill (RFID, 1 kg)',
    shortLabel: 'Bambu PLA Basic',
    packLabel: '1 kg Refill',
    storeUrl: 'https://us.store.bambulab.com/products/pla-basic-filament',
    basePriceUsd: 15.99,
    mixMatchRefill: true,
    note: 'Bambu mix-and-match refill bulk tier (uses P3C AMS 3P / reusable spools).',
    bulkTiers: [
      { minRolls: 10, discountPct: 32, unitPriceUsd: 10.91 },
      { minRolls: 8, discountPct: 28, unitPriceUsd: 11.49 },
      { minRolls: 6, discountPct: 22, unitPriceUsd: 12.49 },
      { minRolls: 4, discountPct: 13, unitPriceUsd: 13.99 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 15.99 },
    ],
  },
  PETG_HF: {
    label: 'Bambu PETG HF Refill (RFID, 1 kg)',
    shortLabel: 'Bambu PETG HF',
    packLabel: '1 kg Refill',
    storeUrl: 'https://us.store.bambulab.com/products/petg-hf',
    basePriceUsd: 13.99,
    mixMatchRefill: true,
    note: 'Bambu mix-and-match refill bulk tier (uses P3C AMS 3P / reusable spools).',
    bulkTiers: [
      { minRolls: 10, discountPct: 25, unitPriceUsd: 10.49 },
      { minRolls: 8, discountPct: 21, unitPriceUsd: 10.99 },
      { minRolls: 6, discountPct: 18, unitPriceUsd: 11.49 },
      { minRolls: 4, discountPct: 11, unitPriceUsd: 12.49 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 13.99 },
    ],
  },
  ASA: {
    label: 'Bambu ASA (RFID, 1 kg)',
    shortLabel: 'Bambu ASA',
    packLabel: '1 kg Spool',
    storeUrl: 'https://us.store.bambulab.com/products/asa-filament',
    basePriceUsd: 24.99,
    mixMatchRefill: false,
    note: 'High-temp / UV-resistant shell printed at 105–110°C bed with P3C built-in H11 HEPA filtration.',
    bulkTiers: [
      { minRolls: 8, discountPct: 32, unitPriceUsd: 16.99 },
      { minRolls: 4, discountPct: 24, unitPriceUsd: 18.99 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 24.99 },
    ],
  },
  TPU_95A_HF: {
    label: 'Bambu TPU 95A HF (1 kg, FlexFeed)',
    shortLabel: 'Bambu TPU 95A HF',
    packLabel: '1 kg Spool',
    storeUrl: 'https://us.store.bambulab.com/products/tpu-95a-hf',
    basePriceUsd: 41.99,
    mixMatchRefill: false,
    note: 'Bambu MSRP $41.99 (often ~$25.19 on promo); P3C FlexFeed also runs ~$22 3rd-party 95A TPU. Edit unit price to test.',
    bulkTiers: [
      { minRolls: 2, discountPct: 10, unitPriceUsd: 37.79 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 41.99 },
    ],
  },
  TPU_85A: {
    label: 'Bambu TPU 85A (1 kg, FlexFeed)',
    shortLabel: 'Bambu TPU 85A',
    packLabel: '1 kg Spool',
    storeUrl: 'https://us.store.bambulab.com/products/tpu-85a-tpu-90a',
    basePriceUsd: 39.99,
    mixMatchRefill: false,
    note: 'Softer 85A kid-friendly thumb-snap engagement via dedicated P3C FlexFeed PrintTool (direct-drive, zero AMS jams).',
    bulkTiers: [
      { minRolls: 2, discountPct: 15, unitPriceUsd: 33.99 },
      { minRolls: 1, discountPct: 0, unitPriceUsd: 39.99 },
    ],
  },
};

export function getPrinterFilamentInfo(
  printerProfile: PrinterProfileId,
  family: FilamentFamily
): PrinterFilamentCatalogEntry {
  if (printerProfile === 'bambu-p3c') {
    return BAMBU_FILAMENT_CATALOG[family];
  }
  const spec = FILAMENT_SPECS[family];
  return {
    label: spec.label,
    shortLabel: spec.shortLabel,
    packLabel: '1 kg Spool',
    storeUrl: spec.amazonSearchUrl,
    basePriceUsd: spec.basePriceUsd,
    mixMatchRefill: false,
    bulkTiers: spec.bulkTiers,
  };
}

export function getPrinterBulkSpoolPrice(
  printerProfile: PrinterProfileId,
  family: FilamentFamily,
  eligibleRollCount: number
): { unitPriceUsd: number; discountPct: number } {
  const entry = getPrinterFilamentInfo(printerProfile, family);
  for (const tier of entry.bulkTiers) {
    if (eligibleRollCount >= tier.minRolls) {
      return { unitPriceUsd: tier.unitPriceUsd, discountPct: tier.discountPct };
    }
  }
  return { unitPriceUsd: entry.basePriceUsd, discountPct: 0 };
}

export function getBulkSpoolPrice(family: FilamentFamily, rolls: number): { unitPriceUsd: number; discountPct: number } {
  const spec = FILAMENT_SPECS[family];
  for (const tier of spec.bulkTiers) {
    if (rolls >= tier.minRolls) {
      return { unitPriceUsd: tier.unitPriceUsd, discountPct: tier.discountPct };
    }
  }
  return { unitPriceUsd: spec.basePriceUsd, discountPct: 0 };
}

export const SNAPSPEED_PLA_SWATCHES: ReadonlyArray<FilamentSwatch> = [
  { id: 'pla-charcoal', name: 'Charcoal Gray', hex: '#485259', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-gray', name: 'Gray', hex: '#8C9099', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-black', name: 'Black', hex: '#14171C', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-cool-white', name: 'Cool White', hex: '#D9DFE5', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-cream', name: 'Cream', hex: '#FFF5E0', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-red', name: 'Red', hex: '#E72F1D', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-orange', name: 'Orange', hex: '#F97429', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-yellow', name: 'Yellow', hex: '#F4C032', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-bright-yellow', name: 'Bright Yellow', hex: '#F8F81C', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-green', name: 'Green', hex: '#2D9E59', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-olive-green', name: 'Olive Green', hex: '#AFC33C', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-army-green', name: 'Army Green', hex: '#31532E', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-mint-green', name: 'Mint Green', hex: '#AFD6C1', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-blue', name: 'Blue', hex: '#003776', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-azure-blue', name: 'Azure Blue', hex: '#0066D9', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-sky-blue', name: 'Sky Blue', hex: '#5EBDDB', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-turquoise', name: 'Turquoise Blue', hex: '#53D6D0', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-blue-gray', name: 'Blue Gray', hex: '#94B7C9', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-purple', name: 'Purple', hex: '#6C5BB1', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-magenta', name: 'Magenta', hex: '#F24574', family: 'PLA_SNAPSPEED', rfid: true },
  { id: 'pla-caramel-brown', name: 'Caramel Brown', hex: '#CB8748', family: 'PLA_SNAPSPEED', rfid: true },
];

export const PETG_HF_SWATCHES: ReadonlyArray<FilamentSwatch> = [
  { id: 'petg-black', name: 'Black', hex: '#1B1D22', family: 'PETG_HF', rfid: true },
  { id: 'petg-white', name: 'White', hex: '#F4F9FF', family: 'PETG_HF', rfid: true },
  { id: 'petg-gray', name: 'Gray', hex: '#7D8490', family: 'PETG_HF', rfid: true },
  { id: 'petg-orange', name: 'Orange', hex: '#FB7E1B', family: 'PETG_HF', rfid: true },
  { id: 'petg-red', name: 'Red', hex: '#D92B2B', family: 'PETG_HF', rfid: true },
  { id: 'petg-blue', name: 'Blue', hex: '#0B55C4', family: 'PETG_HF', rfid: true },
  { id: 'petg-green', name: 'Green', hex: '#218C4A', family: 'PETG_HF', rfid: true },
  { id: 'petg-teal', name: 'Teal', hex: '#179A97', family: 'PETG_HF', rfid: true },
  { id: 'petg-purple', name: 'Purple', hex: '#6E49A3', family: 'PETG_HF', rfid: true },
  { id: 'petg-brown', name: 'Brown', hex: '#6D4C38', family: 'PETG_HF', rfid: true },
  { id: 'petg-pink', name: 'Pink', hex: '#EC6D98', family: 'PETG_HF', rfid: true },
];

export const TPU_95A_HF_SWATCHES: ReadonlyArray<FilamentSwatch> = [
  { id: 'tpu-black', name: 'Black', hex: '#17191D', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-white', name: 'White', hex: '#EAECEF', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-silver-gray', name: 'Silver Gray', hex: '#AEB5BE', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-dark-gray', name: 'Dark Gray', hex: '#4B5158', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-bright-blue', name: 'Bright Blue', hex: '#166FE5', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-red', name: 'Red', hex: '#DC2626', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-yellow', name: 'Yellow', hex: '#F5CE00', family: 'TPU_95A_HF', rfid: true },
  { id: 'tpu-brown', name: 'Brown', hex: '#6E4C36', family: 'TPU_95A_HF', rfid: true },
];

export const ASA_SWATCHES: ReadonlyArray<FilamentSwatch> = [
  { id: 'asa-black', name: 'Black', hex: '#181A1F', family: 'ASA', rfid: true },
  { id: 'asa-gray', name: 'Gray', hex: '#7A818D', family: 'ASA', rfid: true },
  { id: 'asa-white', name: 'White', hex: '#F1F5F9', family: 'ASA', rfid: true },
  { id: 'asa-orange', name: 'Orange', hex: '#F97316', family: 'ASA', rfid: true },
  { id: 'asa-red', name: 'Red', hex: '#DC2626', family: 'ASA', rfid: true },
  { id: 'asa-blue', name: 'Blue', hex: '#2563EB', family: 'ASA', rfid: true },
  { id: 'asa-green', name: 'Green', hex: '#16A34A', family: 'ASA', rfid: true },
];

export const TPU_85A_SWATCHES: ReadonlyArray<FilamentSwatch> = [
  { id: 'tpu85-black', name: 'Black', hex: '#17191D', family: 'TPU_85A', rfid: false },
  { id: 'tpu85-dark-gray', name: 'Dark Gray', hex: '#4B5158', family: 'TPU_85A', rfid: false },
  { id: 'tpu85-yellow', name: 'Yellow', hex: '#FACC15', family: 'TPU_85A', rfid: false },
  { id: 'tpu85-blue', name: 'Flesh Blue', hex: '#2563EB', family: 'TPU_85A', rfid: false },
  { id: 'tpu85-orange', name: 'Neon Orange', hex: '#FB923C', family: 'TPU_85A', rfid: false },
  { id: 'tpu85-white', name: 'White', hex: '#E5E7EB', family: 'TPU_85A', rfid: false },
];

export function getSwatchesForFamily(family: FilamentFamily): ReadonlyArray<FilamentSwatch> {
  if (family === 'PETG_HF') return PETG_HF_SWATCHES;
  if (family === 'ASA') return ASA_SWATCHES;
  if (family === 'TPU_85A') return TPU_85A_SWATCHES;
  if (family === 'TPU_95A_HF') return TPU_95A_HF_SWATCHES;
  return SNAPSPEED_PLA_SWATCHES;
}

export function findSwatchById(id: string): FilamentSwatch | undefined {
  return [
    ...SNAPSPEED_PLA_SWATCHES,
    ...PETG_HF_SWATCHES,
    ...ASA_SWATCHES,
    ...TPU_95A_HF_SWATCHES,
    ...TPU_85A_SWATCHES,
  ].find((s) => s.id === id);
}

export interface SnapmakerColorPreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly studTileColorId: string;
  readonly railColorId: string;
  readonly boxRigidColorId: string;
  readonly boxTpuColorId: string;
  readonly shelfPartColorId: string;
  readonly boxRigidMaterial: BoxRigidMaterial;
  readonly platePaletteHex: readonly string[];
}

export const COLOR_PRESETS: ReadonlyArray<SnapmakerColorPreset> = [
  {
    id: 'classic-brick',
    name: 'Classic Brick Workshop',
    description: 'Charcoal stud tiles & rails, Snapmaker Orange PETG HF bins + Yellow TPU flex clips',
    studTileColorId: 'pla-charcoal',
    railColorId: 'pla-charcoal',
    boxRigidColorId: 'petg-orange',
    boxTpuColorId: 'tpu-yellow',
    shelfPartColorId: 'pla-charcoal',
    boxRigidMaterial: 'PETG_HF',
    platePaletteHex: ['#2D9E59', '#0066D9', '#8C9099', '#D9DFE5'],
  },
  {
    id: 'studio-slate',
    name: 'Studio Slate & Cyan',
    description: 'Cool White deck tiles, Teal PETG HF bins + Silver Gray TPU clips',
    studTileColorId: 'pla-cool-white',
    railColorId: 'pla-charcoal',
    boxRigidColorId: 'petg-teal',
    boxTpuColorId: 'tpu-silver-gray',
    shelfPartColorId: 'pla-black',
    boxRigidMaterial: 'PETG_HF',
    platePaletteHex: ['#8C9099', '#5EBDDB', '#485259', '#D9DFE5'],
  },
  {
    id: 'primary-playroom',
    name: 'Playroom Primary',
    description: 'Azure Blue tiles, Red & Yellow SnapSpeed PLA bins + Bright Blue TPU clips',
    studTileColorId: 'pla-azure-blue',
    railColorId: 'pla-black',
    boxRigidColorId: 'pla-red',
    boxTpuColorId: 'tpu-bright-blue',
    shelfPartColorId: 'pla-black',
    boxRigidMaterial: 'PLA_SNAPSPEED',
    platePaletteHex: ['#2D9E59', '#F4C032', '#E72F1D', '#0066D9'],
  },
  {
    id: 'earth-sage',
    name: 'Warm Earth & Sage',
    description: 'Cream deck tiles, Caramel Brown PLA rails, Green PETG HF bins + Brown TPU clips',
    studTileColorId: 'pla-cream',
    railColorId: 'pla-caramel-brown',
    boxRigidColorId: 'petg-green',
    boxTpuColorId: 'tpu-brown',
    shelfPartColorId: 'pla-caramel-brown',
    boxRigidMaterial: 'PETG_HF',
    platePaletteHex: ['#AFC33C', '#2D9E59', '#FFF5E0', '#94B7C9'],
  },
];
