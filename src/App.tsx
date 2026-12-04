import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Maximize2,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  ShoppingBag,
  Sliders,
  X,
} from 'lucide-react';
import prebuiltDefaultMeshesUrl from './assets/prebuilt-default-meshes.bfm?url';
import { computeMaterialAndBomReport } from './cad/bom';
import { cadClient, type SerializedPartMesh } from './cad/cadClient';
import { COLOR_PRESETS } from './cad/materials';
import { computeDerivedSpecs, DEFAULT_CONFIG, type LegoTableConfig } from './cad/params';
import type { PartId } from './cad/parts';
import {
  DEFAULT_GEOMETRY_FINGERPRINT,
  geometryFingerprint,
  loadPrebuiltDefaultMeshes,
} from './cad/prebuiltMeshes';
import { AssemblyTimeline } from './components/AssemblyTimeline';
import { BomPanel } from './components/BomPanel';
import { ConfigPanel } from './components/ConfigPanel';
import { MaterialsPanel } from './components/MaterialsPanel';
import { ModelsPrintPanel } from './components/ModelsPrintPanel';
import { LegoTableViewport } from './scene/LegoTableViewport';
import type { LayerVisibility, U1BedJob, ViewMode } from './scene/sceneBuilder';

type RightTab = 'configure' | 'models' | 'materials' | 'bom';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const App: React.FC = () => {
  const [config, setConfig] = useState<LegoTableConfig>(DEFAULT_CONFIG);
  const [activeTab, setActiveTab] = useState<RightTab>('configure');
  const [meshes, setMeshes] = useState<Partial<Record<PartId, SerializedPartMesh>>>({});
  const [isBuildingCad, setIsBuildingCad] = useState<boolean>(true);
  const [buildStatusText, setBuildStatusText] = useState<string>('Loading prebuilt B-Rep meshes...');
  const [cadError, setCadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('full');
  const [u1Job, setU1Job] = useState<U1BedJob>('boxes');
  const [flexSnapTest, setFlexSnapTest] = useState<number>(0.65);
  const [explodeFactor, setExplodeFactor] = useState<number>(0);

  const [timelineProgress, setTimelineProgress] = useState<number>(8);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1);

  const [visibility, setVisibility] = useState<LayerVisibility>({
    plywood: true,
    tiles: true,
    screws: true,
    rails: true,
    plates: true,
    boxes: true,
    shelf: true,
    edges: true,
  });

  const [priceOverrides, setPriceOverrides] = useState<Record<string, number>>({});

  // Collapsible UI state — starts clean/collapsed on mobile viewports so the 3D model is unobstructed
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 900 : true
  );
  const [timelineOpen, setTimelineOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 900 : true
  );
  const [layersOpen, setLayersOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 900 : true
  );
  const [focusModelMode, setFocusModelMode] = useState<boolean>(false);

  const specs = useMemo(() => computeDerivedSpecs(config), [config]);
  const bomReport = useMemo(
    () => computeMaterialAndBomReport(config, meshes, priceOverrides),
    [config, meshes, priceOverrides]
  );

  // Load prebuilt default B-Rep meshes immediately; only boot OCCT Web Worker if parameters change
  const geoSig = useMemo(() => geometryFingerprint(config), [config]);
  const latestReqSigRef = useRef<string>('');
  const prebuiltCacheRef = useRef<Partial<Record<PartId, SerializedPartMesh>> | null>(null);

  useEffect(() => {
    latestReqSigRef.current = geoSig;
    let cancelled = false;

    const runLiveOcctBuild = async () => {
      setIsBuildingCad(true);
      setCadError(null);
      setBuildStatusText('Loading OCCT kernel & rebuilding B-Rep...');
      try {
        const res = await cadClient.buildAll(config, (completed, total, currentPart) => {
          if (!cancelled && latestReqSigRef.current === geoSig) {
            setBuildStatusText(`B-Rep ${completed + 1}/${total}: ${currentPart}`);
          }
        });
        if (!cancelled && latestReqSigRef.current === geoSig) {
          setMeshes(res.parts);
          setIsBuildingCad(false);
          setBuildStatusText(`Built in ${(res.elapsedMs / 1000).toFixed(2)}s`);
        }
      } catch (err) {
        if (!cancelled && latestReqSigRef.current === geoSig) {
          setIsBuildingCad(false);
          setCadError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    if (geoSig === DEFAULT_GEOMETRY_FINGERPRINT) {
      if (prebuiltCacheRef.current) {
        setMeshes(prebuiltCacheRef.current);
        setCadError(null);
        setIsBuildingCad(false);
        setBuildStatusText('Prebuilt B-Rep ready');
        return;
      }

      setIsBuildingCad(true);
      setCadError(null);
      setBuildStatusText('Loading prebuilt B-Rep meshes...');
      void loadPrebuiltDefaultMeshes(prebuiltDefaultMeshesUrl, geoSig).then((prebuilt) => {
        if (cancelled || latestReqSigRef.current !== geoSig) return;
        if (prebuilt) {
          prebuiltCacheRef.current = prebuilt;
          setMeshes(prebuilt);
          setIsBuildingCad(false);
          setBuildStatusText('Prebuilt B-Rep ready');
        } else {
          void runLiveOcctBuild();
        }
      });

      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(() => {
      void runLiveOcctBuild();
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [geoSig]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smooth 60fps Assembly Timeline playback loop
  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setTimelineProgress((prev) => {
        const next = prev + dt * 0.72 * playSpeed;
        if (next >= 8) {
          setIsPlaying(false);
          return 8;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playSpeed]);

  const handlePatchConfig = useCallback((patch: Partial<LegoTableConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleApplyPreset = useCallback((presetId: string) => {
    const preset = COLOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      studTileColorId: preset.studTileColorId,
      railColorId: preset.railColorId,
      boxRigidColorId: preset.boxRigidColorId,
      boxTpuColorId: preset.boxTpuColorId,
      shelfPartColorId: preset.shelfPartColorId,
      boxRigidMaterial: preset.boxRigidMaterial,
      platePaletteHex: preset.platePaletteHex,
    }));
  }, []);

  const handleToggleLayer = useCallback((k: keyof LayerVisibility) => {
    setVisibility((prev) => ({ ...prev, [k]: !prev[k] }));
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && timelineProgress >= 7.98) {
        setTimelineProgress(0);
      }
      return !prev;
    });
  }, [timelineProgress]);

  const handleExportPart = useCallback(
    async (partId: PartId, format: 'stl' | 'step' | '3mf') => {
      setIsBuildingCad(true);
      setBuildStatusText(`Initializing OCCT & exporting ${partId}.${format}...`);
      try {
        const { blob, filename } = await cadClient.exportPart(config, partId, format);
        downloadBlob(blob, filename);
      } finally {
        setIsBuildingCad(false);
      }
    },
    [config]
  );

  const handleExportAllZip = useCallback(async () => {
    setIsBuildingCad(true);
    setBuildStatusText('Initializing OCCT & packaging STL / STEP / 3MF ZIP...');
    try {
      const { blob, filename } = await cadClient.exportAllZip(config, (c, t, part) => {
        setBuildStatusText(`Exporting ${c + 1}/${t}: ${part}`);
      });
      downloadBlob(blob, filename);
    } finally {
      setIsBuildingCad(false);
    }
  }, [config]);

  return (
    <div className="app-shell">
      {/* Top Engineering Header */}
      {!focusModelMode && (
        <header className="studio-header">
          <div className="header-top-row">
            <div className="brand-block">
              <div className="brand-logo">
                <Box size={18} />
              </div>
              <div className="brand-text-wrap">
                <h1>BrickForge CAD Studio</h1>
                <span className="brand-sub">
                  brepjs OCCT • {config.gridPlatesX}×{config.gridPlatesY} ({specs.totalPlates}× {config.plateType}) •{' '}
                  {specs.tableWidthMm.toFixed(0)} × {specs.tableDepthMm.toFixed(0)} mm ({specs.tableWidthIn.toFixed(1)}" × {specs.tableDepthIn.toFixed(1)}")
                </span>
              </div>
            </div>

            <div className="header-panel-actions">
              <button
                type="button"
                className="header-action-btn"
                onClick={() => setFocusModelMode(true)}
                title="Collapse All UI for Unobstructed 3D View"
                aria-label="Focus 3D Model"
              >
                <Maximize2 size={14} />
                <span>Focus 3D</span>
              </button>
              <button
                type="button"
                className={`header-action-btn ${inspectorOpen ? 'active' : ''}`}
                onClick={() => setInspectorOpen((prev) => !prev)}
                title={inspectorOpen ? 'Collapse Side Panel' : 'Open Side Panel'}
                aria-label={inspectorOpen ? 'Collapse Side Panel' : 'Open Side Panel'}
              >
                {inspectorOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
                <span>{inspectorOpen ? 'Hide Panels' : 'Panels'}</span>
              </button>
            </div>
          </div>

          <div className="status-badges">
            <span className={`eng-pill ${specs.allPartsFitU1Bed ? 'ok' : 'warn'}`}>
              {specs.allPartsFitU1Bed ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              {specs.printer.shortName} {specs.printer.bedLabel} Fit
            </span>
            <span className={`eng-pill ${specs.meetsMin3PerAxis ? 'ok' : 'warn'}`}>
              {specs.meetsMin3PerAxis ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              {specs.studsPerPlateTotal} Studs/Plate ({specs.studsPerPlateAxis}×{specs.studsPerPlateAxis})
            </span>
            <span className="eng-pill ok">
              <CheckCircle2 size={13} />
              Pinwheel Wrap ({specs.tableBoxCount}×) • R{specs.effectiveOuterRadiusMm.toFixed(0)} mm ({(specs.effectiveOuterRadiusMm / 8).toFixed(0)}-Stud)
            </span>
            <span className="eng-pill ok">
              <CheckCircle2 size={13} />
              Flush +{specs.zElevations.boxTopRim.toFixed(1)} mm • Studs +1.7 mm
            </span>
            <span className={`eng-pill ${specs.fitsSingle4x8Sheet ? 'ok' : 'warn'}`}>
              {specs.fitsSingle4x8Sheet ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              {specs.fitsSingle4x8Sheet ? 'Single 4×8 Sheet' : 'Exceeds 4×8 Sheet'}
            </span>
          </div>
        </header>
      )}

      {/* Main Split Workspace */}
      <div className={`studio-main ${!inspectorOpen || focusModelMode ? 'inspector-collapsed' : ''}`}>
        {/* Left 3D Viewport + Bottom Assembly Timeline */}
        <div className="viewport-column">
          {!focusModelMode && cadError && (
            <div className="error-banner">
              <AlertTriangle size={15} />
              <span>CAD Kernel Error: {cadError}</span>
            </div>
          )}

          {!focusModelMode && specs.warnings.length > 0 && (
            <div className="warning-banner">
              <AlertTriangle size={14} />
              <span>{specs.warnings[0]}</span>
            </div>
          )}

          <LegoTableViewport
            config={config}
            meshes={meshes}
            timelineProgress={timelineProgress}
            explodeFactor={explodeFactor}
            flexSnapTest={flexSnapTest}
            visibility={visibility}
            viewMode={viewMode}
            u1Job={u1Job}
            onChangeViewMode={setViewMode}
            onChangeU1Job={setU1Job}
            onChangeFlexSnapTest={setFlexSnapTest}
            onChangeExplodeFactor={setExplodeFactor}
            onToggleLayer={handleToggleLayer}
            isBuildingCad={isBuildingCad}
            buildStatusText={buildStatusText}
            layersOpen={layersOpen}
            onToggleLayersOpen={() => setLayersOpen((prev) => !prev)}
            focusModelMode={focusModelMode}
            onExitFocusMode={() => setFocusModelMode(false)}
          />

          {!focusModelMode && (
            <AssemblyTimeline
              config={config}
              progress={timelineProgress}
              isPlaying={isPlaying}
              speed={playSpeed}
              isOpen={timelineOpen}
              onToggleOpen={() => setTimelineOpen((prev) => !prev)}
              onChangeProgress={(v) => {
                setIsPlaying(false);
                setTimelineProgress(v);
                if (viewMode === 'cutaway' || viewMode === 'u1-bed') {
                  setViewMode('full');
                }
              }}
              onTogglePlay={() => {
                if (viewMode === 'cutaway' || viewMode === 'u1-bed') {
                  setViewMode('full');
                }
                handleTogglePlay();
              }}
              onReset={() => {
                setIsPlaying(false);
                setTimelineProgress(0);
                if (viewMode === 'cutaway' || viewMode === 'u1-bed') {
                  setViewMode('full');
                }
              }}
              onChangeSpeed={setPlaySpeed}
            />
          )}
        </div>

        {/* Mobile Bottom-Sheet Backdrop Scrim */}
        {!focusModelMode && inspectorOpen && (
          <div
            className="mobile-drawer-scrim"
            onClick={() => setInspectorOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Right Parametric Controls, Exports, Filament & Amazon BOM (Collapsible Sidebar / Mobile Bottom Sheet) */}
        {!focusModelMode && inspectorOpen && (
          <aside className="inspector-column" aria-label="Design Inspector">
            <div className="inspector-drawer-bar">
              <div className="drawer-handle-pill" />
              <span className="drawer-title">CAD Config, Exports & BOM</span>
              <button
                type="button"
                className="drawer-close-btn"
                onClick={() => setInspectorOpen(false)}
                aria-label="Close Side Panel"
              >
                <X size={15} />
                <span>Collapse</span>
              </button>
            </div>

            <nav className="inspector-tabs" role="tablist">
              {(
                [
                  { id: 'configure', label: 'Configure', icon: Sliders },
                  { id: 'models', label: 'Models & Print', icon: Printer },
                  { id: 'materials', label: 'Materials', icon: Package },
                  { id: 'bom', label: 'Amazon BOM', icon: ShoppingBag },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    <Icon size={14} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </nav>

            {activeTab === 'configure' && (
              <ConfigPanel
                config={config}
                onChange={handlePatchConfig}
                onApplyPreset={handleApplyPreset}
              />
            )}

            {activeTab === 'models' && (
              <ModelsPrintPanel
                config={config}
                meshes={meshes}
                onExportPart={handleExportPart}
                onExportAllZip={handleExportAllZip}
                onViewOnU1Bed={(job?: U1BedJob) => {
                  if (job) setU1Job(job);
                  setViewMode('u1-bed');
                  if (typeof window !== 'undefined' && window.innerWidth <= 900) {
                    setInspectorOpen(false);
                  }
                }}
              />
            )}

            {activeTab === 'materials' && <MaterialsPanel report={bomReport} />}

            {activeTab === 'bom' && (
              <BomPanel
                report={bomReport}
                priceOverrides={priceOverrides}
                onUpdatePrice={(id, p) => setPriceOverrides((prev) => ({ ...prev, [id]: p }))}
                onResetPrices={() => setPriceOverrides({})}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

export default App;
