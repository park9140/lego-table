import React, { useState } from 'react';
import { Download, FileArchive, Layers, Sparkles, CheckCircle2, AlertTriangle } from 'lucide-react';
import { computeDerivedSpecs, type LegoTableConfig } from '../cad/params';
import { getActivePartIds, getSnapmakerU1PrintPlan, type PartId } from '../cad/parts';
import type { SerializedPartMesh } from '../cad/cadWorker';
import type { U1BedJob } from '../scene/sceneBuilder';

interface ModelsPrintPanelProps {
  config: LegoTableConfig;
  meshes: Partial<Record<PartId, SerializedPartMesh>>;
  onExportPart: (partId: PartId, format: 'stl' | 'step' | '3mf') => Promise<void>;
  onExportAllZip: () => Promise<void>;
  onViewOnU1Bed: (job?: U1BedJob) => void;
}

const PART_DESCRIPTIONS: Record<PartId, { name: string; role: string }> = {
  stud_tile_full: { name: 'Stud-Grid Tile (256×256)', role: 'Center 3.6 mm triangulated pin-truss (Ø15 mm screw bosses, 5.2 mm struts); 9× #6 countersunk holes' },
  stud_tile_edge: { name: 'Stud-Grid Edge Tile (256×240)', role: 'Trimmed 16 mm for tucked rail flange; 3.6 mm triangulated pin-truss (Ø15 mm bosses, 5.2 mm struts); 9× #6 holes' },
  stud_tile_corner: { name: 'Stud-Grid Corner Tile (240×240)', role: 'Trimmed 16×16 mm for corner cap & rails; 3.6 mm triangulated pin-truss (Ø15 mm bosses, 5.2 mm struts); 9× #6 holes' },
  stud_tile_halfX: { name: 'Stud-Grid Half-Tile X (112×256)', role: 'Trimmed edge column pin-truss tile for odd plate counts (3.6 mm, Ø15 mm bosses)' },
  stud_tile_halfY: { name: 'Stud-Grid Half-Tile Y (256×112)', role: 'Trimmed edge row pin-truss tile for odd plate counts (3.6 mm, Ø15 mm bosses)' },
  stud_tile_quarter: { name: 'Stud-Grid Quarter-Tile (112×112)', role: 'Trimmed corner remainder pin-truss tile for odd X & Y grids (3.6 mm, Ø15 mm bosses)' },
  dovetail_edge_rail: { name: 'C-Wrap Dovetail Edge Rail (Single)', role: 'Longitudinal vertical print; +6.8 mm dust-seal rib + 4.8 mm baffle + 14 mm under-board C-wrap + 16 mm tucked top flange' },
  dovetail_edge_rail_quad: { name: 'C-Wrap Edge Rail 4-Pack (Vertical)', role: '4× C-wrap rails w/ breakaway webs; wraps bottom of board + flush dust-seal rib (0 slicer supports)' },
  dovetail_corner_cap: { name: 'Mitered Corner Cap', role: '17.6×17.6 mm tucked top flange (+3.6 mm) + 1.8 mm flush +6.8 mm dust-seal L-skirt + 1× #6 × 1/2" screw' },
  box_rigid_body: { name: 'Box Rigid Body (T1)', role: 'Upside-down thin conformal ≤ 45° shell (0.28 mm × 0.56 mm high-speed), chamfered dust-sifting slots, twin flex pockets, rigid heel & +6.8 mm rim' },
  box_tpu_insert: { name: 'TPU 95A HF Bow-Arch Lock (T2)', role: 'Twin recessed compliant bow-arches w/ X-dovetail keyways (push-down positive lock, pull-up release)' },
  shelf_dovetail_rail: { name: '1×2 Shelf Dovetail Bar (Single)', role: 'Longitudinal vertical print (XY layers perpendicular to bar); counterbored #6 × 1/2" pockets onto 1×2 wood' },
  shelf_dovetail_rail_quad: { name: '1×2 Shelf Dovetail 4-Pack (Vertical)', role: '4× longitudinal shelf dovetail rails w/ breakaway webs for perpendicular layer strength (0 supports)' },
  shelf_bracket: { name: '1×2 Wood Wrap Bracket', role: '4× front-wall #6 × 1/2" pockets (zero back poke-through)' },
  tile_alignment_jig: { name: 'Tile Seam Alignment Jig', role: 'Bridges adjacent tiles to lock exact 8.00 mm LEGO pitch' },
  test_stud_swatch: {
    name: 'Test 1: Stud Interference & #6 Screw Strip',
    role: '5 snap-off 2×2 stud pads (-0.04..+0.04 mm, 1–5 notches) + #6 × 1/2" flush-seat hole on nominal pad',
  },
  test_rail_coupon: {
    name: 'Test 2: 48 mm Dovetail Rail Coupon',
    role: 'Exact 48 mm longitudinal vertical rail w/ 76° upper groove, 3.0 mm detent pocket & lower rigid heel (0 supports)',
  },
  test_box_clutch_rigid: {
    name: 'Test 3a: Box-Rail Clutch Sleeve (T1)',
    role: '48 mm upside-down sleeve w/ centered 36 mm pocket, rigid side heels & flush rim; pairs with Test 3b',
  },
  test_box_clutch_tpu: {
    name: 'Test 3b: Box-Rail Bow-Arch Lock (T2)',
    role: '36 mm TPU 95A HF hollow bow-arch detent cartridge matching current Detent Preload & Mount Mode',
  },
};

