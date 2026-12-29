import * as THREE from 'three';
import { getProfile } from '../core/profiles';
import { DimensionCallout, PlatformAssembly, SteelComponent, SteelFinish } from '../core/types';
import {
  buildArcSaddleGeometry,
  buildCollarRingGeometry,
  buildPlateGeometry,
  buildProfileGeometry,
  buildStrapArcGeometry,
  createBrushedSteelTexture,
  createDimensionSprite,
} from './profileGeometries';

export interface AnimatedPart {
  object: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeDelta: THREE.Vector3;
}

export interface DimensionAnchor {
  dim: DimensionCallout;
  worldPos: THREE.Vector3;
}

export interface BuiltPlatformScene {
  root: THREE.Group;
  assemblyGroup: THREE.Group;
  dimensionGroup: THREE.Group;
  dimensionSpritesGroup: THREE.Group;
  dimensionAnchors: DimensionAnchor[];
  pickables: THREE.Mesh[];
  meshByComponentId: Map<string, THREE.Mesh>;
  animatedParts: AnimatedPart[];
  updateExplode: (factor: number) => void;
  materialsToDispose: THREE.Material[];
  geometriesToDispose: THREE.BufferGeometry[];
  texturesToDispose: THREE.Texture[];
  dispose: () => void;
}

interface FinishPalette {
  memberColor: string;
  plateColor: string;
  boltColor: string;
  ladderColor: string;
  edgeColor: number;
  metalness: number;
  roughness: number;
}

const FINISH_PALETTES: Record<SteelFinish, FinishPalette> = {
  graphite: {
    memberColor: '#5c6672',
    plateColor: '#48525e',
    boltColor: '#b9c4d0',
    ladderColor: '#697482',
    edgeColor: 0x1b2330,
    metalness: 0.72,
    roughness: 0.42,
  },
  galvanized: {
    memberColor: '#a8b2bc',
    plateColor: '#919ba6',
    boltColor: '#d0d7df',
    ladderColor: '#9aa4af',
    edgeColor: 0x334155,
    metalness: 0.85,
    roughness: 0.36,
  },
  primer: {
    memberColor: '#8d4c40',
    plateColor: '#6d3b32',
    boltColor: '#cbd5e1',
    ladderColor: '#9b594b',
    edgeColor: 0x2c1512,
    metalness: 0.32,
    roughness: 0.62,
  },
  navy: {
    memberColor: '#36506c',
    plateColor: '#283d54',
    boltColor: '#cbd5e1',
    ladderColor: '#d49a2a',
    edgeColor: 0x0f172a,
    metalness: 0.52,
    roughness: 0.46,
  },
};

function utilizationColor(ratio: number | undefined): number {
  if (ratio === undefined) return 0x64748b;
  if (ratio <= 0.55) return 0x16a34a;
  if (ratio <= 0.8) return 0x0ea5e9;
  if (ratio <= 1.0) return 0xf59e0b;
  return 0xdc2626;
}

function orientBasis(start: THREE.Vector3, end: THREE.Vector3, upHintVec: THREE.Vector3): THREE.Matrix4 {
  const zAxis = end.clone().sub(start);
  if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1);
  zAxis.normalize();

  const up = upHintVec.clone().normalize();
  let xAxis = new THREE.Vector3().crossVectors(up, zAxis);
  if (xAxis.lengthSq() < 1e-4) {
    // Pick stable perpendicular fallback
    const alt = Math.abs(zAxis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    xAxis = new THREE.Vector3().crossVectors(alt, zAxis);
  }
  xAxis.normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();

  const m = new THREE.Matrix4();
  m.makeBasis(xAxis, yAxis, zAxis);
  return m;
}

