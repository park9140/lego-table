import * as THREE from 'three';
import {
  computeDerivedSpecs,
  LEGO_PITCH_MM,
  type LegoTableConfig,
  PLATE_BASE_THICKNESS_MM,
  PLATE_STUD_HEIGHT_MM,
  SHELF_DOVETAIL_NOSE_TOP_Z,
  TOP_FLANGE_WIDTH_MM,
  WOOD_1X2_THICK_MM,
  WOOD_1X2_WIDE_MM,
} from '../cad/params';
import type { PartId } from '../cad/parts';
import { getScrewCentersForSpan } from '../cad/params';
import type { SerializedPartMesh } from '../cad/cadWorker';
import { easeOutCubic, phaseFraction } from './assemblyTimeline';

export type ViewMode = 'full' | 'table' | 'cutaway' | 'shelf' | 'u1-bed';
export type U1BedJob = 'boxes' | 'tile' | 'rails' | 'shelf' | 'jigs' | 'test-kit';

export interface LayerVisibility {
  plywood: boolean;
  tiles: boolean;
  screws: boolean;
  rails: boolean;
  plates: boolean;
  boxes: boolean;
  shelf: boolean;
  edges: boolean;
}

export interface PartGeometryBundle {
  meshGeo: THREE.BufferGeometry;
  edgeGeo: THREE.BufferGeometry;
}

export interface AnimatedTileItem {
  group: THREE.Group;
  targetPos: THREE.Vector3;
  orderIdx: number;
  total: number;
}

export interface AnimatedScrewItem {
  mesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  axisDir: THREE.Vector3;
  orderIdx: number;
  total: number;
  kind: 'tile' | 'rail';
}

export interface AnimatedRailItem {
  group: THREE.Group;
  targetPos: THREE.Vector3;
  outwardDir: THREE.Vector3;
  orderIdx: number;
  total: number;
}

export interface AnimatedPlateItem {
  group: THREE.Group;
  targetPos: THREE.Vector3;
  orderIdx: number;
  total: number;
}

export interface AnimatedBoxItem {
  group: THREE.Group;
  rigidGroup: THREE.Group;
  tpuGroup: THREE.Group;
  targetPos: THREE.Vector3;
  baseRotZ: number;
  outwardDir: THREE.Vector3;
  orderIdx: number;
  total: number;
  location: 'table' | 'shelf';
}

export interface AnimatedShelfItem {
  group: THREE.Group;
  targetPos: THREE.Vector3;
  orderIdx: number;
  total: number;
}

export interface CutawayRig {
  root: THREE.Group;
  boxPivot: THREE.Group;
  tpuMeshGroup: THREE.Group;
  supportOverlay: THREE.Mesh;
}

export interface AnimatedSceneRefs {
  cadRoot: THREE.Group;
  studioGroup: THREE.Group;
  cutawayGroup: THREE.Group;
  u1BedGroup: THREE.Group;
  cutawayRig: CutawayRig | null;
  plywoodGroup: THREE.Group;
  legsGroup: THREE.Group;
  jigGroup: THREE.Group | null;
  tiles: AnimatedTileItem[];
  screws: AnimatedScrewItem[];
  rails: AnimatedRailItem[];
  cornerCaps: AnimatedRailItem[];
  plates: AnimatedPlateItem[];
  boxes: AnimatedBoxItem[];
  shelfPieces: AnimatedShelfItem[];
  shelfPositionOffset: THREE.Vector3;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] };
}

export function buildGeometryBundles(
  meshes: Partial<Record<PartId, SerializedPartMesh>>
): Partial<Record<PartId, PartGeometryBundle>> {
  const out: Partial<Record<PartId, PartGeometryBundle>> = {};
  for (const [id, data] of Object.entries(meshes) as Array<[PartId, SerializedPartMesh]>) {
    const meshGeo = new THREE.BufferGeometry();
    meshGeo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    meshGeo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
    meshGeo.setIndex(new THREE.BufferAttribute(data.index, 1));
    meshGeo.computeBoundingBox();
    meshGeo.computeBoundingSphere();

    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(data.edgePosition, 3));
    out[id] = { meshGeo, edgeGeo };
  }
  return out;
}

