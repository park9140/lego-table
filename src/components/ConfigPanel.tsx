import React from 'react';
import {
  COLOR_PRESETS,
  findSwatchById,
  getSwatchesForFamily,
  type FilamentFamily,
} from '../cad/materials';
import {
  computeDerivedSpecs,
  LEGO_RADIUS_DESCRIPTIONS,
  PRINTER_PROFILES,
  type BoxDensity,
  type BoxOuterRadiusMm,
  type LegoTableConfig,
  type PlateType,
  type PrinterProfileId,
  type StudPattern,
} from '../cad/params';

interface ConfigPanelProps {
  config: LegoTableConfig;
  onChange: (patch: Partial<LegoTableConfig>) => void;
  onApplyPreset: (presetId: string) => void;
}

const SwatchRow: React.FC<{
  label: string;
  family: FilamentFamily;
  selectedId: string;
  onSelect: (id: string) => void;
}> = ({ label, family, selectedId, onSelect }) => {
  const swatches = getSwatchesForFamily(family);
  const current = swatches.find((s) => s.id === selectedId) ?? swatches[0];
  return (
    <div className="swatch-group">
      <div className="swatch-header">
        <span>{label}</span>
        <span className="swatch-active-name">{current.name}</span>
      </div>
      <div className="swatch-grid">
        {swatches.map((s) => (
          <button
            key={s.id}
            type="button"
            title={`${s.name} (${s.hex})`}
            className={`swatch-btn ${s.id === selectedId ? 'selected' : ''}`}
            style={{ backgroundColor: s.hex }}
            onClick={() => onSelect(s.id)}
          />
        ))}
      </div>
    </div>
  );
};

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
  config,
  onChange,
  onApplyPreset,
}) => {
  const specs = computeDerivedSpecs(config);
  const isP3C = config.printerProfile === 'bambu-p3c';
  const max2UpDepthMm = Math.floor((specs.printer.bedYMm - specs.printer.bedMarginFor2UpY) / 2);

  return (
    <div className="panel-scroll">
      {/* Target 3D Printer */}
      <section className="cfg-section">
        <h3>Target 3D Printer</h3>
        <div className="seg-row vertical">
          <div className="seg-control vertical">
            {(['bambu-p3c', 'snapmaker-u1'] as PrinterProfileId[]).map((pid) => {
              const p = PRINTER_PROFILES[pid];
              return (
                <button
                  key={pid}
                  type="button"
                  className={config.printerProfile === pid ? 'active' : ''}
                  onClick={() => onChange({ printerProfile: pid })}
                >
                  {p.name} ({p.bedLabel} mm • {p.toolheadCount}-Tool)
                </button>
              );
            })}
          </div>
          <span className="field-sub-note">
            {isP3C
              ? 'Swaptek ~0.038 g/swap (eliminates 27 mm prime tower) • Bambu mix-and-match refill tiers • FlexFeed 85A–95A TPU • 110°C bed + HEPA'
              : '270³ mm PEI bed • 4-toolhead CoreXY w/ 27 mm short prime tower • Snapmaker RFID bulk tiers'}
          </span>
        </div>
      </section>

      {/* Quick Color Presets */}
      <section className="cfg-section">
        <h3>Quick Material Palettes</h3>
        <div className="preset-grid">
          {COLOR_PRESETS.map((p) => {
            const active =
              config.studTileColorId === p.studTileColorId &&
              config.boxRigidColorId === p.boxRigidColorId &&
              config.boxTpuColorId === p.boxTpuColorId;
            return (
              <button
                key={p.id}
                type="button"
                className={`preset-card ${active ? 'active' : ''}`}
                onClick={() => onApplyPreset(p.id)}
              >
                <div className="preset-dots">
                  <span style={{ background: findSwatchById(p.studTileColorId)?.hex ?? '#485259' }} />
                  <span style={{ background: findSwatchById(p.boxRigidColorId)?.hex ?? '#FB7E1B' }} />
                  <span style={{ background: findSwatchById(p.boxTpuColorId)?.hex ?? '#F5CE00' }} />
                  <span style={{ background: p.platePaletteHex[0] }} />
                </div>
                <div>
                  <div className="preset-name">{p.name}</div>
                  <div className="preset-desc">{p.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Table & Plywood Grid */}
      <section className="cfg-section">
        <h3>Tabletop & Plate Grid</h3>
        <div className="seg-row">
          <span className="field-label">LEGO Plate Size</span>
          <div className="seg-control">
            {(['16x16', '32x32'] as PlateType[]).map((pt) => (
              <button
                key={pt}
                type="button"
                className={config.plateType === pt ? 'active' : ''}
                onClick={() => onChange({ plateType: pt })}
              >
                {pt} ({pt === '16x16' ? '5"×5"' : '10"×10"'})
              </button>
            ))}
          </div>
        </div>

        <label className="slider-field">
          <div className="slider-head">
            <span>Grid Width (Plates X)</span>
            <strong>{config.gridPlatesX} plates ({specs.tableWidthMm.toFixed(0)} mm / {specs.tableWidthIn.toFixed(1)}")</strong>
          </div>
          <input
            type="range"
            min={2}
            max={12}
            step={1}
            value={config.gridPlatesX}
            onChange={(e) => onChange({ gridPlatesX: parseInt(e.target.value, 10) })}
          />
        </label>

        <label className="slider-field">
          <div className="slider-head">
            <span>Grid Depth (Plates Y)</span>
            <strong>{config.gridPlatesY} plates ({specs.tableDepthMm.toFixed(0)} mm / {specs.tableDepthIn.toFixed(1)}")</strong>
          </div>
          <input
            type="range"
            min={2}
            max={12}
            step={1}
            value={config.gridPlatesY}
            onChange={(e) => onChange({ gridPlatesY: parseInt(e.target.value, 10) })}
          />
        </label>

        <div className="seg-row">
          <span className="field-label">Plywood Thickness</span>
          <div className="seg-control">
            {[
              { label: '1/2"', val: 12.7 },
              { label: '5/8"', val: 15.88 },
              { label: '3/4"', val: 19.05 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={Math.abs(config.plywoodThicknessMm - opt.val) < 0.2 ? 'active' : ''}
                onClick={() => onChange({ plywoodThicknessMm: opt.val })}
              >
                {opt.label} ({opt.val} mm)
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-row">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.includeTableLegs}
              onChange={(e) => onChange({ includeTableLegs: e.target.checked })}
            />
            <span>Include 4× Steel Table Legs</span>
          </label>
          {config.includeTableLegs && (
            <div className="seg-control compact">
              {[
                { label: '20" Kids', val: 508 },
                { label: '28" Desk', val: 711 },
              ].map((l) => (
                <button
                  key={l.label}
                  type="button"
                  className={config.tableLegHeightMm === l.val ? 'active' : ''}
                  onClick={() => onChange({ tableLegHeightMm: l.val })}
                >
                  {l.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Stud Grid & Fasteners */}
      <section className="cfg-section">
        <h3>Stud Distribution & Tile Fit</h3>
        <div className="seg-row vertical">
          <span className="field-label">Stud Spacing Pattern</span>
          <div className="seg-control vertical">
            {(
              [
                { id: 'min3x3', label: 'Min 3×3 / Plate (9 studs/plate, 5–6 pip spacing)' },
                { id: 'every4', label: 'Every 4 Pips (32 mm grid — 16 studs/plate)' },
                { id: 'every8', label: 'Strict Every 8 Pips (64 mm — 4 studs/16×16 plate)' },
              ] as Array<{ id: StudPattern; label: string }>
            ).map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={config.studPattern === sp.id ? 'active' : ''}
                onClick={() => onChange({ studPattern: sp.id })}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        <label className="slider-field">
          <div className="slider-head">
            <span>Printed Stud Diameter (Clutch Tuning — see 5-Step Stud Strip)</span>
            <strong>Ø {config.studDiameterMm.toFixed(2)} mm</strong>
          </div>
          <input
            type="range"
            min={4.74}
            max={4.92}
            step={0.02}
            value={config.studDiameterMm}
            onChange={(e) => onChange({ studDiameterMm: parseFloat(e.target.value) })}
          />
          <span className="field-sub-note">
            Print Test 1 (5-step Stud Interference Strip: -0.04..+0.04 mm) to dial exact LEGO plate grip before full tiles.
          </span>
        </label>

        <label className="slider-field">
          <div className="slider-head">
            <span>Tile Base Thickness (#6 Countersink Seat)</span>
            <strong>{config.tileThicknessMm.toFixed(1)} mm</strong>
          </div>
          <input
            type="range"
            min={3.2}
            max={4.2}
            step={0.1}
            value={config.tileThicknessMm}
            onChange={(e) => onChange({ tileThicknessMm: parseFloat(e.target.value) })}
          />
        </label>
      </section>

      {/* Detachable Multi-Material Pinwheel Boxes */}
      <section className="cfg-section">
        <h3>Detachable Boxes (Uniform Corner-Wrap Border)</h3>
        <div className="seg-row">
          <span className="field-label">Border Box Density</span>
          <div className="seg-control">
            {(
              [
                { id: 'standard', label: 'Standard (Wide)' },
                { id: 'compact', label: 'Compact (Many)' },
              ] as Array<{ id: BoxDensity; label: string }>
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                className={config.boxDensity === d.id ? 'active' : ''}
                onClick={() => onChange({ boxDensity: d.id })}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="seg-row vertical">
          <span className="field-label">Outer Corner Rounding & Scallop (≥ 1/2" LEGO Scale)</span>
          <div className="seg-control">
            {([16, 24, 32] as BoxOuterRadiusMm[]).map((r) => (
              <button
                key={r}
                type="button"
                className={config.boxOuterRadiusMm === r ? 'active' : ''}
                onClick={() => onChange({ boxOuterRadiusMm: r })}
              >
                R{r} mm ({r / 8}-Stud / {(r / 25.4).toFixed(2)}")
              </button>
            ))}
          </div>
          <span className="field-sub-note">{LEGO_RADIUS_DESCRIPTIONS[specs.effectiveOuterRadiusMm as BoxOuterRadiusMm] ?? `Radius ${specs.effectiveOuterRadiusMm.toFixed(1)} mm (${(specs.effectiveOuterRadiusMm / 25.4).toFixed(2)}")`}</span>
        </div>

        <div className="pinwheel-summary-box">
          <span>
            <strong>{specs.tableBoxCount} identical boxes</strong> ({specs.pinwheel.boxesPerSideX}×{specs.pinwheel.boxesPerSideY} pinwheel):{' '}
            <strong>{specs.boxWidthMm.toFixed(1)} × {specs.boxTotalDepthMm.toFixed(1)} mm</strong>
          </span>
          <span>
            Corner support: <strong>{specs.pinwheel.cornerSupportPct.toFixed(0)}%</strong> on rail (
            {(100 - specs.pinwheel.cornerSupportPct).toFixed(0)}% overhang
            {specs.pinwheel.cornerClipMm >= 1 ? ` • ${specs.pinwheel.cornerClipMm.toFixed(0)} mm clipped corner` : ''}) • Outer border:{' '}
            <strong>{(specs.pinwheel.outerTableBorderWidthMm / 25.4).toFixed(1)}" × {(specs.pinwheel.outerTableBorderDepthMm / 25.4).toFixed(1)}"</strong>
          </span>
        </div>

        <div className="seg-row vertical">
          <span className="field-label">Rigid Shell Material</span>
          <div className="seg-control">
            <button
              type="button"
              className={config.boxRigidMaterial === 'PETG_HF' ? 'active' : ''}
              onClick={() =>
                onChange({
                  boxRigidMaterial: 'PETG_HF',
                  boxRigidColorId: 'petg-orange',
                })
              }
            >
              PETG HF
            </button>
            <button
              type="button"
              className={config.boxRigidMaterial === 'PLA_SNAPSPEED' ? 'active' : ''}
              onClick={() =>
                onChange({
                  boxRigidMaterial: 'PLA_SNAPSPEED',
                  boxRigidColorId: 'pla-red',
                })
              }
            >
              {isP3C ? 'PLA Basic' : 'SnapSpeed PLA'}
            </button>
            <button
              type="button"
              className={config.boxRigidMaterial === 'ASA' ? 'active' : ''}
              onClick={() =>
                onChange({
                  boxRigidMaterial: 'ASA',
                  boxRigidColorId: 'asa-orange',
                })
              }
            >
              ASA (High-Temp)
            </button>
          </div>
        </div>

        <div className="seg-row vertical">
          <span className="field-label">TPU Latch Shore Hardness</span>
          <div className="seg-control">
            <button
              type="button"
              className={config.boxTpuMaterial === 'TPU_95A_HF' ? 'active' : ''}
              onClick={() =>
                onChange({
                  boxTpuMaterial: 'TPU_95A_HF',
                  boxTpuColorId: 'tpu-yellow',
                })
              }
            >
              TPU 95A HF (Standard)
            </button>
            <button
              type="button"
              className={config.boxTpuMaterial === 'TPU_85A' ? 'active' : ''}
              onClick={() =>
                onChange({
                  boxTpuMaterial: 'TPU_85A',
                  boxTpuColorId: 'tpu85-yellow',
                })
              }
            >
              TPU 85A (Softer FlexFeed)
            </button>
          </div>
        </div>

        <div className="seg-row">
          <span className="field-label">TPU Dovetail Clip</span>
          <div className="seg-control">
            <button
              type="button"
              className={config.clipMountMode === 'printed-in' ? 'active' : ''}
              onClick={() => onChange({ clipMountMode: 'printed-in' })}
            >
              Printed-In ({specs.printer.shortName} Multi-Tool)
            </button>
            <button
              type="button"
              className={config.clipMountMode === 'slide-in' ? 'active' : ''}
              onClick={() => onChange({ clipMountMode: 'slide-in' })}
            >
              Slide-In (T-Slot)
            </button>
          </div>
        </div>

        <label className="slider-field">
          <div className="slider-head">
            <span>Upper Dovetail Hook Clearance (Box-Rail Clutch)</span>
            <strong>{config.railClutchClearanceMm.toFixed(2)} mm</strong>
          </div>
          <input
            type="range"
            min={0.10}
            max={0.45}
            step={0.05}
            value={config.railClutchClearanceMm}
            onChange={(e) => onChange({ railClutchClearanceMm: parseFloat(e.target.value) })}
          />
        </label>

        <label className="slider-field">
          <div className="slider-head">
            <span>TPU Bow-Arch Detent Preload (Push-Down Lock)</span>
            <strong>{config.tpuSnapPreloadMm.toFixed(2)} mm</strong>
          </div>
          <input
            type="range"
            min={0.15}
            max={0.55}
            step={0.05}
            value={config.tpuSnapPreloadMm}
            onChange={(e) => onChange({ tpuSnapPreloadMm: parseFloat(e.target.value) })}
          />
        </label>

        <label className="slider-field">
          <div className="slider-head">
            <span>Border Radial Depth (4-up ≤ 53 mm, 2-up ≤ {max2UpDepthMm} mm)</span>
            <strong>{specs.boxTotalDepthMm.toFixed(1)} mm ({(specs.boxTotalDepthMm / 8).toFixed(1)} studs)</strong>
          </div>
          <input
            type="range"
            min={51}
            max={120}
            step={1}
            value={config.boxDepthMm}
            onChange={(e) => onChange({ boxDepthMm: parseInt(e.target.value, 10) })}
          />
        </label>

        <label className="slider-field">
          <div className="slider-head">
            <span>Box Height</span>
            <strong>{config.boxHeightMm} mm</strong>
          </div>
          <input
            type="range"
            min={55}
            max={130}
            step={5}
            value={config.boxHeightMm}
            onChange={(e) => onChange({ boxHeightMm: parseInt(e.target.value, 10) })}
          />
        </label>

        <div className="seg-row vertical">
          <span className="field-label">Box Shell Wall Thickness (Arachne Lines)</span>
          <div className="seg-control">
            {[
              { val: 1.26, label: '1.26 mm (3-Wall Light)' },
              { val: 1.68, label: '1.68 mm (4-Wall Optimal)' },
              { val: 2.1, label: '2.10 mm (5-Wall Heavy)' },
              { val: 2.52, label: '2.52 mm (6-Wall Rigid)' },
            ].map((wOpt) => (
              <button
                key={wOpt.val}
                type="button"
                className={Math.abs(config.boxWallMm - wOpt.val) < 0.05 ? 'active' : ''}
                onClick={() => onChange({ boxWallMm: wOpt.val })}
              >
                {wOpt.label}
              </button>
            ))}
          </div>
          <span className="field-sub-note">
            0.28 mm × 0.56 mm high-speed upside-down conformal ≤ 45° bottom (0.0 g supports — thinner shell slashes filament &amp; time)
          </span>
        </div>

        <label className="slider-field">
          <div className="slider-head">
            <span>Conformal Curved Bottom (≤ 45° Support-Free)</span>
            <strong>R{config.boxBottomScoopRadiusMm} mm ({(config.boxBottomScoopRadiusMm / 8).toFixed(2)} studs)</strong>
          </div>
          <input
            type="range"
            min={8}
            max={26}
            step={2}
            value={config.boxBottomScoopRadiusMm}
            onChange={(e) => onChange({ boxBottomScoopRadiusMm: parseInt(e.target.value, 10) })}
          />
        </label>

        <div className="toggle-row">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.boxCornerFins}
              onChange={(e) => onChange({ boxCornerFins: e.target.checked })}
            />
            <span>4× Bottom Corner Anti-Tip Fins (~1.8 g/box, 0° support-free)</span>
          </label>
        </div>

        <div className="seg-row vertical">
          <span className="field-label">Dust-Sifting Mesh Pattern (&lt; Ø3.18 mm LEGO bar, 0 supports)</span>
          <div className="seg-control">
            {(
              [
                { id: 'brick-slots', label: 'Brick Slots (-60% Time)' },
                { id: 'long-slits', label: 'Long Slits (Fastest)' },
                { id: 'diamonds', label: 'Diamonds' },
                { id: 'none', label: 'Solid' },
              ] as const
            ).map((mOpt) => {
              const active = (config.boxBottomMesh ? config.boxMeshPattern : 'none') === mOpt.id;
              return (
                <button
                  key={mOpt.id}
                  type="button"
                  className={active ? 'active' : ''}
                  onClick={() =>
                    onChange({
                      boxMeshPattern: mOpt.id,
                      boxBottomMesh: mOpt.id !== 'none',
                    })
                  }
                >
                  {mOpt.label}
                </button>
              );
            })}
          </div>
          <span className="field-sub-note">
            45° chamfered horizontal slots cut retractions by ~85% across the full curved bottom &amp; walls to 1/4&quot; below latch
          </span>
        </div>

        <label className="slider-field">
          <div className="slider-head">
            <span>Interior Dividers</span>
            <strong>{config.boxDividers} ({config.boxDividers + 1} compartments)</strong>
          </div>
          <input
            type="range"
            min={0}
            max={3}
            step={1}
            value={config.boxDividers}
            onChange={(e) => onChange({ boxDividers: parseInt(e.target.value, 10) })}
          />
        </label>
      </section>

      {/* 1x2 Wood Storage Shelf */}
      <section className="cfg-section">
        <h3>1×2 Wood Storage Shelf</h3>
        <div className="seg-row">
          <span className="field-label">Shelf Style</span>
          <div className="seg-control">
            <button
              type="button"
              className={config.shelfStyle === 'wall-mount' ? 'active' : ''}
              onClick={() => onChange({ shelfStyle: 'wall-mount' })}
            >
              Wall-Mount 1×2
            </button>
            <button
              type="button"
              className={config.shelfStyle === 'freestanding' ? 'active' : ''}
              onClick={() => onChange({ shelfStyle: 'freestanding' })}
            >
              Freestanding A-Frame
            </button>
          </div>
        </div>

        <label className="slider-field">
          <div className="slider-head">
            <span>Shelf Tiers</span>
            <strong>{config.shelfTiers} tiers ({specs.shelfHeightMm.toFixed(0)} mm tall)</strong>
          </div>
          <input
            type="range"
            min={2}
            max={6}
            step={1}
            value={config.shelfTiers}
            onChange={(e) => onChange({ shelfTiers: parseInt(e.target.value, 10) })}
          />
        </label>

        <label className="slider-field">
          <div className="slider-head">
            <span>Reserve Boxes Per Tier ({specs.shelfBoxCount} total)</span>
            <strong>{config.shelfBoxesPerTier} boxes</strong>
          </div>
          <input
            type="range"
            min={2}
            max={4}
            step={1}
            value={config.shelfBoxesPerTier}
            onChange={(e) => onChange({ shelfBoxesPerTier: parseInt(e.target.value, 10) })}
          />
        </label>
      </section>

      {/* Filament Color Swatches */}
      <section className="cfg-section">
        <h3>{isP3C ? 'Bambu Lab Color Swatches' : 'Snapmaker Color Swatches'}</h3>
        <SwatchRow
          label={`Stud-Grid Tiles (${isP3C ? 'PLA Basic' : 'SnapSpeed PLA'})`}
          family="PLA_SNAPSPEED"
          selectedId={config.studTileColorId}
          onSelect={(id) => onChange({ studTileColorId: id })}
        />
        <SwatchRow
          label={`Edge Rails & Corner Caps (${isP3C ? 'PLA Basic' : 'SnapSpeed PLA'})`}
          family="PLA_SNAPSPEED"
          selectedId={config.railColorId}
          onSelect={(id) => onChange({ railColorId: id })}
        />
        <SwatchRow
          label={`Box Rigid Shell (${
            config.boxRigidMaterial === 'ASA'
              ? 'ASA'
              : config.boxRigidMaterial === 'PETG_HF'
                ? 'PETG HF'
                : isP3C
                  ? 'PLA Basic'
                  : 'SnapSpeed PLA'
          })`}
          family={config.boxRigidMaterial}
          selectedId={config.boxRigidColorId}
          onSelect={(id) => onChange({ boxRigidColorId: id })}
        />
        <SwatchRow
          label={`Box Compliant Latch (${config.boxTpuMaterial === 'TPU_85A' ? 'TPU 85A Soft' : 'TPU 95A HF'})`}
          family={config.boxTpuMaterial}
          selectedId={config.boxTpuColorId}
          onSelect={(id) => onChange({ boxTpuColorId: id })}
        />
        <SwatchRow
          label={`1×2 Shelf Brackets & Dovetails (${isP3C ? 'PLA Basic' : 'SnapSpeed PLA'})`}
          family="PLA_SNAPSPEED"
          selectedId={config.shelfPartColorId}
          onSelect={(id) => onChange({ shelfPartColorId: id })}
        />
      </section>
    </div>
  );
};