export function buildSteelPlatformScene(
  assembly: PlatformAssembly,
  options: {
    showDimensions: boolean;
    colorByUtilization: boolean;
    isDarkTheme: boolean;
    maxAnisotropy: number;
    castShadows: boolean;
  }
): BuiltPlatformScene {
  const root = new THREE.Group();
  const assemblyGroup = new THREE.Group();
  const dimensionGroup = new THREE.Group();
  const dimensionSpritesGroup = new THREE.Group();
  const dimensionAnchors: DimensionAnchor[] = [];
  dimensionGroup.visible = options.showDimensions;
  // Live view uses interactive HTML projected dimension labels; sprites are shown only for snapshot export
  dimensionSpritesGroup.visible = false;
  dimensionGroup.add(dimensionSpritesGroup);
  root.add(assemblyGroup);
  root.add(dimensionGroup);

  const pickables: THREE.Mesh[] = [];
  const meshByComponentId = new Map<string, THREE.Mesh>();
  const animatedParts: AnimatedPart[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const texturesToDispose: THREE.Texture[] = [];

  const palette = FINISH_PALETTES[assembly.config.finish];
  const memberTex = createBrushedSteelTexture(palette.memberColor, options.maxAnisotropy);
  const plateTex = createBrushedSteelTexture(palette.plateColor, options.maxAnisotropy);
  texturesToDispose.push(memberTex, plateTex);

  const baseMemberMat = new THREE.MeshStandardMaterial({
    map: memberTex,
    color: 0xffffff,
    metalness: palette.metalness,
    roughness: palette.roughness,
  });
  const basePlateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    color: 0xffffff,
    metalness: Math.min(0.95, palette.metalness + 0.08),
    roughness: Math.max(0.28, palette.roughness - 0.04),
  });
  const ladderMat = new THREE.MeshStandardMaterial({
    color: palette.ladderColor,
    metalness: palette.metalness,
    roughness: palette.roughness,
  });
  const cylinderMat = new THREE.MeshStandardMaterial({
    color: 0xb9c5d1,
    metalness: 0.88,
    roughness: 0.28,
  });
  const supportMat = new THREE.MeshStandardMaterial({
    color: 0x2c4b6e,
    metalness: 0.56,
    roughness: 0.44,
  });
  const closureDeckMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    metalness: 0.65,
    roughness: 0.55,
    transparent: true,
    opacity: 0.72,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: palette.boltColor,
    metalness: 0.92,
    roughness: 0.24,
  });
  const anchorMat = new THREE.MeshStandardMaterial({
    color: 0xd4a03a,
    metalness: 0.85,
    roughness: 0.3,
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: options.isDarkTheme ? 0x94a3b8 : palette.edgeColor,
    transparent: true,
    opacity: options.isDarkTheme ? 0.22 : 0.42,
  });

  materialsToDispose.push(
    baseMemberMat,
    basePlateMat,
    ladderMat,
    cylinderMat,
    supportMat,
    closureDeckMat,
    boltMat,
    anchorMat,
    edgeMat
  );

  // Cache identical utilization materials so we don't allocate duplicates
  const utilMatCache = new Map<number, THREE.MeshStandardMaterial>();
  const getUtilMat = (ratio: number | undefined) => {
    const hex = utilizationColor(ratio);
    let m = utilMatCache.get(hex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: hex,
        metalness: 0.35,
        roughness: 0.52,
      });
      utilMatCache.set(hex, m);
      materialsToDispose.push(m);
    }
    return m;
  };

  // Cache geometry by profile + rounded length for speed
  const memberGeoCache = new Map<string, THREE.BufferGeometry>();
  const rungGeo = new THREE.CylinderGeometry(12.5, 12.5, 1, 10);
  rungGeo.rotateX(Math.PI / 2);
  rungGeo.translate(0, 0, 0.5);
  geometriesToDispose.push(rungGeo);

  const flatBarGeoCache = new Map<string, THREE.BufferGeometry>();
  const getFlatBarGeo = (w: number, t: number, len: number) => {
    const key = `${w}x${t}x${Math.round(len)}`;
    let g = flatBarGeoCache.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, t, Math.max(1, len));
      g.translate(0, 0, Math.max(1, len) * 0.5);
      flatBarGeoCache.set(key, g);
      geometriesToDispose.push(g);
    }
    return g;
  };

  const addEdgeOverlay = (mesh: THREE.Mesh, threshold = 24) => {
    const eg = new THREE.EdgesGeometry(mesh.geometry, threshold);
    geometriesToDispose.push(eg);
    const lines = new THREE.LineSegments(eg, edgeMat);
    lines.userData.isHelper = true;
    lines.raycast = () => {}; // never intercept picking
    mesh.add(lines);
  };

  const makeComponentMesh = (comp: SteelComponent) => {
    const start = new THREE.Vector3(comp.start.x, comp.start.y, comp.start.z);
    const end = new THREE.Vector3(comp.end.x, comp.end.y, comp.end.z);
    const upHint = new THREE.Vector3(comp.upHint.x, comp.upHint.y, comp.upHint.z);
    const len = Math.max(1, start.distanceTo(end));

    let geo: THREE.BufferGeometry;
    let mat: THREE.Material;
    const isPlate =
      comp.category === 'basePlates' ||
      comp.category === 'stiffeners' ||
      comp.category === 'capPlates' ||
      comp.category === 'endPlates' ||
      comp.category === 'gussetPlates' ||
      comp.category === 'splicePlates' ||
      comp.category === 'deckClosures' ||
      (comp.category === 'cylinderSupports' && !comp.customShape);

    const holder = new THREE.Group();
    const basisMat = orientBasis(start, end, upHint);

    if (comp.customShape === 'cylinder') {
      const r = (comp.customDiameterMm ?? 500) * 0.5;
      const cg = new THREE.CylinderGeometry(r, r, len, 32, 1, false);
      cg.rotateX(Math.PI / 2);
      cg.translate(0, 0, len * 0.5);
      geo = cg;
      geometriesToDispose.push(geo);
      mat = options.colorByUtilization ? getUtilMat(comp.utilization) : cylinderMat;
      holder.position.copy(start);
      holder.quaternion.setFromRotationMatrix(basisMat);
    } else if (comp.customShape === 'arcSaddle') {
      geo = buildArcSaddleGeometry(
        comp.customDiameterMm ?? 500,
        comp.customWallMm ?? 160,
        comp.customDepthMm ?? len
      );
      geometriesToDispose.push(geo);
      mat = options.colorByUtilization ? getUtilMat(comp.utilization) : supportMat;
      holder.position.copy(start);
      holder.quaternion.setFromRotationMatrix(basisMat);
    } else if (comp.customShape === 'collarRing') {
      geo = buildCollarRingGeometry(
        comp.customDiameterMm ?? 700,
        comp.customInnerDiameterMm ?? 506,
        comp.plateThicknessMm ?? 16,
        comp.customHoleOffsets,
        assembly.config.boltDiameterMm + 2
      );
      geometriesToDispose.push(geo);
      mat = options.colorByUtilization ? getUtilMat(comp.utilization) : supportMat;
      const mid = start.clone().add(end).multiplyScalar(0.5);
      holder.position.copy(mid);
      holder.quaternion.setFromRotationMatrix(basisMat);
    } else if (comp.customShape === 'strapArc') {
      geo = buildStrapArcGeometry(
        comp.customDiameterMm ?? 500,
        comp.customDepthMm ?? 60,
        comp.customWallMm ?? 10
      );
      geometriesToDispose.push(geo);
      mat = options.colorByUtilization ? getUtilMat(comp.utilization) : supportMat;
      holder.position.copy(start);
      holder.quaternion.setFromRotationMatrix(basisMat);
    } else if (isPlate && comp.platePolygon && comp.plateThicknessMm) {
      geo = buildPlateGeometry(comp.platePolygon, comp.plateThicknessMm, comp.plateHoles);
      geometriesToDispose.push(geo);
      mat = options.colorByUtilization
        ? getUtilMat(comp.utilization)
        : comp.category === 'deckClosures'
          ? closureDeckMat
          : comp.category === 'stiffeners' || comp.category === 'capPlates' || comp.category === 'cylinderSupports'
            ? supportMat
            : basePlateMat;
      const mid = start.clone().add(end).multiplyScalar(0.5);
      holder.position.copy(mid);
      holder.quaternion.setFromRotationMatrix(basisMat);
    } else if (comp.category === 'ladder') {
      if (comp.mark === 'LD-02') {
        geo = rungGeo.clone();
        geo.scale(1, 1, len);
        geometriesToDispose.push(geo);
      } else if (comp.mark === 'LD-01') {
        geo = getFlatBarGeo(10, 60, len);
      } else {
        geo = getFlatBarGeo(50, 8, len);
      }
      mat = options.colorByUtilization ? getUtilMat(comp.utilization) : ladderMat;
      holder.position.copy(start);
      holder.quaternion.setFromRotationMatrix(basisMat);
    } else {
      const prof = getProfile(comp.profileId ?? 'SHS120x5');
      const geoKey = `${prof.id}_${Math.round(len)}`;
      const cached = memberGeoCache.get(geoKey);
      if (cached) {
        geo = cached;
      } else {
        geo = buildProfileGeometry(prof, len);
        memberGeoCache.set(geoKey, geo);
        geometriesToDispose.push(geo);
      }
      mat = options.colorByUtilization ? getUtilMat(comp.utilization) : baseMemberMat;
      holder.position.copy(start);
      holder.quaternion.setFromRotationMatrix(basisMat);
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = options.castShadows;
    mesh.receiveShadow = options.castShadows;
    mesh.userData.componentId = comp.id;
    mesh.userData.baseMaterial = mat;
    mesh.userData.category = comp.category;
    mesh.name = comp.id;

    addEdgeOverlay(mesh, isPlate ? 28 : 22);

    holder.add(mesh);
    assemblyGroup.add(holder);
    pickables.push(mesh);
    meshByComponentId.set(comp.id, mesh);

    animatedParts.push({
      object: holder,
      basePos: holder.position.clone(),
      explodeDelta: new THREE.Vector3(comp.explodeOffset.x, comp.explodeOffset.y, comp.explodeOffset.z),
    });
  };

  for (const comp of assembly.components) {
    makeComponentMesh(comp);
  }

  // ---------------------------------------------------------------------------
  // INSTANCED REMOVABLE BOLTED CONNECTIONS (hex head + washer + nut)
  // ---------------------------------------------------------------------------
  const structBolts = assembly.bolts.filter((b) => b.kind === 'structural');
  const anchorBolts = assembly.bolts.filter((b) => b.kind === 'anchor');

  const compMap = new Map(assembly.components.map((c) => [c.id, c]));

  const boltGroups: Array<{
    heads: THREE.InstancedMesh;
    washers: THREE.InstancedMesh;
    items: Array<{
      baseHead: THREE.Vector3;
      baseHeadWasher: THREE.Vector3;
      baseNut: THREE.Vector3;
      baseNutWasher: THREE.Vector3;
      parentExplode: THREE.Vector3;
      boltAxis: THREE.Vector3;
      quat: THREE.Quaternion;
      scaleHead: THREE.Vector3;
      scaleNut: THREE.Vector3;
      scaleWasher: THREE.Vector3;
    }>;
  }> = [];

  const populateBoltInstances = (
    boltList: typeof assembly.bolts,
    mat: THREE.Material,
    headScale: number
  ) => {
    if (boltList.length === 0) return;

    const hexHeadGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    const washerGeo = new THREE.CylinderGeometry(1.38, 1.38, 0.24, 14);
    geometriesToDispose.push(hexHeadGeo, washerGeo);

    const heads = new THREE.InstancedMesh(hexHeadGeo, mat, boltList.length * 2);
    const washers = new THREE.InstancedMesh(washerGeo, mat, boltList.length * 2);
    heads.castShadow = false;
    washers.castShadow = false;
    heads.frustumCulled = false;
    washers.frustumCulled = false;
    heads.name = 'BoltHeads';
    washers.name = 'BoltWashers';

    const dummy = new THREE.Object3D();
    const yUp = new THREE.Vector3(0, 1, 0);
    const items: (typeof boltGroups)[number]['items'] = [];

    boltList.forEach((b, i) => {
      const nVec = new THREE.Vector3(b.normal.x, b.normal.y, b.normal.z).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(yUp, nVec);
      const r = b.diameterMm * 0.86 * headScale;
      const h = b.diameterMm * 0.65;
      const halfGrip = Math.min(b.lengthMm * 0.36, 26);

      const parent = compMap.get(b.parentId);
      const parentExplode = parent
        ? new THREE.Vector3(parent.explodeOffset.x, parent.explodeOffset.y, parent.explodeOffset.z)
        : new THREE.Vector3();

      const baseHead = new THREE.Vector3(b.position.x, b.position.y, b.position.z).addScaledVector(nVec, halfGrip);
      const baseHeadWasher = new THREE.Vector3(b.position.x, b.position.y, b.position.z).addScaledVector(nVec, halfGrip - h * 0.55);
      const nutOffset = b.kind === 'anchor' ? 14 : -halfGrip;
      const baseNut = new THREE.Vector3(b.position.x, b.position.y, b.position.z).addScaledVector(nVec, nutOffset);
      const baseNutWasher = new THREE.Vector3(b.position.x, b.position.y, b.position.z).addScaledVector(nVec, nutOffset + (b.kind === 'anchor' ? -h * 0.5 : h * 0.55));

      const scaleHead = new THREE.Vector3(r, h, r);
      const scaleNut = new THREE.Vector3(r, h * 1.05, r);
      const scaleWasher = new THREE.Vector3(r * 1.02, b.diameterMm * 0.45, r * 1.02);

      items.push({
        baseHead,
        baseHeadWasher,
        baseNut,
        baseNutWasher,
        parentExplode,
        boltAxis: nVec,
        quat,
        scaleHead,
        scaleNut,
        scaleWasher,
      });

      dummy.position.copy(baseHead);
      dummy.quaternion.copy(quat);
      dummy.scale.copy(scaleHead);
      dummy.updateMatrix();
      heads.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.copy(baseHeadWasher);
      dummy.scale.copy(scaleWasher);
      dummy.updateMatrix();
      washers.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.copy(baseNut);
      dummy.scale.copy(scaleNut);
      dummy.updateMatrix();
      heads.setMatrixAt(i * 2 + 1, dummy.matrix);

      dummy.position.copy(baseNutWasher);
      dummy.scale.copy(scaleWasher);
      dummy.updateMatrix();
      washers.setMatrixAt(i * 2 + 1, dummy.matrix);
    });

    heads.instanceMatrix.needsUpdate = true;
    washers.instanceMatrix.needsUpdate = true;
    heads.computeBoundingSphere();
    washers.computeBoundingSphere();

    assemblyGroup.add(heads);
    assemblyGroup.add(washers);
    boltGroups.push({ heads, washers, items });
  };

  populateBoltInstances(structBolts, boltMat, 0.92);
  populateBoltInstances(anchorBolts, anchorMat, 1.02);

  // ---------------------------------------------------------------------------
  // OPTIONAL CHECKERED / GRATING DECK PLATE PREVIEW
  // ---------------------------------------------------------------------------
  if (assembly.config.includeDeckPlate) {
    const deckGeo = new THREE.BoxGeometry(
      assembly.config.lengthMm - 20,
      10,
      assembly.config.widthMm - 20
    );
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x3b4958,
      metalness: 0.72,
      roughness: 0.52,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    geometriesToDispose.push(deckGeo);
    materialsToDispose.push(deckMat);
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.set(0, assembly.config.heightMm + 6, 0);
    deckMesh.userData.isDeckPreview = true;
    deckMesh.raycast = () => {};
    assemblyGroup.add(deckMesh);

    animatedParts.push({
      object: deckMesh,
      basePos: deckMesh.position.clone(),
      explodeDelta: new THREE.Vector3(0, 1450, 0),
    });
  }

  // ---------------------------------------------------------------------------
  // 3D CAD DIMENSION CALLOUT LINES (matching SolidWorks reference image)
  // ---------------------------------------------------------------------------
  const dimLineMat = new THREE.LineBasicMaterial({
    color: options.isDarkTheme ? 0x94a3b8 : 0x334155,
    transparent: true,
    opacity: 0.78,
  });
  materialsToDispose.push(dimLineMat);

  for (const dim of assembly.dimensions) {
    const s = new THREE.Vector3(dim.start.x, dim.start.y, dim.start.z);
    const e = new THREE.Vector3(dim.end.x, dim.end.y, dim.end.z);
    const off = new THREE.Vector3(dim.offset.x, dim.offset.y, dim.offset.z);
    const so = s.clone().add(off);
    const eo = e.clone().add(off);

    const extPts = [
      s, so.clone().addScaledVector(off.clone().normalize(), 90),
      e, eo.clone().addScaledVector(off.clone().normalize(), 90),
      so, eo,
    ];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(extPts);
    geometriesToDispose.push(lineGeo);
    const lines = new THREE.LineSegments(lineGeo, dimLineMat);
    lines.userData.isDimension = true;
    dimensionGroup.add(lines);

    // End tick marks / arrows
    const dir = eo.clone().sub(so).normalize();
    const tickSize = 110;
    const perp = Math.abs(dir.y) > 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const arrowPts = [
      so, so.clone().addScaledVector(dir, tickSize).addScaledVector(perp, tickSize * 0.28),
      so, so.clone().addScaledVector(dir, tickSize).addScaledVector(perp, -tickSize * 0.28),
      eo, eo.clone().addScaledVector(dir, -tickSize).addScaledVector(perp, tickSize * 0.28),
      eo, eo.clone().addScaledVector(dir, -tickSize).addScaledVector(perp, -tickSize * 0.28),
    ];
    const arrowGeo = new THREE.BufferGeometry().setFromPoints(arrowPts);
    geometriesToDispose.push(arrowGeo);
    const arrowLines = new THREE.LineSegments(arrowGeo, dimLineMat);
    arrowLines.userData.isDimension = true;
    dimensionGroup.add(arrowLines);

    const midPos = so.clone().add(eo).multiplyScalar(0.5);
    dimensionAnchors.push({ dim, worldPos: midPos });

    const sprite = createDimensionSprite(dim.label, options.isDarkTheme);
    sprite.position.copy(midPos);
    dimensionSpritesGroup.add(sprite);
    if (sprite.material.map) texturesToDispose.push(sprite.material.map);
    materialsToDispose.push(sprite.material);
  }

  // Zero-allocation exploded view updater
  const _tmpDummy = new THREE.Object3D();
  const _tmpVec = new THREE.Vector3();
  let lastExplodeVal = -1;

  const updateExplode = (factor: number) => {
    if (Math.abs(factor - lastExplodeVal) < 0.0005) return;
    lastExplodeVal = factor;

    for (const p of animatedParts) {
      p.object.position.copy(p.basePos).addScaledVector(p.explodeDelta, factor);
    }

    const boltPop = factor * 110; // bolts pull slightly free from their plates
    for (const bg of boltGroups) {
      for (let i = 0; i < bg.items.length; i++) {
        const it = bg.items[i];
        _tmpVec.copy(it.parentExplode).multiplyScalar(factor);

        _tmpDummy.quaternion.copy(it.quat);

        _tmpDummy.position.copy(it.baseHead).add(_tmpVec).addScaledVector(it.boltAxis, boltPop);
        _tmpDummy.scale.copy(it.scaleHead);
        _tmpDummy.updateMatrix();
        bg.heads.setMatrixAt(i * 2, _tmpDummy.matrix);

        _tmpDummy.position.copy(it.baseHeadWasher).add(_tmpVec).addScaledVector(it.boltAxis, boltPop * 0.65);
        _tmpDummy.scale.copy(it.scaleWasher);
        _tmpDummy.updateMatrix();
        bg.washers.setMatrixAt(i * 2, _tmpDummy.matrix);

        _tmpDummy.position.copy(it.baseNut).add(_tmpVec).addScaledVector(it.boltAxis, -boltPop);
        _tmpDummy.scale.copy(it.scaleNut);
        _tmpDummy.updateMatrix();
        bg.heads.setMatrixAt(i * 2 + 1, _tmpDummy.matrix);

        _tmpDummy.position.copy(it.baseNutWasher).add(_tmpVec).addScaledVector(it.boltAxis, -boltPop * 0.65);
        _tmpDummy.scale.copy(it.scaleWasher);
        _tmpDummy.updateMatrix();
        bg.washers.setMatrixAt(i * 2 + 1, _tmpDummy.matrix);
      }
      bg.heads.instanceMatrix.needsUpdate = true;
      bg.washers.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    geometriesToDispose.forEach((g) => g.dispose());
    materialsToDispose.forEach((m) => m.dispose());
    texturesToDispose.forEach((t) => t.dispose());
  };

  return {
    root,
    assemblyGroup,
    dimensionGroup,
    dimensionSpritesGroup,
    dimensionAnchors,
    pickables,
    meshByComponentId,
    animatedParts,
    updateExplode,
    materialsToDispose,
    geometriesToDispose,
    texturesToDispose,
    dispose,
  };
}
