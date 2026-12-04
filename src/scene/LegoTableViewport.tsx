import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Layers, Minimize2, X } from 'lucide-react';
import { computeDerivedSpecs, type LegoTableConfig } from '../cad/params';
import type { PartId } from '../cad/parts';
import type { SerializedPartMesh } from '../cad/cadWorker';
import {
  type AnimatedSceneRefs,
  buildGeometryBundles,
  buildWorkshopScene,
  type LayerVisibility,
  type U1BedJob,
  updateAssemblyAnimation,
  type ViewMode,
} from './sceneBuilder';

interface LegoTableViewportProps {
  config: LegoTableConfig;
  meshes: Partial<Record<PartId, SerializedPartMesh>>;
  timelineProgress: number;
  explodeFactor: number;
  flexSnapTest: number;
  visibility: LayerVisibility;
  viewMode: ViewMode;
  u1Job: U1BedJob;
  onChangeViewMode: (m: ViewMode) => void;
  onChangeU1Job: (j: U1BedJob) => void;
  onChangeFlexSnapTest: (v: number) => void;
  onChangeExplodeFactor: (v: number) => void;
  onToggleLayer: (k: keyof LayerVisibility) => void;
  isBuildingCad: boolean;
  buildStatusText: string;
  layersOpen: boolean;
  onToggleLayersOpen: () => void;
  focusModelMode: boolean;
  onExitFocusMode: () => void;
}