function makePartInstance(
  bundle: PartGeometryBundle | undefined,
  material: THREE.Material,
  edgeMaterial: THREE.LineBasicMaterial,
  fallbackBox?: [number, number, number]
): THREE.Group {
  const g = new THREE.Group();
  if (bundle) {
    const m = new THREE.Mesh(bundle.meshGeo, material);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);

    const e = new THREE.LineSegments(bundle.edgeGeo, edgeMaterial);
    e.userData.isCadEdge = true;
    g.add(e);
  } else if (fallbackBox) {
    const geo = new THREE.BoxGeometry(fallbackBox[0], fallbackBox[1], fallbackBox[2]);
    geo.translate(fallbackBox[0] * 0.5, fallbackBox[1] * 0.5, fallbackBox[2] * 0.5);
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

function createScrewGeometry(lengthMm: number, headRadius: number, shankRadius: number): THREE.BufferGeometry {
  // Cylinder shank + flat countersunk head pointing along +Z (tip at -length, head flush at 0)
  const pts = [
    new THREE.Vector2(0.01, -lengthMm),
    new THREE.Vector2(shankRadius, -lengthMm + 2.2),
    new THREE.Vector2(shankRadius, -2.0),
    new THREE.Vector2(headRadius, 0),
    new THREE.Vector2(0, 0),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.rotateX(Math.PI * 0.5); // align lathe Y-axis to +Z
  return geo;
}

export function buildWorkshopScene(
  config: LegoTableConfig,
  bundles: Partial<Record<PartId, PartGeometryBundle>>,
  u1Job: U1BedJob
): AnimatedSceneRefs {
  const specs = computeDerivedSpecs(config);
  const disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] } = {
    geometries: [],
    materials: [],
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.materials.push(m);
    return m;
  };

  // Track B-Rep bundle geometries so cleanup releases them cleanly
  for (const b of Object.values(bundles)) {
    if (b) {
      disposables.geometries.push(b.meshGeo, b.edgeGeo);
    }
  }

  const edgeMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0x0b0f17, transparent: true, opacity: 0.28 })
  );
  const plywoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#d7b587', roughness: 0.78, metalness: 0.04 })
  );
  const wood1x2Mat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e1c295', roughness: 0.74, metalness: 0.04 })
  );
  const legMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#262b33', roughness: 0.42, metalness: 0.65 })
  );
  const screwMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.28, metalness: 0.85 })
  );
  const tileMat = trackMat(
    new THREE.MeshStandardMaterial({ color: specs.colors.studTileHex, roughness: 0.45, metalness: 0.08 })
  );
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({ color: specs.colors.railHex, roughness: 0.45, metalness: 0.08 })
  );
  const boxRigidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: specs.colors.boxRigidHex,
      roughness: 0.36,
      metalness: 0.06,
      side: THREE.DoubleSide,
    })
  );
  const boxTpuMat = trackMat(
    new THREE.MeshStandardMaterial({ color: specs.colors.boxTpuHex, roughness: 0.65, metalness: 0.03 })
  );
  const shelfPartMat = trackMat(
    new THREE.MeshStandardMaterial({ color: specs.colors.shelfPartHex, roughness: 0.46, metalness: 0.08 })
  );
  const jigMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#22d3ee', roughness: 0.35, metalness: 0.1 })
  );
  const supportMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.5,
      transparent: true,
      opacity: 0.75,
    })
  );

  const plateMats = config.platePaletteHex.map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.28, metalness: 0.06 }))
  );

  // Root Z-up -> Three Y-up transform
  const cadRoot = new THREE.Group();
  cadRoot.rotation.x = -Math.PI * 0.5;

  const studioGroup = new THREE.Group();
  const cutawayGroup = new THREE.Group();
  const u1BedGroup = new THREE.Group();
  cadRoot.add(studioGroup, cutawayGroup, u1BedGroup);

  const W = specs.tableWidthMm;
  const D = specs.tableDepthMm;
  const plyW = specs.plywoodWidthMm;
  const plyD = specs.plywoodDepthMm;
  const plyT = config.plywoodThicknessMm;
  const dp = specs.dovetail;
  const topFlangeW = dp.topFlangeWidthMm;

  // 1. Plywood Slab (includes 16 mm perimeter ledge for top-down rails) + Optional Steel Legs
  const plywoodGroup = new THREE.Group();
  const plyGeo = trackGeo(new THREE.BoxGeometry(plyW, plyD, plyT));
  const plyMesh = new THREE.Mesh(plyGeo, plywoodMat);
  plyMesh.position.set(0, 0, -plyT * 0.5);
  plyMesh.castShadow = true;
  plyMesh.receiveShadow = true;
  plywoodGroup.add(plyMesh);
  studioGroup.add(plywoodGroup);

  const legsGroup = new THREE.Group();
  if (config.includeTableLegs) {
    const legH = config.tableLegHeightMm;
    const legGeo = trackGeo(new THREE.BoxGeometry(45, 45, legH));
    const plateGeo = trackGeo(new THREE.BoxGeometry(110, 110, 4));
    const offsets = [
      [-plyW * 0.5 + 85, -plyD * 0.5 + 85],
      [plyW * 0.5 - 85, -plyD * 0.5 + 85],
      [plyW * 0.5 - 85, plyD * 0.5 - 85],
      [-plyW * 0.5 + 85, plyD * 0.5 - 85],
    ];
    for (const [lx, ly] of offsets) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, ly, -plyT - legH * 0.5);
      leg.castShadow = true;
      const flange = new THREE.Mesh(plateGeo, legMat);
      flange.position.set(lx, ly, -plyT - 2);
      legsGroup.add(leg, flange);
    }
  }
  studioGroup.add(legsGroup);

  // 2. Stud-Grid Tiles + Unified #6 x 1/2" Screws + Alignment Jig
  const tiles: AnimatedTileItem[] = [];
  const screws: AnimatedScrewItem[] = [];
  const screw6Geo = trackGeo(createScrewGeometry(12.7, 3.45, 1.75));

  const fullCols = Math.floor(specs.totalStudsX / 32);
  const fullRows = Math.floor(specs.totalStudsY / 32);
  const remX = specs.totalStudsX % 32;
  const remY = specs.totalStudsY % 32;

  const tilePlacements: Array<{
    variant: 'full' | 'edge' | 'corner' | 'halfX' | 'halfY' | 'quarter';
    x0: number;
    y0: number;
    rotZ: number;
    studsX: number;
    studsY: number;
  }> = [];

  for (let cy = 0; cy < fullRows; cy++) {
    for (let cx = 0; cx < fullCols; cx++) {
      const trimLeft = cx === 0;
      const trimRight = cx === fullCols - 1 && remX === 0;
      const trimBot = cy === 0;
      const trimTop = cy === fullRows - 1 && remY === 0;
      let variant: 'full' | 'edge' | 'corner' = 'full';
      let rotZ = 0;

      const trimCount =
        (trimLeft ? 1 : 0) + (trimRight ? 1 : 0) + (trimBot ? 1 : 0) + (trimTop ? 1 : 0);
      if (trimCount === 4) {
        variant = 'full';
        rotZ = 0;
      } else if (trimCount === 2) {
        variant = 'corner';
        if (trimLeft && trimBot) rotZ = 0;
        else if (trimRight && trimBot) rotZ = Math.PI * 0.5;
        else if (trimRight && trimTop) rotZ = Math.PI;
        else rotZ = -Math.PI * 0.5;
      } else if (trimCount === 1) {
        variant = 'edge';
        if (trimBot) rotZ = 0;
        else if (trimRight) rotZ = Math.PI * 0.5;
        else if (trimTop) rotZ = Math.PI;
        else rotZ = -Math.PI * 0.5;
      }

      tilePlacements.push({ variant, x0: cx * 256, y0: cy * 256, rotZ, studsX: 32, studsY: 32 });
    }
    if (remX > 0) {
      tilePlacements.push({ variant: 'halfX', x0: fullCols * 256, y0: cy * 256, rotZ: 0, studsX: remX, studsY: 32 });
    }
  }
  if (remY > 0) {
    for (let cx = 0; cx < fullCols; cx++) {
      tilePlacements.push({ variant: 'halfY', x0: cx * 256, y0: fullRows * 256, rotZ: 0, studsX: 32, studsY: remY });
    }
    if (remX > 0) {
      tilePlacements.push({ variant: 'quarter', x0: fullCols * 256, y0: fullRows * 256, rotZ: 0, studsX: remX, studsY: remY });
    }
  }

  const partIdMap: Record<'full' | 'edge' | 'corner' | 'halfX' | 'halfY' | 'quarter', PartId> = {
    full: 'stud_tile_full',
    edge: 'stud_tile_edge',
    corner: 'stud_tile_corner',
    halfX: 'stud_tile_halfX',
    halfY: 'stud_tile_halfY',
    quarter: 'stud_tile_quarter',
  };

  tilePlacements.forEach((tp, idx) => {
    const bundle = bundles[partIdMap[tp.variant]];
    const group = new THREE.Group();
    const inner = makePartInstance(bundle, tileMat, edgeMat, [tp.studsX * 8, tp.studsY * 8, config.tileThicknessMm]);
    let targetPos: THREE.Vector3;
    if (tp.rotZ !== 0) {
      inner.position.set(-128, -128, 0);
      group.rotation.z = tp.rotZ;
      targetPos = new THREE.Vector3(-W * 0.5 + tp.x0 + 128, -D * 0.5 + tp.y0 + 128, 0);
    } else {
      targetPos = new THREE.Vector3(-W * 0.5 + tp.x0, -D * 0.5 + tp.y0, 0);
    }
    group.add(inner);
    group.position.copy(targetPos);
    studioGroup.add(group);
    tiles.push({ group, targetPos, orderIdx: idx, total: tilePlacements.length });

    // Add #6 screws for this tile (note screw centers [36, 128, 220] are symmetric around 128x128)
    const screwBaseX = -W * 0.5 + tp.x0;
    const screwBaseY = -D * 0.5 + tp.y0;
    const sxs = getScrewCentersForSpan(tp.studsX);
    const sys = getScrewCentersForSpan(tp.studsY);
    for (const sx of sxs) {
      for (const sy of sys) {
        const sm = new THREE.Mesh(screw6Geo, screwMat);
        const sPos = new THREE.Vector3(screwBaseX + sx, screwBaseY + sy, config.tileThicknessMm);
        sm.position.copy(sPos);
        studioGroup.add(sm);
        screws.push({
          mesh: sm,
          targetPos: sPos,
          axisDir: new THREE.Vector3(0, 0, 1),
          orderIdx: screws.length,
          total: 1, // updated after loop
          kind: 'tile',
        });
      }
    }
  });

  // Alignment Jig floating over first seam during Phase 2
  let jigGroup: THREE.Group | null = null;
  if (bundles.tile_alignment_jig) {
    jigGroup = makePartInstance(bundles.tile_alignment_jig, jigMat, edgeMat);
    jigGroup.position.set(-W * 0.5 + 256 - 32, -D * 0.5 + 12, config.tileThicknessMm);
    studioGroup.add(jigGroup);
  }

  // 3. Below-Plate Tucked Dovetail Edge Rails (rotated +90 deg around Y from upright longitudinal print pose) + Corner Caps
  const rails: AnimatedRailItem[] = [];
  const cornerCaps: AnimatedRailItem[] = [];
  const railRunX = Math.max(64, W - 2 * topFlangeW);
  const railRunY = Math.max(64, D - 2 * topFlangeW);
  const segCountX = Math.ceil(railRunX / 256);
  const segCountY = Math.ceil(railRunY / 256);
  const segLenX = railRunX / segCountX;
  const segLenY = railRunY / segCountY;
  const railScrewZ = dp.railTopZ; // flush at +3.6 mm directly underneath outer LEGO plates

  const makeAssembledEdgeRail = (fallbackBox?: [number, number, number]): THREE.Group => {
    const holder = new THREE.Group();
    const inner = makePartInstance(bundles.dovetail_edge_rail, railMat, edgeMat, fallbackBox);
    if (bundles.dovetail_edge_rail) {
      const rotGroup = new THREE.Group();
      rotGroup.rotation.y = Math.PI * 0.5;
      inner.position.set(0, 0, 0.2);
      rotGroup.add(inner);
      holder.add(rotGroup);
    } else {
      holder.add(inner);
    }
    return holder;
  };

  const makeAssembledCornerCap = (): THREE.Group => {
    const holder = new THREE.Group();
    const rotGroup = new THREE.Group();
    rotGroup.rotation.x = -Math.PI * 0.5;
    const capSpan = dp.sealWallWidthMm + topFlangeW;
    const inner = makePartInstance(
      bundles.dovetail_corner_cap,
      railMat,
      edgeMat,
      [capSpan, dp.boxTopRimZ - dp.railBottomZ, capSpan]
    );
    if (bundles.dovetail_corner_cap) {
      inner.position.set(0, -dp.boxTopRimZ, 0);
    }
    rotGroup.add(inner);
    holder.add(rotGroup);
    return holder;
  };

  const addRailSegment = (
    pos: THREE.Vector3,
    rotZ: number,
    outwardDir: THREE.Vector3,
    segLen: number
  ) => {
    const g = makeAssembledEdgeRail([segLenX, 32.5, plyT + dp.railTopZ]);
    if (Math.abs(segLen - segLenX) > 0.01) {
      g.scale.x = segLen / segLenX;
    }
    g.rotation.z = rotZ;
    g.position.copy(pos);
    studioGroup.add(g);
    rails.push({ group: g, targetPos: pos.clone(), outwardDir, orderIdx: rails.length, total: 1 });

    // Flush #6 x 1/2" screws down through the 16 mm flange tucked beneath the outer LEGO plates
    const rawScrewXs =
      segLenX >= 180
        ? [34, segLenX * 0.36, segLenX * 0.64, segLenX - 34]
        : [30, segLenX - 30];
    const scaleX = segLen / segLenX;
    for (const rxRaw of rawScrewXs) {
      const localP = new THREE.Vector3(rxRaw * scaleX, -topFlangeW * 0.5, railScrewZ);
      localP.applyAxisAngle(new THREE.Vector3(0, 0, 1), rotZ).add(pos);
      const sm = new THREE.Mesh(screw6Geo, screwMat);
      sm.position.copy(localP);
      studioGroup.add(sm);
      screws.push({
        mesh: sm,
        targetPos: localP,
        axisDir: new THREE.Vector3(0, 0, 1),
        orderIdx: screws.length,
        total: 1,
        kind: 'rail',
      });
    }
  };

  for (let i = 0; i < segCountX; i++) {
    // Front (-Y) outer edge of 768x768 plywood at Y = -D/2 between corner caps (X in [-(W/2-16) .. +(W/2-16)])
    addRailSegment(
      new THREE.Vector3(-(W * 0.5 - topFlangeW) + (i + 1) * segLenX, -D * 0.5, 0),
      Math.PI,
      new THREE.Vector3(0, -1, 0),
      segLenX
    );
    // Back (+Y)
    addRailSegment(
      new THREE.Vector3(-(W * 0.5 - topFlangeW) + i * segLenX, D * 0.5, 0),
      0,
      new THREE.Vector3(0, 1, 0),
      segLenX
    );
  }
  for (let i = 0; i < segCountY; i++) {
    // Right (+X)
    addRailSegment(
      new THREE.Vector3(W * 0.5, -(D * 0.5 - topFlangeW) + (i + 1) * segLenY, 0),
      -Math.PI * 0.5,
      new THREE.Vector3(1, 0, 0),
      segLenY
    );
    // Left (-X)
    addRailSegment(
      new THREE.Vector3(-W * 0.5, -(D * 0.5 - topFlangeW) + i * segLenY, 0),
      Math.PI * 0.5,
      new THREE.Vector3(-1, 0, 0),
      segLenY
    );
  }
  rails.forEach((r) => (r.total = rails.length));

  // 4 Tucked Miter Corner Caps (24x24 mm below-plate flange + 8x8 spine post) + 1 centered #6 x 1/2" screw each
  const cornerOuterOff = dp.sealWallWidthMm; // 1.8 mm flush dust-seal skirt outside plywood corner edge
  const capDefs: Array<{ pos: THREE.Vector3; rotZ: number; dir: THREE.Vector3 }> = [
    { pos: new THREE.Vector3(-W * 0.5 - cornerOuterOff, -D * 0.5 - cornerOuterOff, 0), rotZ: 0, dir: new THREE.Vector3(-1, -1, 0).normalize() },
    { pos: new THREE.Vector3(W * 0.5 + cornerOuterOff, -D * 0.5 - cornerOuterOff, 0), rotZ: Math.PI * 0.5, dir: new THREE.Vector3(1, -1, 0).normalize() },
    { pos: new THREE.Vector3(W * 0.5 + cornerOuterOff, D * 0.5 + cornerOuterOff, 0), rotZ: Math.PI, dir: new THREE.Vector3(1, 1, 0).normalize() },
    { pos: new THREE.Vector3(-W * 0.5 - cornerOuterOff, D * 0.5 + cornerOuterOff, 0), rotZ: -Math.PI * 0.5, dir: new THREE.Vector3(-1, 1, 0).normalize() },
  ];
  capDefs.forEach((c, idx) => {
    const g = makeAssembledCornerCap();
    g.rotation.z = c.rotZ;
    g.position.copy(c.pos);
    studioGroup.add(g);
    cornerCaps.push({ group: g, targetPos: c.pos.clone(), outwardDir: c.dir, orderIdx: idx, total: 4 });

    const capScrewLocal = new THREE.Vector3(dp.sealWallWidthMm + topFlangeW * 0.5, dp.sealWallWidthMm + topFlangeW * 0.5, railScrewZ);
    capScrewLocal.applyAxisAngle(new THREE.Vector3(0, 0, 1), c.rotZ).add(c.pos);
    const sm = new THREE.Mesh(screw6Geo, screwMat);
    sm.position.copy(capScrewLocal);
    studioGroup.add(sm);
    screws.push({
      mesh: sm,
      targetPos: capScrewLocal,
      axisDir: new THREE.Vector3(0, 0, 1),
      orderIdx: screws.length,
      total: 1,
      kind: 'rail',
    });
  });

  const tileScrews = screws.filter((s) => s.kind === 'tile');
  tileScrews.forEach((s, i) => {
    s.orderIdx = i;
    s.total = tileScrews.length;
  });
  const railScrews = screws.filter((s) => s.kind === 'rail');
  railScrews.forEach((s, i) => {
    s.orderIdx = i;
    s.total = railScrews.length;
  });

  // 4. 16x16 (or 32x32) Stackable LEGO Plates with Instanced Top Studs
  const plates: AnimatedPlateItem[] = [];
  const plateActual = specs.plateActualMm;
  const plateBaseGeo = trackGeo(new THREE.BoxGeometry(plateActual, plateActual, PLATE_BASE_THICKNESS_MM));
  const plateStudGeo = trackGeo(new THREE.CylinderGeometry(2.4, 2.4, PLATE_STUD_HEIGHT_MM, 12));
  plateStudGeo.rotateX(Math.PI * 0.5);
  const pStuds = specs.plateStuds;
  const dummy = new THREE.Object3D();

  let plateIdx = 0;
  for (let py = 0; py < config.gridPlatesY; py++) {
    for (let px = 0; px < config.gridPlatesX; px++) {
      const mat = plateMats[(px + py) % plateMats.length];
      const pg = new THREE.Group();
      const baseMesh = new THREE.Mesh(plateBaseGeo, mat);
      baseMesh.position.set(0, 0, PLATE_BASE_THICKNESS_MM * 0.5);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      pg.add(baseMesh);

      const studInst = new THREE.InstancedMesh(plateStudGeo, mat, pStuds * pStuds);
      studInst.castShadow = true;
      studInst.receiveShadow = true;
      let si = 0;
      for (let sx = 0; sx < pStuds; sx++) {
        for (let sy = 0; sy < pStuds; sy++) {
          const lx = -specs.plateSpanMm * 0.5 + (sx + 0.5) * LEGO_PITCH_MM;
          const ly = -specs.plateSpanMm * 0.5 + (sy + 0.5) * LEGO_PITCH_MM;
          dummy.position.set(lx, ly, PLATE_BASE_THICKNESS_MM + PLATE_STUD_HEIGHT_MM * 0.5);
          dummy.updateMatrix();
          studInst.setMatrixAt(si++, dummy.matrix);
        }
      }
      studInst.instanceMatrix.needsUpdate = true;
      pg.add(studInst);

      const targetPos = new THREE.Vector3(
        -W * 0.5 + (px + 0.5) * specs.plateSpanMm,
        -D * 0.5 + (py + 0.5) * specs.plateSpanMm,
        config.tileThicknessMm
      );
      pg.position.copy(targetPos);
      studioGroup.add(pg);
      plates.push({ group: pg, targetPos, orderIdx: plateIdx++, total: specs.totalPlates });
    }
  }

  // 5. Detachable Boxes around Table Perimeter — Uniform Pinwheel Corner-Wrapping Border
  const boxes: AnimatedBoxItem[] = [];
  const boxTopZ = specs.zElevations.boxTopRim;
  const boxBottomZ = boxTopZ - config.boxHeightMm;
  const { boxesPerSideX, boxesPerSideY, boxPitchMm } = specs.pinwheel;

  const makeAssembledBoxPart = (
    bundle: PartGeometryBundle | undefined,
    material: THREE.Material,
    fallbackBox?: [number, number, number]
  ): THREE.Group => {
    const holder = new THREE.Group();
    const inner = makePartInstance(bundle, material, edgeMat, fallbackBox);
    if (bundle) {
      // Undo the upside-down print orientation so assembled boxes sit right-side-up
      inner.rotation.y = Math.PI;
      inner.position.z = config.boxHeightMm;
    }
    holder.add(inner);
    return holder;
  };

  const createBoxPair = (
    targetPos: THREE.Vector3,
    rotZ: number,
    outwardDir: THREE.Vector3,
    location: 'table' | 'shelf',
    orderIdx: number,
    total: number
  ) => {
    const group = new THREE.Group();
    group.position.copy(targetPos);
    group.rotation.z = rotZ;

    const rigidGroup = makeAssembledBoxPart(bundles.box_rigid_body, boxRigidMat, [
      specs.boxWidthMm,
      specs.boxBodyDepthMm,
      config.boxHeightMm,
    ]);
    const tpuGroup = makeAssembledBoxPart(bundles.box_tpu_insert, boxTpuMat);
    group.add(rigidGroup, tpuGroup);
    studioGroup.add(group);

    boxes.push({
      group,
      rigidGroup,
      tpuGroup,
      targetPos: targetPos.clone(),
      baseRotZ: rotZ,
      outwardDir,
      orderIdx,
      total,
      location,
    });
  };

  const spanPositions = (sideLen: number, count: number) => {
    const step = sideLen / count;
    const arr: number[] = [];
    for (let i = 0; i < count; i++) {
      arr.push(-sideLen * 0.5 + (i + 0.5) * step);
    }
    return arr;
  };

  const tableBoxTotal = specs.tableBoxCount;
  const spineOff = 0; // pinwheel wraps cleanly to 768x768 playfield corner (overhanging flush rim stops 1.0 mm outside plate)
  const noseOff = dp.totalProjectionMm; // 16.5 mm outer rail nose
  let bIdx = 0;
  // Front (-Y): wraps around Front-Right corner
  for (let i = 0; i < boxesPerSideX; i++) {
    const cx = -(W * 0.5 + spineOff) + (i + 0.5) * boxPitchMm;
    createBoxPair(
      new THREE.Vector3(cx, -D * 0.5 - noseOff, boxBottomZ),
      Math.PI,
      new THREE.Vector3(0, -1, 0),
      'table',
      bIdx++,
      tableBoxTotal
    );
  }
  // Right (+X): wraps around Back-Right corner
  for (let i = 0; i < boxesPerSideY; i++) {
    const cy = -(D * 0.5 + spineOff) + (i + 0.5) * boxPitchMm;
    createBoxPair(
      new THREE.Vector3(W * 0.5 + noseOff, cy, boxBottomZ),
      -Math.PI * 0.5,
      new THREE.Vector3(1, 0, 0),
      'table',
      bIdx++,
      tableBoxTotal
    );
  }
  // Back (+Y): wraps around Back-Left corner
  for (let i = 0; i < boxesPerSideX; i++) {
    const cx = +(W * 0.5 + spineOff) - (i + 0.5) * boxPitchMm;
    createBoxPair(
      new THREE.Vector3(cx, D * 0.5 + noseOff, boxBottomZ),
      0,
      new THREE.Vector3(0, 1, 0),
      'table',
      bIdx++,
      tableBoxTotal
    );
  }
  // Left (-X): wraps around Front-Left corner
  for (let i = 0; i < boxesPerSideY; i++) {
    const cy = +(D * 0.5 + spineOff) - (i + 0.5) * boxPitchMm;
    createBoxPair(
      new THREE.Vector3(-W * 0.5 - noseOff, cy, boxBottomZ),
      Math.PI * 0.5,
      new THREE.Vector3(-1, 0, 0),
      'table',
      bIdx++,
      tableBoxTotal
    );
  }

  // 6. 1x2 Wood Stock Storage Shelf (positioned cleanly behind table)
  const shelfPieces: AnimatedShelfItem[] = [];
  const shelfOriginY = D * 0.5 + 460;
  const shelfBaseZ = config.includeTableLegs ? -plyT - config.tableLegHeightMm : -plyT - 120;
  const shelfWidth = specs.shelfWidthMm;
  const shelfHeight = specs.shelfHeightMm;
  const tierPitch = config.boxHeightMm + 48;
  const shelfCenterPos = new THREE.Vector3(0, shelfOriginY, shelfBaseZ + shelfHeight * 0.5);

  const addShelfPiece = (g: THREE.Group, pos: THREE.Vector3) => {
    g.position.copy(pos);
    studioGroup.add(g);
    shelfPieces.push({ group: g, targetPos: pos.clone(), orderIdx: shelfPieces.length, total: 1 });
  };

  // Vertical 1x2 Stiles (Left & Right)
  const stileGeo = trackGeo(new THREE.BoxGeometry(WOOD_1X2_WIDE_MM, WOOD_1X2_THICK_MM, shelfHeight));
  const leftStileX = -shelfWidth * 0.5 + WOOD_1X2_WIDE_MM * 0.5;
  const rightStileX = shelfWidth * 0.5 - WOOD_1X2_WIDE_MM * 0.5;
  for (const sx of [leftStileX, rightStileX]) {
    const sg = new THREE.Group();
    const sm = new THREE.Mesh(stileGeo, wood1x2Mat);
    sm.castShadow = true;
    sm.receiveShadow = true;
    sg.add(sm);
    addShelfPiece(sg, new THREE.Vector3(sx, shelfOriginY, shelfBaseZ + shelfHeight * 0.5));
  }

  // Freestanding rear A-frame legs if selected
  if (config.shelfStyle === 'freestanding') {
    const rearStileGeo = trackGeo(new THREE.BoxGeometry(WOOD_1X2_WIDE_MM, WOOD_1X2_THICK_MM, shelfHeight));
    for (const sx of [leftStileX, rightStileX]) {
      const rg = new THREE.Group();
      const rm = new THREE.Mesh(rearStileGeo, wood1x2Mat);
      rm.rotation.x = 0.16;
      rm.castShadow = true;
      rg.add(rm);
      addShelfPiece(rg, new THREE.Vector3(sx, shelfOriginY + 130, shelfBaseZ + shelfHeight * 0.5));
    }
  }

  // Horizontal 1x2 Crossbars + Printed Brackets + Shelf Dovetail Rails + Reserve Boxes
  const crossbarGeo = trackGeo(new THREE.BoxGeometry(shelfWidth - 2 * WOOD_1X2_WIDE_MM, WOOD_1X2_THICK_MM, WOOD_1X2_WIDE_MM));
  const shelfInnerSpan = config.shelfBoxesPerTier * (specs.boxWidthMm + 6) + 12;
  const shelfRailSegLen = shelfInnerSpan / specs.shelfRailSegmentsPerTier;

  for (let t = 0; t < config.shelfTiers; t++) {
    const tierZ = shelfBaseZ + 95 + t * tierPitch;
    // Crossbar
    const cg = new THREE.Group();
    const cm = new THREE.Mesh(crossbarGeo, wood1x2Mat);
    cm.castShadow = true;
    cm.receiveShadow = true;
    cg.add(cm);
    addShelfPiece(cg, new THREE.Vector3(0, shelfOriginY, tierZ));

    // Left & Right Printed Wrap Brackets
    const leftBr = makePartInstance(bundles.shelf_bracket, shelfPartMat, edgeMat);
    addShelfPiece(leftBr, new THREE.Vector3(-shelfWidth * 0.5 - 4.2, shelfOriginY - WOOD_1X2_THICK_MM * 0.5 - 4.2, tierZ - 27));

    const rightBr = makePartInstance(bundles.shelf_bracket, shelfPartMat, edgeMat);
    rightBr.rotation.z = Math.PI;
    addShelfPiece(rightBr, new THREE.Vector3(shelfWidth * 0.5 + 4.2, shelfOriginY + WOOD_1X2_THICK_MM * 0.5 + 4.2, tierZ - 27));

    // Shelf Dovetail Rail Segments (rotated +90 deg around Y from upright longitudinal print pose) on front (-Y) 1x2 face
    for (let s = 0; s < specs.shelfRailSegmentsPerTier; s++) {
      const holder = new THREE.Group();
      const inner = makePartInstance(bundles.shelf_dovetail_rail, shelfPartMat, edgeMat, [shelfRailSegLen, 14.5, WOOD_1X2_WIDE_MM]);
      if (bundles.shelf_dovetail_rail) {
        const rotGroup = new THREE.Group();
        rotGroup.rotation.y = Math.PI * 0.5;
        inner.position.set(0, 0, 0.2);
        rotGroup.add(inner);
        holder.add(rotGroup);
      } else {
        holder.add(inner);
      }
      holder.rotation.z = Math.PI;
      const sx = -shelfInnerSpan * 0.5 + (s + 1) * shelfRailSegLen;
      addShelfPiece(holder, new THREE.Vector3(sx, shelfOriginY - WOOD_1X2_THICK_MM * 0.5, tierZ - WOOD_1X2_WIDE_MM * 0.5));
    }

    // Reserve Boxes docked on this shelf tier (overhanging +6.8 mm-equivalent top rim clears 38.1 mm 1x2 bar!)
    const zBarBot = tierZ - WOOD_1X2_WIDE_MM * 0.5;
    const shelfBoxTopZ = zBarBot + SHELF_DOVETAIL_NOSE_TOP_Z + (dp.boxTopRimZ - dp.noseTopZ);
    const tierBoxes = spanPositions(shelfInnerSpan - 12, config.shelfBoxesPerTier);
    tierBoxes.forEach((bx, bi) => {
      createBoxPair(
        new THREE.Vector3(bx, shelfOriginY - WOOD_1X2_THICK_MM * 0.5 - 14.5, shelfBoxTopZ - config.boxHeightMm),
        Math.PI,
        new THREE.Vector3(0, -1, 0),
        'shelf',
        t * config.shelfBoxesPerTier + bi,
        specs.shelfBoxCount
      );
    });
  }
  shelfPieces.forEach((p, idx) => {
    p.orderIdx = idx;
    p.total = shelfPieces.length;
  });

  // 7. Build TPU Dovetail Cutaway Rig (centered around origin for close-up inspection!)
  const cutawayRig = buildCutawayRig(
    config,
    bundles,
    { plywoodMat, tileMat, railMat, screwMat, boxRigidMat, boxTpuMat, plateMat: plateMats[0], edgeMat, supportMat },
    screw6Geo,
    trackGeo
  );
  cutawayGroup.add(cutawayRig.root);

  // 8. Build Snapmaker U1 Bed (270 x 270 x 270 mm) Visualizer
  buildU1BedScene(
    u1BedGroup,
    config,
    bundles,
    u1Job,
    { tileMat, railMat, boxRigidMat, boxTpuMat, shelfPartMat, jigMat, edgeMat, supportMat },
    trackGeo,
    trackMat
  );

  return {
    cadRoot,
    studioGroup,
    cutawayGroup,
    u1BedGroup,
    cutawayRig,
    plywoodGroup,
    legsGroup,
    jigGroup,
    tiles,
    screws,
    rails,
    cornerCaps,
    plates,
    boxes,
    shelfPieces,
    shelfPositionOffset: shelfCenterPos,
    disposables,
  };
}

