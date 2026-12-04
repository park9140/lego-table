import { computeDerivedSpecs, type LegoTableConfig } from '../cad/params';

export interface AssemblyPhaseInfo {
  step: number;
  title: string;
  shortLabel: string;
  summary: string;
  partsUsed: string[];
  fastenersUsed: string;
  proTip: string;
}

export function getAssemblyPhases(config: LegoTableConfig): AssemblyPhaseInfo[] {
  const specs = computeDerivedSpecs(config);
  const plyIn = config.plywoodThicknessMm >= 18 ? '3/4"' : config.plywoodThicknessMm >= 15 ? '5/8"' : '1/2"';
  return [
    {
      step: 1,
      title: '1. Cut & Stage Plywood Deck',
      shortLabel: 'Plywood Deck',
      summary: `Cut a single ${plyIn} birch plywood panel to exact playfield size ${specs.plywoodWidthMm.toFixed(0)} × ${specs.plywoodDepthMm.toFixed(0)} mm (${specs.plywoodWidthIn.toFixed(2)}" × ${specs.plywoodDepthIn.toFixed(2)}").${config.includeTableLegs ? ' Bolt the 4 corner steel legs to the underside.' : ''}`,
      partsUsed: [`1× ${plyIn} Birch Plywood Sheet`, ...(config.includeTableLegs ? ['4× Steel Table Legs'] : [])],
      fastenersUsed: config.includeTableLegs ? '16× Leg mounting screws' : 'None (panel staging)',
      proTip: 'Check panel squareness by verifying both diagonals are equal before laying down tiles.',
    },
    {
      step: 2,
      title: '2. Align Modular Stud-Grid Tiles',
      shortLabel: 'Stud Tiles',
      summary: `Lay down ${specs.totalTileCount} printed stud-grid tiles (${config.tileThicknessMm} mm thick). Snap the printed Alignment Jig across each tile seam to lock exact 8.00 mm LEGO pitch.`,
      partsUsed: [`${specs.totalTileCount}× Stud-Grid Tiles`, '2× Tile Alignment Jigs'],
      fastenersUsed: 'Dry-fit with Alignment Jig',
      proTip: 'Leave the 0.2 mm seam gap unforced—let the Alignment Jig set the exact LEGO pitch.',
    },
    {
      step: 3,
      title: '3. Fasten Tiles with #6 × 1/2" Screws',
      shortLabel: '#6 Screws',
      summary: `Drive ${specs.totalTileScrews} countersunk #6 × 1/2" wood screws flush into the 82° pockets (clear of every single stud). Screws bite ~9 mm into the plywood without poking through.`,
      partsUsed: ['Seated Stud-Grid Tiles'],
      fastenersUsed: `${specs.totalTileScrews}× #6 × 1/2" Flat-Head Wood Screws`,
      proTip: 'Use a clutch-limited drill driver so heads stop perfectly flush with the tile deck.',
    },
    {
      step: 4,
      title: '4. Screw C-Wrap Dovetail Rails Around Board Edge',
      shortLabel: 'C-Wrap Rails',
      summary: `Snap the ${Math.ceil(specs.totalRailSegments / 4)} vertical 4-pack towers into ${specs.totalRailSegments} C-wrap rails + 4 slim corner caps, slip them around the plywood edge (16 mm top + 14 mm under-board wrap), and lock flush with #6 × 1/2" screws.`,
      partsUsed: [`${specs.totalRailSegments}× Vertical-Printed C-Wrap Rails`, '4× Mitered Corner Caps'],
      fastenersUsed: `${specs.totalRailScrews + specs.totalCornerCapScrews}× #6 × 1/2" Top Screws (optional under-board)`,
      proTip: 'Slim 3.5 mm spine + 14 mm under-board C-channel wrap boosts box stiffness while outer LEGO plates hide the top flange & screws.',
    },
    {
      step: 5,
      title: `5. Snap ${specs.totalPlates}× ${config.plateType} Plates Over Tucked Rails`,
      shortLabel: 'LEGO Plates',
      summary: `Press ${specs.totalPlates} stackable ${config.plateType} plates onto the studs; perimeter plates drop straight over the +${specs.zElevations.railTop.toFixed(1)} mm tucked rail flanges & screws, creating a seamless +${specs.zElevations.plateBaseTop.toFixed(1)} mm deck (+1.7 mm studs).`,
      partsUsed: [`${specs.totalPlates}× ${config.plateType} Stackable Plates`],
      fastenersUsed: `${specs.studsPerPlateTotal} studs/plate friction clutch`,
      proTip: 'Work outward from the center seam so plates bridge tile joints and reinforce rigidity.',
    },
    {
      step: 6,
      title: '6. Put On & Push Down Border Boxes',
      shortLabel: 'Table Boxes',
      summary: `Set all ${specs.tableBoxCount} identical boxes (${specs.boxWidthMm.toFixed(1)} mm wide, R${specs.effectiveOuterRadiusMm} mm LEGO-scaled corners) over the rail and push straight down so twin 95A TPU bow-arches click positively into the rail pocket flush at +${specs.zElevations.boxTopRim.toFixed(1)} mm.`,
      partsUsed: [`${specs.tableBoxCount}× Uniform Rounded Rigid + TPU Bow-Arch Boxes`],
      fastenersUsed: 'Recessed 95A TPU bow-arch + lower rigid heel',
      proTip: 'Leaning on the outer rim clamps tightly against the rigid heel & 76° upper groove; a firm straight pull-up lifts any box off cleanly.',
    },
    {
      step: 7,
      title: '7. Build 1×2 Wood Storage Shelf',
      shortLabel: '1×2 Shelf',
      summary: `Assemble ${config.shelfTiers} horizontal 1×2 wood rails and vertical stiles inside ${specs.totalShelfBrackets} printed wrap brackets, then screw ${specs.totalShelfDovetailSegments} shelf dovetail bars onto the 1×2 faces.`,
      partsUsed: [
        `${specs.total1x2LinearFt.toFixed(1)} ft 1×2 Lumber`,
        `${specs.totalShelfBrackets}× Shelf Brackets`,
        `${specs.totalShelfDovetailSegments}× Shelf Dovetail Rails`,
      ],
      fastenersUsed: `${specs.totalShelfBracketScrews + specs.totalShelfDovetailScrews}× #6 × 1/2" Unified Wood Screws`,
      proTip: 'Counterbored 8 mm pockets let the same #6 × 1/2" screws lock both brackets & dovetail bars cleanly.',
    },
    {
      step: 8,
      title: '8. Dock Reserve Boxes on Shelf',
      shortLabel: 'Dock Shelf Boxes',
      summary: `Transfer or store ${specs.shelfBoxCount} off-duty boxes onto the 1×2 shelf rails using the exact same put-on & push-down positive lock.`,
      partsUsed: [`${specs.shelfBoxCount}× Reserve Rigid + TPU Boxes`],
      fastenersUsed: 'Identical rail pocket & upper drop-in groove',
      proTip: 'Grab and pull straight up to overcome the grippy TPU bow-arch detent whenever you want to swap a bin.',
    },
  ];
}

export function phaseFraction(progress: number, phaseIndex1Based: number): number {
  const t = progress - (phaseIndex1Based - 1);
  return Math.max(0, Math.min(1, t));
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