export const LegoTableViewport: React.FC<LegoTableViewportProps> = ({
  config,
  meshes,
  timelineProgress,
  explodeFactor,
  flexSnapTest,
  visibility,
  viewMode,
  u1Job,
  onChangeViewMode,
  onChangeU1Job,
  onChangeFlexSnapTest,
  onChangeExplodeFactor,
  onToggleLayer,
  isBuildingCad,
  buildStatusText,
  layersOpen,
  onToggleLayersOpen,
  focusModelMode,
  onExitFocusMode,
}) => {
  const [hudCardCollapsed, setHudCardCollapsed] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const refsRef = useRef<AnimatedSceneRefs | null>(null);
  const floorGridRef = useRef<THREE.GridHelper | null>(null);
  const camTargetAnim = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; active: boolean }>({
    pos: new THREE.Vector3(1150, 950, 1450),
    target: new THREE.Vector3(0, 20, -280),
    active: false,
  });

  // Store latest animation state for render loop
  const animStateRef = useRef({
    config,
    timelineProgress,
    explodeFactor,
    flexSnapTest,
    visibility,
    viewMode,
  });
  animStateRef.current = {
    config,
    timelineProgress,
    explodeFactor,
    flexSnapTest,
    visibility,
    viewMode,
  };

  // Initialize Three.js Renderer, Scene, Lights & OrbitControls once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1118');
    scene.fog = new THREE.Fog('#0c1118', 3200, 7500);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      2,
      14000
    );
    camera.position.set(1150, 950, 1450);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 5500;
    controls.minDistance = 40;
    controls.target.set(0, 20, -280);
    controls.update();
    controlsRef.current = controls;

    // Cancel auto-lerp if user interacts manually
    const stopCamAnim = () => {
      camTargetAnim.current.active = false;
    };
    controls.addEventListener('start', stopCamAnim);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(1100, 1900, 1300);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 200;
    keyLight.shadow.camera.far = 5500;
    const d = 1400;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.72);
    rimLight.position.set(-1400, 700, -1100);
    scene.add(rimLight);

    const floorGrid = new THREE.GridHelper(3600, 36, 0x334155, 0x1e293b);
    floorGrid.position.y = -240;
    scene.add(floorGrid);
    floorGridRef.current = floorGrid;

    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (camTargetAnim.current.active) {
        camera.position.lerp(camTargetAnim.current.pos, 0.12);
        controls.target.lerp(camTargetAnim.current.target, 0.12);
        if (
          camera.position.distanceTo(camTargetAnim.current.pos) < 1.5 &&
          controls.target.distanceTo(camTargetAnim.current.target) < 1.5
        ) {
          camTargetAnim.current.active = false;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      controls.removeEventListener('start', stopCamAnim);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D meshes whenever B-Rep geometry or config/u1Job changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (refsRef.current) {
      scene.remove(refsRef.current.cadRoot);
      refsRef.current.disposables.geometries.forEach((g) => g.dispose());
      refsRef.current.disposables.materials.forEach((m) => m.dispose());
      refsRef.current = null;
    }

    const bundles = buildGeometryBundles(meshes);
    const nextRefs = buildWorkshopScene(config, bundles, u1Job);
    scene.add(nextRefs.cadRoot);
    refsRef.current = nextRefs;

    const st = animStateRef.current;
    updateAssemblyAnimation(
      nextRefs,
      st.config,
      st.timelineProgress,
      st.explodeFactor,
      st.flexSnapTest,
      st.visibility,
      st.viewMode
    );
  }, [config, meshes, u1Job]);

  // Apply fast 60fps animation transforms without rebuilding meshes
  useEffect(() => {
    const refs = refsRef.current;
    if (!refs) return;
    updateAssemblyAnimation(
      refs,
      config,
      timelineProgress,
      explodeFactor,
      flexSnapTest,
      visibility,
      viewMode
    );

    if (floorGridRef.current) {
      floorGridRef.current.visible = viewMode === 'full' || viewMode === 'table' || viewMode === 'shelf';
    }
  }, [config, timelineProgress, explodeFactor, flexSnapTest, visibility, viewMode]);

  // Smooth camera transition on ViewMode switch
  useEffect(() => {
    const specs = computeDerivedSpecs(config);
    const scale = Math.max(0.75, Math.max(specs.tableWidthMm, specs.tableDepthMm) / 1024);

    if (viewMode === 'full') {
      camTargetAnim.current = {
        pos: new THREE.Vector3(1220 * scale, 960 * scale, 1520 * scale),
        target: new THREE.Vector3(0, 20, -280 * scale),
        active: true,
      };
    } else if (viewMode === 'table') {
      camTargetAnim.current = {
        pos: new THREE.Vector3(960 * scale, 820 * scale, 980 * scale),
        target: new THREE.Vector3(0, 0, 0),
        active: true,
      };
    } else if (viewMode === 'cutaway') {
      camTargetAnim.current = {
        pos: new THREE.Vector3(210, 35, -155),
        target: new THREE.Vector3(0, -32, -25),
        active: true,
      };
    } else if (viewMode === 'shelf') {
      const shelfCadY = specs.tableDepthMm * 0.5 + 460;
      const shelfThreeY = config.includeTableLegs ? -config.plywoodThicknessMm - config.tableLegHeightMm + specs.shelfHeightMm * 0.5 : specs.shelfHeightMm * 0.3;
      camTargetAnim.current = {
        pos: new THREE.Vector3(560, shelfThreeY + 120, -shelfCadY + 940),
        target: new THREE.Vector3(0, shelfThreeY, -shelfCadY),
        active: true,
      };
    } else if (viewMode === 'u1-bed') {
      camTargetAnim.current = {
        pos: new THREE.Vector3(240, 260, 310),
        target: new THREE.Vector3(0, 50, 0),
        active: true,
      };
    }
  }, [viewMode, config.gridPlatesX, config.gridPlatesY, config.plateType, config.includeTableLegs, config.tableLegHeightMm]);

  const specs = computeDerivedSpecs(config);

  return (
    <div className="viewport-shell">
      <div ref={containerRef} className="three-canvas-host" />

      {focusModelMode ? (
        <button
          type="button"
          className="exit-focus-pill"
          onClick={onExitFocusMode}
          aria-label="Show UI"
        >
          <Minimize2 size={14} />
          <span>Show UI</span>
        </button>
      ) : (
        <>
          {/* Top View Switcher */}
          <div className="viewport-top-bar">
            <div className="view-pill-group" role="tablist" aria-label="3D Viewport Modes">
              {(
                [
                  { id: 'full', label: 'Full Studio' },
                  { id: 'table', label: 'Table Focus' },
                  { id: 'cutaway', label: 'TPU Dovetail Cutaway' },
                  { id: 'shelf', label: '1×2 Storage Shelf' },
                  {
                    id: 'u1-bed',
                    label:
                      specs.printer.id === 'bambu-p3c'
                        ? 'Bambu P3C Bed (256×256×260)'
                        : 'Snapmaker U1 Bed (270³)',
                  },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`view-pill ${viewMode === v.id ? 'active' : ''}`}
                  onClick={() => onChangeViewMode(v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div className="viewport-status-chip">
              <span className={`dot ${isBuildingCad ? 'pulse' : 'ok'}`} />
              <span>{isBuildingCad ? buildStatusText : 'brepjs OCCT Ready'}</span>
            </div>
          </div>

          {/* View-Specific Floating Interactive Widgets */}
          {viewMode === 'cutaway' && (
            hudCardCollapsed ? (
              <button
                type="button"
                className="floating-hud-pill"
                onClick={() => setHudCardCollapsed(false)}
              >
                Flex-Snap Controls
              </button>
            ) : (
              <div className="floating-hud cutaway-hud">
                <div className="hud-header-row">
                  <div className="hud-title">Push-Down / Pull-Up Positive TPU Lock</div>
                  <button
                    type="button"
                    className="hud-close-btn"
                    onClick={() => setHudCardCollapsed(true)}
                    aria-label="Collapse Cutaway Controls"
                  >
                    <X size={13} />
                  </button>
                </div>
                <p className="hud-desc">
                  Steep 76° upper groove &amp; lower rigid heel lock solidly when leaning on the box, while twin 95A TPU bow-arches click +{config.tpuSnapPreloadMm.toFixed(2)} mm into the rail pocket on push-down and release on a firm pull-up.
                </p>
                <label className="hud-slider-label">
                  <span>Push-Down / Pull-Up Test: {(flexSnapTest * 100).toFixed(0)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={flexSnapTest}
                    onChange={(e) => onChangeFlexSnapTest(parseFloat(e.target.value))}
                  />
                </label>
                <div className="hud-markers">
                  <span>Hover Over Rail</span>
                  <span>Push Down (Bow-Arch Flex)</span>
                  <span>Positive Locked (Pull Up)</span>
                </div>
              </div>
            )
          )}

          {viewMode === 'u1-bed' && (
            hudCardCollapsed ? (
              <button
                type="button"
                className="floating-hud-pill"
                onClick={() => setHudCardCollapsed(false)}
              >
                {specs.printer.shortName} Bed Plates
              </button>
            ) : (
              <div className="floating-hud u1-hud">
                <div className="hud-header-row">
                  <div className="hud-title">
                    {specs.printer.name} Build Plate ({specs.printer.bedXMm} × {specs.printer.bedYMm} × {specs.printer.bedZMm} mm)
                  </div>
                  <button
                    type="button"
                    className="hud-close-btn"
                    onClick={() => setHudCardCollapsed(true)}
                    aria-label={`Collapse ${specs.printer.shortName} Bed Controls`}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="u1-job-tabs">
                  {(
                    [
                      { id: 'boxes', label: `Boxes (${specs.boxesPerU1Plate}× Upside-Down, 0 Supports)` },
                      { id: 'tile', label: 'Stud Tile (256²)' },
                      { id: 'rails', label: 'Edge Rails (4-Pack Vertical)' },
                      { id: 'shelf', label: 'Shelf Parts' },
                      { id: 'jigs', label: 'Caps & Jigs' },
                      { id: 'test-kit', label: 'Fit Test Kit (Stud + Clutch)' },
                    ] as const
                  ).map((job) => (
                    <button
                      key={job.id}
                      type="button"
                      className={`u1-job-btn ${u1Job === job.id ? 'active' : ''}`}
                      onClick={() => onChangeU1Job(job.id)}
                    >
                      {job.label}
                    </button>
                  ))}
                </div>
                {u1Job === 'boxes' && (
                  <div className="u1-legend">
                    <span><i style={{ background: specs.colors.boxRigidHex }} /> T1 {config.boxRigidMaterial === 'PETG_HF' ? 'PETG HF' : 'PLA'} (Upside-Down Thin Shell)</span>
                    <span><i style={{ background: specs.colors.boxTpuHex }} /> T2 TPU 95A HF (Z 12–27 mm, parks top 69%)</span>
                    <span><i style={{ background: '#22c55e' }} /> 0.0 g Supports (≤ 45° Conformal Bottom)</span>
                  </div>
                )}
                {(u1Job === 'rails' || u1Job === 'shelf') && (
                  <div className="u1-legend">
                    <span><i style={{ background: u1Job === 'rails' ? specs.colors.railHex : specs.colors.shelfPartHex }} /> Longitudinal Vertical 4-Pack Tower (XY layers run perpendicular to board w/ breakaway webs between 4 rails)</span>
                    <span><i style={{ background: '#22c55e' }} /> 0.0 g Slicer Supports (vertical extrusion + short 8 mm bridge webs)</span>
                  </div>
                )}
                {u1Job === 'test-kit' && (
                  <div className="u1-legend">
                    <span><i style={{ background: specs.colors.studTileHex }} /> Plate 00a (T3 PLA): 5-step Stud Strip (-0.04..+0.04 mm + #6 screw) + 48 mm Vertical Rail Coupon</span>
                    <span><i style={{ background: specs.colors.boxRigidHex }} /> Plate 00b (T1 {config.boxRigidMaterial === 'PETG_HF' ? 'PETG HF' : 'PLA'} + <strong style={{ color: specs.colors.boxTpuHex }}>T2 TPU</strong>): 36 mm Upside-Down Box Clutch Coupon (0.0 g Supports)</span>
                  </div>
                )}
              </div>
            )
          )}

          {/* Right Layer & Explode Floating Strip (collapsible) */}
          {(viewMode === 'full' || viewMode === 'table' || viewMode === 'shelf') && (
            layersOpen ? (
              <div className="floating-hud layers-hud">
                <div className="hud-row">
                  <span className="hud-mini-title">Explode</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={explodeFactor}
                    onChange={(e) => onChangeExplodeFactor(parseFloat(e.target.value))}
                    aria-label="Exploded View Slider"
                  />
                  <button
                    type="button"
                    className="hud-close-btn"
                    onClick={onToggleLayersOpen}
                    title="Collapse Layers Panel"
                    aria-label="Collapse Layers Panel"
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="layer-toggles">
                  {(
                    [
                      ['plywood', 'Plywood'],
                      ['tiles', 'Stud Tiles'],
                      ['screws', 'Screws'],
                      ['rails', 'Rails'],
                      ['plates', 'Plates'],
                      ['boxes', 'Boxes'],
                      ['shelf', '1×2 Shelf'],
                      ['edges', 'B-Rep Edges'],
                    ] as Array<[keyof LayerVisibility, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`layer-chip ${visibility[key] ? 'on' : ''}`}
                      onClick={() => onToggleLayer(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="layers-collapsed-pill"
                onClick={onToggleLayersOpen}
                aria-label="Open Layers Panel"
              >
                <Layers size={14} />
                <span>Layers</span>
              </button>
            )
          )}
        </>
      )}
    </div>
  );
};