function buildCutawayRig(
  config: LegoTableConfig,
  bundles: Partial<Record<PartId, PartGeometryBundle>>,
  mats: {
    plywoodMat: THREE.Material;
    tileMat: THREE.Material;
    railMat: THREE.Material;
    screwMat: THREE.Material;
    boxRigidMat: THREE.Material;
    boxTpuMat: THREE.Material;
    plateMat: THREE.Material;
    edgeMat: THREE.Material;
    supportMat: THREE.Material;
  },
  screw6Geo: THREE.BufferGeometry,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): CutawayRig {
  const root = new THREE.Group();
  const plyT = config.plywoodThicknessMm;
  const specs = computeDerivedSpecs(config);
  const dp = specs.dovetail;
  const edgeMat = mats.edgeMat as THREE.LineBasicMaterial;

  // Slice of plywood (X in [-130..130], Y in [-140..0], Z in [-plyT..0]; 16 mm top rail ledge Y in [-16..0])
  const ply = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(256, 146, plyT)), mats.plywoodMat);
  ply.position.set(0, -73, -plyT * 0.5);
  root.add(ply);

  // Stud-grid edge tile stopped 16 mm short at Y = -16 mm so tucked rail flange sits flush at +3.6 mm under outer LEGO plate!
  const tileBundle = bundles.stud_tile_edge ?? bundles.stud_tile_full;
  const tile = makePartInstance(tileBundle, mats.tileMat, edgeMat);
  if (tileBundle) {
    tile.rotation.z = Math.PI;
    tile.position.set(128, 0, 0);
  }
  root.add(tile);

  // Place 16x16 LEGO plate directly OVER left half of tucked rail flange (Y in [-128..0], Z in [+3.6..+6.8]),
  // leaving right half exposed to inspect hidden flush rail screws & overhanging +6.8 mm box rim!
  const plateGeo = trackGeo(new THREE.BoxGeometry(127.8, 127.8, PLATE_BASE_THICKNESS_MM));
  const plate = new THREE.Mesh(plateGeo, mats.plateMat);
  plate.position.set(-64, -64, config.tileThicknessMm + PLATE_BASE_THICKNESS_MM * 0.5);
  root.add(plate);

  const plateStudGeo = trackGeo(new THREE.CylinderGeometry(2.4, 2.4, PLATE_STUD_HEIGHT_MM, 12));
  plateStudGeo.rotateX(Math.PI * 0.5);
  const inst = new THREE.InstancedMesh(plateStudGeo, mats.plateMat, 256);
  const dummy = new THREE.Object3D();
  let k = 0;
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      dummy.position.set(
        -128 + (i + 0.5) * 8,
        -128 + (j + 0.5) * 8,
        config.tileThicknessMm + PLATE_BASE_THICKNESS_MM + PLATE_STUD_HEIGHT_MM * 0.5
      );
      dummy.updateMatrix();
      inst.setMatrixAt(k++, dummy.matrix);
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  root.add(inst);

  // Tucked Dovetail Rail at Y = 0 (rotated +90 deg around Y from vertical print pose)
  const railHolder = new THREE.Group();
  const railInner = makePartInstance(bundles.dovetail_edge_rail, mats.railMat, edgeMat);
  if (bundles.dovetail_edge_rail) {
    const railRot = new THREE.Group();
    railRot.rotation.y = Math.PI * 0.5;
    railInner.position.set(0, 0, 0.2);
    railRot.add(railInner);
    railHolder.add(railRot);
  } else {
    railHolder.add(railInner);
  }
  railHolder.position.set(-specs.railSegmentLengthMm * 0.5, 0, 0);
  root.add(railHolder);

  // Visible flush #6 x 1/2" steel screws seated at +3.6 mm inside the 16 mm tucked rail flange
  const railScrewZ = dp.railTopZ;
  const cutScrewXs =
    specs.railSegmentLengthMm >= 180
      ? [-specs.railSegmentLengthMm * 0.14, specs.railSegmentLengthMm * 0.14]
      : [-specs.railSegmentLengthMm * 0.5 + 30];
  for (const cx of cutScrewXs) {
    const sm = new THREE.Mesh(screw6Geo, mats.screwMat);
    sm.position.set(cx, -TOP_FLANGE_WIDTH_MM * 0.5, railScrewZ);
    root.add(sm);
  }

  // Box Pivot aligned to rail outer nose (Y = dp.totalProjectionMm, Z = +6.8) for straight push-down cutaway!
  const boxPivot = new THREE.Group();
  boxPivot.position.set(0, dp.totalProjectionMm, specs.zElevations.boxTopRim);
  root.add(boxPivot);

  const boxHolder = new THREE.Group();
  boxHolder.position.set(0, 0, -config.boxHeightMm);
  boxPivot.add(boxHolder);

  // Make rigid box semi-transparent on side cutaway so internal TPU T-anchor interlock is visible!
  const semiRigidMat = mats.boxRigidMat.clone() as THREE.MeshStandardMaterial;
  semiRigidMat.transparent = true;
  semiRigidMat.opacity = 0.82;

  const rigidGroup = new THREE.Group();
  const rigidInner = makePartInstance(bundles.box_rigid_body, semiRigidMat, edgeMat);
  if (bundles.box_rigid_body) {
    rigidInner.rotation.y = Math.PI;
    rigidInner.position.z = config.boxHeightMm;
  }
  rigidGroup.add(rigidInner);

  const tpuMeshGroup = new THREE.Group();
  const tpuInner = makePartInstance(bundles.box_tpu_insert, mats.boxTpuMat, edgeMat);
  if (bundles.box_tpu_insert) {
    tpuInner.rotation.y = Math.PI;
    tpuInner.position.z = config.boxHeightMm;
  }
  tpuMeshGroup.add(tpuInner);
  boxHolder.add(rigidGroup, tpuMeshGroup);

  const supportOverlay = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(160, 7, 3)),
    mats.supportMat
  );
  supportOverlay.visible = false;
  boxHolder.add(supportOverlay);

  return { root, boxPivot, tpuMeshGroup, supportOverlay };
}

