import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { MaterialAndBomReport } from '../cad/bom';

interface MaterialsPanelProps {
  report: MaterialAndBomReport;
}

export const MaterialsPanel: React.FC<MaterialsPanelProps> = ({ report }) => {
  const totalSpools = report.spools.reduce((sum, s) => sum + s.spoolsNeeded, 0);
  const totalFilamentCost = report.spools.reduce((sum, s) => sum + s.subtotalUsd, 0);
  const isP3C = report.printer.id === 'bambu-p3c';

  return (
    <div className="panel-scroll">
      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Filament</span>
          <strong className="kpi-val">{(report.totalFilamentGrams / 1000).toFixed(2)} kg</strong>
          <span className="kpi-sub">{report.totalFilamentGrams.toFixed(0)} g net</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">1 kg Spools</span>
          <strong className="kpi-val">{totalSpools} rolls</strong>
          <span className="kpi-sub">${totalFilamentCost.toFixed(2)} w/ bulk tier</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{report.printer.shortName} Print Time</span>
          <strong className="kpi-val">{report.totalPrintHours.toFixed(1)} hrs</strong>
          <span className="kpi-sub">{report.totalPlatesToPrint} build plates</span>
        </div>
      </div>

      <div className="field-sub-note">
        {isP3C ? (
          <>
            Calibrated for <strong>Bambu Lab P3C</strong> (Swaptek ~0.038 g/swap, zero prime tower •{' '}
            0.20 mm PLA / 0.28×0.56 mm High-Speed Boxes • FlexFeed TPU • 0.0 g Supports)
          </>
        ) : (
          <>
            Calibrated with <strong>Snapmaker Orca 2.4.2</strong> (U1 0.4 mm • 0.20 mm PLA / 0.28×0.56 mm{' '}
            High-Speed Boxes • 15% Gyroid • 0.0 g Supports)
          </>
        )}
      </div>

      {/* Stacked Visual Bar */}
      <section className="cfg-section">
        <h3>Filament Share by Spool & Color</h3>
        <div className="stacked-bar">
          {report.spools.map((sp) => {
            const pct = Math.max(4, (sp.gramsNeeded / Math.max(1, report.totalFilamentGrams)) * 100);
            return (
              <div
                key={sp.key}
                className="stacked-seg"
                style={{ width: `${pct}%`, backgroundColor: sp.swatchHex }}
                title={`${sp.shortLabel} ${sp.swatchName}: ${sp.gramsNeeded.toFixed(0)} g`}
              />
            );
          })}
        </div>

        <div className="spool-list">
          {report.spools.map((sp) => (
            <div key={sp.key} className="spool-row">
              <div className="spool-color-dot" style={{ backgroundColor: sp.swatchHex }} />
              <div className="spool-info">
                <div className="spool-name">
                  <strong>{sp.shortLabel}</strong> — {sp.swatchName}
                </div>
                <div className="spool-meta">
                  {sp.gramsNeeded.toFixed(0)} g needed • {sp.spoolsNeeded}× {sp.packLabel}
                  {sp.discountPct > 0 && <span className="discount-tag">-{sp.discountPct}% Bulk</span>}
                </div>
              </div>
              <div className="spool-cost">
                <strong>${sp.subtotalUsd.toFixed(2)}</strong>
                <a href={sp.amazonSearchUrl} target="_blank" rel="noopener noreferrer" className="mini-amz-link">
                  {sp.storeLabel} <ExternalLink size={10} />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Per-Part B-Rep Mass Table */}
      <section className="cfg-section">
        <h3>Exact brepjs B-Rep Solid Usage Per Part</h3>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Part</th>
                <th>Qty</th>
                <th>cm³/ea</th>
                <th>g/ea</th>
                <th>Total g</th>
              </tr>
            </thead>
            <tbody>
              {report.partUsages.map((u) => (
                <tr key={u.partId}>
                  <td>
                    <div className="table-part-name">
                      <span className="mini-dot" style={{ background: u.swatchHex }} />
                      {u.label}
                    </div>
                  </td>
                  <td>{u.quantity}</td>
                  <td>{u.rawVolumeCm3Each.toFixed(1)}</td>
                  <td>{u.gramsEach.toFixed(1)}</td>
                  <td><strong>{u.totalGrams.toFixed(0)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