export const ModelsPrintPanel: React.FC<ModelsPrintPanelProps> = ({
  config,
  meshes,
  onExportPart,
  onExportAllZip,
  onViewOnU1Bed,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const specs = computeDerivedSpecs(config);
  const printPlan = getSnapmakerU1PrintPlan(config);
  const activeIds = getActivePartIds(config);
  const testIds = activeIds.filter((id) => id.startsWith('test_'));
  const prodIds = activeIds.filter((id) => !id.startsWith('test_'));

  const qtyFor = (id: PartId): number => {
    const tileMatch = specs.tileVariants.find((tv) => `stud_tile_${tv.variant}` === id);
    if (tileMatch) return tileMatch.count;
    if (id === 'dovetail_edge_rail') return specs.totalRailSegments;
    if (id === 'dovetail_edge_rail_quad') return Math.ceil(specs.totalRailSegments / 4);
    if (id === 'dovetail_corner_cap') return specs.totalCornerCaps;
    if (id === 'box_rigid_body' || id === 'box_tpu_insert') return specs.totalBoxCount;
    if (id === 'shelf_dovetail_rail') return specs.totalShelfDovetailSegments;
    if (id === 'shelf_dovetail_rail_quad') return Math.ceil(specs.totalShelfDovetailSegments / 4);
    if (id === 'shelf_bracket') return specs.totalShelfBrackets;
    if (id.startsWith('test_')) return 1;
    return 2;
  };

  const triggerExport = async (partId: PartId, format: 'stl' | 'step' | '3mf') => {
    const key = `${partId}:${format}`;
    setBusyKey(key);
    try {
      await onExportPart(partId, format);
    } finally {
      setBusyKey(null);
    }
  };

  const triggerZip = async () => {
    setBusyKey('ALL_ZIP');
    try {
      await onExportAllZip();
    } finally {
      setBusyKey(null);
    }
  };

  const isP3C = config.printerProfile === 'bambu-p3c';
  const downloadSlicerJson = () => {
    const blob = new Blob([JSON.stringify({ specs, printPlan }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isP3C
      ? 'bambu_p3c_box_optimization_profile.json'
      : 'snapmaker_u1_box_optimization_profile.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderPartCard = (id: PartId) => {
    const m = meshes[id];
    const info = PART_DESCRIPTIONS[id];
    const dims = m
      ? [
          m.bbox.xMax - m.bbox.xMin,
          m.bbox.yMax - m.bbox.yMin,
          m.bbox.zMax - m.bbox.zMin,
        ]
      : null;
    const fitsBed = dims
      ? dims[0] <= specs.printer.bedXMm &&
        dims[1] <= specs.printer.bedYMm &&
        dims[2] <= specs.printer.bedZMm
      : true;
    const isMultiMat3mf =
      id === 'box_rigid_body' ||
      id === 'test_box_clutch_rigid' ||
      ((id === 'box_tpu_insert' || id === 'test_box_clutch_tpu') && config.clipMountMode === 'printed-in');

    return (
      <div key={id} className="part-card">
        <div className="part-card-top">
          <div>
            <div className="part-title-row">
              <strong>{info.name}</strong>
              <span className="qty-chip">×{qtyFor(id)}</span>
            </div>
            <p className="part-role">{info.role}</p>
          </div>
          <span className={`fit-badge ${fitsBed ? 'ok' : 'warn'}`}>
            {fitsBed ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
            {fitsBed ? `${specs.printer.shortName} Fit` : `>${specs.printer.bedXMm} mm`}
          </span>
        </div>

        {m && dims && (
          <div className="part-metrics">
            <span>{dims[0].toFixed(1)} × {dims[1].toFixed(1)} × {dims[2].toFixed(1)} mm</span>
            <span>{(m.volumeMm3 / 1000).toFixed(1)} cm³ solid</span>
          </div>
        )}

        <div className="part-export-btns">
          <button
            type="button"
            disabled={!!busyKey}
            onClick={() => triggerExport(id, 'stl')}
          >
            <Download size={12} /> {busyKey === `${id}:stl` ? '...' : 'STL'}
          </button>
          <button
            type="button"
            disabled={!!busyKey}
            onClick={() => triggerExport(id, 'step')}
          >
            <Download size={12} /> {busyKey === `${id}:step` ? '...' : 'STEP'}
          </button>
          <button
            type="button"
            className={isMultiMat3mf || id === 'box_tpu_insert' || id === 'test_box_clutch_tpu' ? 'accent-btn' : ''}
            disabled={!!busyKey}
            onClick={() => triggerExport(id, '3mf')}
          >
            <Layers size={12} />
            {busyKey === `${id}:3mf` ? '...' : isMultiMat3mf ? 'Multi-Mat 3MF' : '3MF'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="panel-scroll">
      <div className="export-hero-card">
        <div>
          <h3>Complete brepjs CAD & Print Bundle</h3>
          <p>
            All {activeIds.length} parametric B-Rep models in Z-up print-bed orientation (STEP, binary STL,
            combined T1+T2 multi-material .3MF, and {specs.printer.name} slicer config).
          </p>
        </div>
        <button
          type="button"
          className="primary-action-btn"
          disabled={busyKey === 'ALL_ZIP'}
          onClick={triggerZip}
        >
          <FileArchive size={16} />
          <span>{busyKey === 'ALL_ZIP' ? 'Generating .ZIP...' : 'Download Full CAD Kit (.zip)'}</span>
        </button>
      </div>

      {/* Minimal Pre-Print Fit Calibration Test Kit */}
      <section className="cfg-section">
        <div className="section-head-inline">
          <h3>Pre-Print Fit Calibration Kit (Print First)</h3>
          <button type="button" className="ghost-link-btn" onClick={() => onViewOnU1Bed('test-kit')}>
            Preview Fit Test Kit on {specs.printer.shortName} Bed →
          </button>
        </div>
        <p className="field-sub-note" style={{ marginBottom: 8 }}>
          Print these minimal calibration coupons (~37 g total) before committing full tiles & boxes: dial LEGO stud interference (-0.04..+0.04 mm) & box-to-rail dovetail clutch.
        </p>
        <div className="parts-list">{testIds.map(renderPartCard)}</div>
      </section>

      {/* Emitted Production B-Rep Models */}
      <section className="cfg-section">
        <div className="section-head-inline">
          <h3>Emitted Exact B-Rep Models</h3>
          <button type="button" className="ghost-link-btn" onClick={() => onViewOnU1Bed()}>
            Preview on {specs.printer.shortName} Bed →
          </button>
        </div>

        <div className="parts-list">{prodIds.map(renderPartCard)}</div>
      </section>

      {/* Explicit Printer Box Printing, Support & Path Optimization Strategy */}
      <section className="cfg-section">
        <div className="section-head-inline">
          <h3>
            <Sparkles size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {specs.printer.name} Box Print & Path Optimization Plan
          </h3>
          <button type="button" className="ghost-link-btn" onClick={downloadSlicerJson}>
            Export Profile JSON
          </button>
        </div>

        <div className="opt-card">
          <h4>
            {isP3C ? '5-Tool Swaptek Assignment' : '4-Toolhead Assignment'} ({printPlan.boxesPerPlate}× Boxes / Bed)
          </h4>
          <ul className="opt-list">
            <li><strong>T1:</strong> {printPlan.toolheadSetup.T1}</li>
            <li><strong>T2:</strong> {printPlan.toolheadSetup.T2}</li>
            <li><strong>T3:</strong> {printPlan.toolheadSetup.T3}</li>
            <li><strong>T4:</strong> {printPlan.toolheadSetup.T4}</li>
            {printPlan.toolheadSetup.T5 && <li><strong>T5:</strong> {printPlan.toolheadSetup.T5}</li>}
          </ul>
        </div>

        <div className="opt-card">
          <h4>Zero-Support Upside-Down Strategy ({printPlan.supportStrategy.supportGramsPerBox.toFixed(1)} g/box)</h4>
          <ul className="opt-list">
            <li><strong>Placement:</strong> {printPlan.supportStrategy.placement}</li>
            <li><strong>Interiors:</strong> {printPlan.supportStrategy.interiorSupports}</li>
            <li><strong>Breakaway Interface:</strong> {printPlan.supportStrategy.interfaceMaterial}</li>
            <li><strong>Interface Z-Gap & Pattern:</strong> {printPlan.supportStrategy.topZDistanceMm.toFixed(1)} mm Z-gap • {printPlan.supportStrategy.interfacePattern}</li>
          </ul>
        </div>

        <div className="opt-card">
          <h4>Toolpath & Multi-Material Optimization</h4>
          <ul className="opt-list">
            {printPlan.pathOptimization.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="tpu-params-strip">
            <span>T2 Nozzle: {printPlan.tpuExtruderSettings.nozzleTempC}°C</span>
            <span>Speed Cap: {printPlan.tpuExtruderSettings.maxPrintSpeedMmS} mm/s</span>
            <span>Vol. Flow: {printPlan.tpuExtruderSettings.volumetricCapMm3S} mm³/s</span>
            <span>Retract: {printPlan.tpuExtruderSettings.retractionMm} mm</span>
          </div>
        </div>
      </section>
    </div>
  );
};