function buildU1BedScene(
  group: THREE.Group,
  config: LegoTableConfig,
  bundles: Partial<Record<PartId, PartGeometryBundle>>,
  job: U1BedJob,
  mats: {
    tileMat: THREE.Material;
    railMat: THREE.Material;
    boxRigidMat: THREE.Material;
    boxTpuMat: THREE.Material;
    shelfPartMat: THREE.Material;
    jigMat: THREE.Material;
    edgeMat: THREE.Material;
    supportMat: THREE.Material;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
) {
  const specs = computeDerivedSpecs(config);
  const bedX = specs.printer.bedXMm;
  const bedY = specs.printer.bedYMm;
  const bedZ = specs.printer.bedZMm;
  const edgeMat = mats.edgeMat as THREE.LineBasicMaterial;

  // Textured PEI Spring-Steel Build Plate
  const peiMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1d222b', roughness: 0.72, metalness: 0.35 }));
  const bedMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bedX, bedY, 3)), peiMat);
  bedMesh.position.set(0, 0, -1.5);
  bedMesh.receiveShadow = true;
  group.add(bedMesh);

  // Build Volume Wireframe Cube
  const volGeo = trackGeo(new THREE.BoxGeometry(bedX, bedY, bedZ));
  const edges = trackGeo(new THREE.EdgesGeometry(volGeo));
  const cubeLine = new THREE.LineSegments(
    edges,
    trackMat(new THREE.LineBasicMaterial({ color: specs.printer.id === 'bambu-p3c' ? '#22c55e' : '#38bdf8', transparent: true, opacity: 0.35 }))
  );
  cubeLine.position.set(0, 0, bedZ * 0.5);
  group.add(cubeLine);

  // Bed surface grid lines
  const gridHelper = new THREE.GridHelper(Math.max(bedX, bedY), 10, 0xf59e0b, 0x334155);
  gridHelper.rotation.x = Math.PI * 0.5;
  gridHelper.position.set(0, 0, 0.15);
  group.add(gridHelper);

  const halfY = bedY * 0.5;
  const addShortPrimeTower = () => {
    const towerRigid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(32, 20, 27)), mats.boxRigidMat);
    towerRigid.position.set(-95, halfY - 18, 13.5);
    const towerTpu = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(32, 10, 15)), mats.boxTpuMat);
    towerTpu.position.set(-56, halfY - 18, 19.5);
    group.add(towerRigid, towerTpu);
  };

  if (job === 'boxes') {
    const boxesOnBed = specs.boxesPerU1Plate;
    const stepY = specs.boxTotalDepthMm + 6.0;
    const boxBb = bundles.box_rigid_body?.meshGeo.boundingBox;
    const boxCy = boxBb ? (boxBb.min.y + boxBb.max.y) * 0.5 : 0;
    const totalSpanY = (boxesOnBed - 1) * stepY;
    const centerShiftY = specs.printer.hasPrimeTower ? -16 : 0;
    for (let bi = 0; bi < boxesOnBed; bi++) {
      const yo = centerShiftY - totalSpanY * 0.5 + bi * stepY - boxCy;
      // Emitted solids are ALREADY upside down: flat top rim & dovetail flange rest directly on PEI (Z=0),
      // thin conformal <=45-deg curved bottoms arch upward with 0.0 g supports!
      const r = makePartInstance(bundles.box_rigid_body, mats.boxRigidMat, edgeMat);
      const t = makePartInstance(bundles.box_tpu_insert, mats.boxTpuMat, edgeMat);
      r.position.set(0, yo, 0);
      t.position.set(0, yo, 0);
      group.add(r, t);
    }

    // Snapmaker U1 prints a short 27 mm Multi-Material Prime Tower; Bambu P3C Swaptek eliminates it (~0.038 g/swap)
    if (specs.printer.hasPrimeTower) {
      addShortPrimeTower();
    }
  } else if (job === 'tile') {
    const tileBundle = bundles.stud_tile_edge ?? bundles.stud_tile_full ?? bundles.stud_tile_corner ?? bundles.stud_tile_halfX;
    const tile = makePartInstance(tileBundle, mats.tileMat, edgeMat);
    const tBb = tileBundle?.meshGeo.boundingBox;
    const tx = tBb ? -(tBb.min.x + tBb.max.x) * 0.5 : -128;
    const ty = tBb ? -(tBb.min.y + tBb.max.y) * 0.5 : -128;
    tile.position.set(tx, ty, 0);
    group.add(tile);
  } else if (job === 'rails') {
    if (bundles.dovetail_edge_rail_quad) {
      // Longitudinal 4-pack vertical rail tower standing upright on Z = 0 with built-in breakaway webs
      const quad = makePartInstance(bundles.dovetail_edge_rail_quad, mats.railMat, edgeMat);
      quad.position.set(0, 0, 0);
      group.add(quad);
    } else {
      for (let i = 0; i < 4; i++) {
        const rail = makePartInstance(bundles.dovetail_edge_rail, mats.railMat, edgeMat);
        rail.position.set(-45 + (i % 2) * 50, -35 + Math.floor(i / 2) * 50, 0);
        group.add(rail);
      }
    }
  } else if (job === 'shelf') {
    if (bundles.shelf_dovetail_rail_quad) {
      const shelfQuad = makePartInstance(bundles.shelf_dovetail_rail_quad, mats.shelfPartMat, edgeMat);
      shelfQuad.position.set(-45, -20, 0);
      group.add(shelfQuad);
    }
    for (let b = 0; b < 2; b++) {
      const br = makePartInstance(bundles.shelf_bracket, mats.shelfPartMat, edgeMat);
      br.position.set(20, -65 + b * 105, 0);
      group.add(br);
    }
  } else if (job === 'jigs') {
    for (let c = 0; c < 4; c++) {
      const cap = makePartInstance(bundles.dovetail_corner_cap, mats.railMat, edgeMat);
      cap.position.set(-85 + (c % 2) * 55, -70 + Math.floor(c / 2) * 55, 0);
      group.add(cap);
    }
    for (let j = 0; j < 2; j++) {
      const jig = makePartInstance(bundles.tile_alignment_jig, mats.jigMat, edgeMat);
      jig.position.set(22, -102 + j * 110, 0);
      group.add(jig);
    }
  } else if (job === 'test-kit') {
    const studSwatch = makePartInstance(bundles.test_stud_swatch, mats.tileMat, edgeMat);
    studSwatch.position.set(-82, -75, 0);
    const railCoupon = makePartInstance(bundles.test_rail_coupon, mats.railMat, edgeMat);
    railCoupon.position.set(52, -75, 0);
    const clutchRigid = makePartInstance(bundles.test_box_clutch_rigid, mats.boxRigidMat, edgeMat);
    clutchRigid.position.set(0, 35, 0);
    const clutchTpu = makePartInstance(bundles.test_box_clutch_tpu, mats.boxTpuMat, edgeMat);
    clutchTpu.position.set(0, 35, 0);
    group.add(studSwatch, railCoupon, clutchRigid, clutchTpu);
    if (specs.printer.hasPrimeTower) {
      addShortPrimeTower();
    }
  }
}

export function updateAssemblyAnimation(
  refs: AnimatedSceneRefs,
  config: LegoTableConfig,
  progress: number,
  explodeFactor: number,
  flexSnapTest: number,
  visibility: LayerVisibility,
  viewMode: ViewMode
) {
  refs.studioGroup.visible = viewMode === 'full' || viewMode === 'table' || viewMode === 'shelf';
  refs.cutawayGroup.visible = viewMode === 'cutaway';
  refs.u1BedGroup.visible = viewMode === 'u1-bed';

  // Edge visibility across whole CAD root
  refs.cadRoot.traverse((obj) => {
    if (obj.userData.isCadEdge) {
      obj.visible = visibility.edges;
    }
  });

  // Cutaway Put-On & Push-Down Kinematic Slider (0 = hovered above rail, 1 = positive-locked in pocket)
  if (refs.cutawayRig) {
    const rig = refs.cutawayRig;
    const specs = computeDerivedSpecs(config);
    // 0 -> 0.35: place box over rail (Y glides from +32 -> 0 while hovering +18 mm above groove)
    // 0.35 -> 0.92: push straight DOWN (-Z); TPU bow-arch compresses +3.1 mm into recessed pocket over rail nose
    // 0.92 -> 1.00: bow-arch snaps into 3.0 mm rail pocket with both upper & lower rigid bearing walls flush!
    const t = flexSnapTest;
    let pullOutY = 0;
    let pushDownZ = 0;
    let tpuDeflectY = 0;
    if (t < 0.35) {
      const k = easeOutCubic(t / 0.35);
      pullOutY = (1 - k) * 32;
      pushDownZ = 18;
    } else {
      const k = easeOutCubic((t - 0.35) / 0.65);
      pushDownZ = (1 - k) * 18;
      // TPU bow-arch rides over rail nose as Z passes noseTop (+1.2) -> noseBottom (-7.0)
      if (k > 0.18 && k < 0.92) {
        const u = (k - 0.18) / 0.74;
        tpuDeflectY = Math.sin(u * Math.PI) * 3.1;
      }
    }
    rig.boxPivot.position.set(0, specs.dovetail.totalProjectionMm + pullOutY, specs.zElevations.boxTopRim + pushDownZ);
    rig.boxPivot.rotation.x = 0;
    rig.tpuMeshGroup.position.set(0, tpuDeflectY, 0);
  }

  // Studio 8-Phase Assembly Timeline + Explode View
  const explode = explodeFactor;

  // Phase 1: Plywood + Legs
  const p1 = easeOutCubic(phaseFraction(progress, 1));
  refs.plywoodGroup.visible = visibility.plywood && progress > 0.001;
  refs.legsGroup.visible = visibility.plywood && config.includeTableLegs && progress > 0.001;
  refs.plywoodGroup.position.z = (1 - p1) * -140 - explode * 55;
  refs.legsGroup.position.z = (1 - p1) * -220 - explode * 140;

  // Phase 2: Stud-Grid Tiles + Alignment Jig
  const p2 = phaseFraction(progress, 2);
  refs.tiles.forEach((item) => {
    const sub = easeOutCubic(Math.max(0, Math.min(1, (p2 * item.total - item.orderIdx * 0.55) / Math.max(1, item.total * 0.45))));
    item.group.visible = visibility.tiles && sub > 0.001;
    item.group.position.set(
      item.targetPos.x,
      item.targetPos.y,
      item.targetPos.z + (1 - sub) * 140 + explode * 25
    );
  });

  if (refs.jigGroup) {
    const showJig = visibility.tiles && progress >= 1.15 && progress <= 3.1;
    refs.jigGroup.visible = showJig;
    const jigDrop = easeOutCubic(Math.min(1, Math.max(0, (progress - 1.15) / 0.5)));
    const jigLift = progress > 2.6 ? easeOutCubic((progress - 2.6) / 0.5) : 0;
    refs.jigGroup.position.z = config.tileThicknessMm + (1 - jigDrop) * 70 + jigLift * 140;
  }

  // Phase 3: #6 Tile Screws + Phase 4 Rail Screws
  const p3 = phaseFraction(progress, 3);
  const p4 = phaseFraction(progress, 4);
  refs.screws.forEach((s) => {
    if (s.kind === 'tile') {
      const sub = easeOutCubic(Math.max(0, Math.min(1, (p3 * s.total - s.orderIdx * 0.45) / Math.max(1, s.total * 0.55))));
      s.mesh.visible = visibility.screws && sub > 0.001;
      s.mesh.position.copy(s.targetPos).addScaledVector(s.axisDir, (1 - sub) * 55 + explode * 50);
      s.mesh.rotation.z = (1 - sub) * Math.PI * 4;
    } else {
      const sub = easeOutCubic(Math.max(0, Math.min(1, (p4 - 0.35) / 0.65)));
      s.mesh.visible = visibility.screws && visibility.rails && sub > 0.001;
      s.mesh.position.copy(s.targetPos).addScaledVector(s.axisDir, (1 - sub) * 55 + explode * 95);
    }
  });

  // Phase 4: Edge Rails & Corner Caps
  const p4Rails = easeOutCubic(Math.min(1, p4 / 0.7));
  refs.rails.forEach((r) => {
    r.group.visible = visibility.rails && p4Rails > 0.001;
    r.group.position.copy(r.targetPos).addScaledVector(r.outwardDir, (1 - p4Rails) * 140 + explode * 70);
  });
  refs.cornerCaps.forEach((c) => {
    c.group.visible = visibility.rails && p4Rails > 0.001;
    c.group.position.copy(c.targetPos).addScaledVector(c.outwardDir, (1 - p4Rails) * 180 + explode * 100);
  });

  // Phase 5: 16x16 LEGO Plates snap down onto studs
  const p5 = phaseFraction(progress, 5);
  refs.plates.forEach((pl) => {
    const sub = easeOutCubic(Math.max(0, Math.min(1, (p5 * pl.total - pl.orderIdx * 0.6) / Math.max(1, pl.total * 0.4))));
    pl.group.visible = visibility.plates && sub > 0.001;
    pl.group.position.set(
      pl.targetPos.x,
      pl.targetPos.y,
      pl.targetPos.z + (1 - sub) * 180 + explode * 85
    );
  });

  // Phase 6 (Table Boxes) & Phase 8 (Shelf Boxes)
  const p6 = phaseFraction(progress, 6);
  const p8 = phaseFraction(progress, 8);
  refs.boxes.forEach((bx) => {
    const rawPhase = bx.location === 'table' ? p6 : p8;
    const sub = easeOutCubic(Math.max(0, Math.min(1, (rawPhase * bx.total - bx.orderIdx * 0.55) / Math.max(1, bx.total * 0.45))));
    const visFlag = bx.location === 'table' ? visibility.boxes : visibility.boxes && visibility.shelf;
    bx.group.visible = visFlag && sub > 0.001;

    // Put-on over rail (+Z hover), then push straight DOWN as TPU bow-arch clicks into pocket
    let slideOut = explode * 135;
    let zLift = 0;
    let tpuDeflect = 0;
    if (sub < 0.4) {
      const k = sub / 0.4;
      slideOut += (1 - k) * 165;
      zLift = 22;
    } else {
      const k = (sub - 0.4) / 0.6;
      zLift = (1 - k) * 22;
      tpuDeflect = k < 0.92 ? Math.sin((k / 0.92) * Math.PI) * 3.1 : 0;
    }

    bx.group.position.copy(bx.targetPos).addScaledVector(bx.outwardDir, slideOut);
    bx.group.position.z += zLift;
    bx.group.rotation.set(0, 0, bx.baseRotZ, 'ZXY');
    bx.tpuGroup.position.set(0, tpuDeflect, 0);
  });

  // Phase 7: 1x2 Wood Storage Shelf Frame & Dovetail Bars
  const p7 = phaseFraction(progress, 7);
  refs.shelfPieces.forEach((sp) => {
    const sub = easeOutCubic(Math.max(0, Math.min(1, (p7 * sp.total - sp.orderIdx * 0.5) / Math.max(1, sp.total * 0.5))));
    sp.group.visible = visibility.shelf && sub > 0.001;
    sp.group.position.set(
      sp.targetPos.x,
      sp.targetPos.y + (1 - sub) * 180 + explode * 150,
      sp.targetPos.z + (1 - sub) * 90
    );
  });
}
