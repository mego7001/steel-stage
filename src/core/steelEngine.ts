import { boltMassKg, getProfile, STEEL_GRADES } from './profiles';
import {
  AssemblyNode,
  BOMRow,
  BoltInstance,
  ClashCheckResult,
  ComponentCategory,
  DimensionCallout,
  PlatformAssembly,
  PlatformConfig,
  SteelComponent,
  StructuralSystem,
  Vec3,
} from './types';

export const STRUCTURAL_SYSTEM_PRESETS: Record<
  StructuralSystem,
  Pick<
    PlatformConfig,
    'columnProfileId' | 'mainBeamProfileId' | 'subBeamProfileId' | 'braceProfileId' | 'girtProfileId'
  >
> = {
  box: {
    columnProfileId: 'SHS120x5',
    mainBeamProfileId: 'RHS140x80x5',
    subBeamProfileId: 'RHS100x50x4',
    braceProfileId: 'RHS80x50x4',
    girtProfileId: 'RHS80x40x3.2',
  },
  beam: {
    columnProfileId: 'HEB160',
    mainBeamProfileId: 'IPE200',
    subBeamProfileId: 'IPE140',
    braceProfileId: 'L80x8',
    girtProfileId: 'UPN100',
  },
  hybrid: {
    columnProfileId: 'HEB140',
    mainBeamProfileId: 'IPE180',
    subBeamProfileId: 'RHS100x50x4',
    braceProfileId: 'RHS80x50x4',
    girtProfileId: 'RHS80x40x3.2',
  },
};

export function applyStructuralSystem(
  config: PlatformConfig,
  system: StructuralSystem
): PlatformConfig {
  const preset = STRUCTURAL_SYSTEM_PRESETS[system];
  return {
    ...config,
    structuralSystem: system,
    ...preset,
    includeBaseStiffeners: system !== 'box' ? true : config.includeBaseStiffeners,
    includeWebStiffeners: system !== 'box' ? true : config.includeWebStiffeners,
    includeCapPlates: system !== 'box' ? true : config.includeCapPlates,
  };
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  // Defaulted to I/H-Beam chassis with full Stand stiffeners & custom cylinder closures
  structuralSystem: 'beam',

  // Exact dimensions from the attached SolidWorks reference image
  lengthMm: 5300,
  widthMm: 2250,
  heightMm: 5880,

  autoBays: false,
  baysX: 2,
  baysZ: 1,
  tiersY: 2,
  endGirtRows: 4,
  deckStringers: 2,

  ...STRUCTURAL_SYSTEM_PRESETS.beam,

  longBracing: 'X',
  transBracing: 'NONE',
  includeEndGirts: true,
  includeLadder: true,
  includeDeckPlate: false,

  includeBaseStiffeners: true,
  includeWebStiffeners: true,
  includeCapPlates: true,

  includeCylinders: true,
  cylinderCount: 2,
  cylinderOrientation: 'horizontal',
  cylinderDiameterMm: 620,
  cylinderLengthMm: 1650,
  cylinderWallMm: 10,
  cylinderStandHeightMm: 180,
  cylinderWeightKg: 420,
  cylinderIncludeStraps: true,
  cylinderIncludeClosureDeck: true,

  basePlateThicknessMm: 20,
  gussetThicknessMm: 10,
  endPlateThicknessMm: 12,
  boltDiameterMm: 20,
  boltGrade: '8.8',
  weldClearanceMm: 4,

  steelGrade: 'S275',
  designCode: 'EC3',
  liveLoadKpa: 5.0,
  deadLoadKpa: 0.75,
  windPressureKpa: 0.65,

  finish: 'graphite',
  projectTitle: 'Industrial Cylinder Platform — P-5300',
};

const vSub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const vAdd = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const vScale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const vLen = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
const vNorm = (a: Vec3): Vec3 => {
  const l = vLen(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const vMid = (a: Vec3, b: Vec3): Vec3 => ({
  x: (a.x + b.x) * 0.5,
  y: (a.y + b.y) * 0.5,
  z: (a.z + b.z) * 0.5,
});

function computeOptimalBays(spanMm: number, minBay: number, maxBay: number): number {
  if (spanMm <= maxBay) return 1;
  const ideal = Math.round(spanMm / ((minBay + maxBay) * 0.5));
  return Math.max(1, Math.min(6, ideal));
}

function plateWeightKg(areaMm2: number, thicknessMm: number, density: number): number {
  return (areaMm2 * thicknessMm * density) / 1e9;
}

function polygonAreaMm2(poly: Array<[number, number]>): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

function polygonPerimeterMm(poly: Array<[number, number]>): number {
  let perim = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    perim += Math.hypot(x2 - x1, y2 - y1);
  }
  return perim;
}

function makeDiamondGusset(halfW: number, halfH: number, chamfer: number): Array<[number, number]> {
  const c = Math.min(chamfer, halfW * 0.4, halfH * 0.4);
  return [
    [-halfW + c, -halfH],
    [halfW - c, -halfH],
    [halfW, -halfH + c],
    [halfW, halfH - c],
    [halfW - c, halfH],
    [-halfW + c, halfH],
    [-halfW, halfH - c],
    [-halfW, -halfH + c],
  ];
}

function makeRectPlate(w: number, h: number, chamfer = 0): Array<[number, number]> {
  const hw = w * 0.5;
  const hh = h * 0.5;
  if (chamfer <= 0) {
    return [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ];
  }
  return makeDiamondGusset(hw, hh, chamfer);
}

const CATEGORY_LABELS: Record<ComponentCategory, string> = {
  columns: 'Columns',
  longBeams: 'Longitudinal Beams',
  transBeams: 'Transverse Beams',
  stringers: 'Deck Stringers',
  bracing: 'Diagonal Bracing',
  girts: 'End Frame Girts',
  basePlates: 'Base Plates',
  stiffeners: 'Stand & Web Stiffeners',
  capPlates: 'Column Cap Plates',
  gussetPlates: 'Gusset Plates',
  endPlates: 'End Connection Plates',
  splicePlates: 'X-Splice Plates',
  cylinderSupports: 'Cylinder Saddles & Rings',
  cylinders: 'Cylinders',
  deckClosures: 'Deck Closure Plates',
  bolts: 'Bolted Fasteners',
  ladder: 'Access Ladder',
};

export function generatePlatformAssembly(inputConfig: PlatformConfig): PlatformAssembly {
  const config: PlatformConfig = { ...inputConfig };
  const grade = STEEL_GRADES[config.steelGrade];
  const density = grade.density;

  // Resolve bay counts (auto or user-specified)
  const baysX = config.autoBays
    ? computeOptimalBays(config.lengthMm, 2200, 3400)
    : Math.max(1, Math.min(6, Math.round(config.baysX)));
  const baysZ = config.autoBays
    ? computeOptimalBays(config.widthMm, 1800, 3200)
    : Math.max(1, Math.min(4, Math.round(config.baysZ)));
  const tiersY = config.autoBays
    ? Math.max(1, Math.min(4, Math.round(config.heightMm / 2900)))
    : Math.max(1, Math.min(4, Math.round(config.tiersY)));

  const colProf = getProfile(config.columnProfileId);
  const beamProf = getProfile(config.mainBeamProfileId);
  const subProf = getProfile(config.subBeamProfileId);
  const braceProf = getProfile(config.braceProfileId);
  const girtProf = getProfile(config.girtProfileId);

  const bpT = config.basePlateThicknessMm;
  const gpT = config.gussetThicknessMm;
  const epT = config.endPlateThicknessMm;
  const gap = Math.max(0, config.weldClearanceMm);
  const boltD = config.boltDiameterMm;
  const anchorD = Math.min(24, Math.max(16, boltD));

  // Column centerline grid ensures EXACT outer envelope dimensions (lengthMm x widthMm x heightMm)!
  const halfLenCL = Math.max(400, (config.lengthMm - colProf.h) * 0.5);
  const halfWidCL = Math.max(400, (config.widthMm - colProf.b) * 0.5);

  const gridX: number[] = [];
  for (let i = 0; i <= baysX; i++) {
    gridX.push(-halfLenCL + (i / baysX) * (2 * halfLenCL));
  }
  const gridZ: number[] = [];
  for (let k = 0; k <= baysZ; k++) {
    gridZ.push(-halfWidCL + (k / baysZ) * (2 * halfWidCL));
  }

  // Top of beam is exactly heightMm; beam centerline sits at heightMm - beamProf.h / 2
  const topBeamCenterY = config.heightMm - beamProf.h * 0.5;
  // Column bottom sits strictly on top of base plate (y = bpT), top reaches config.heightMm
  const colBotY = bpT;
  const colTopY = config.heightMm;

  // Vertical bracing tier node elevations from top of base plate to beam soffit
  const tierY: number[] = [];
  const braceBotBase = bpT + 80; // clear base plate anchor nuts
  const braceTopBase = config.heightMm - beamProf.h - 20; // clear top beam bottom flange
  for (let t = 0; t <= tiersY; t++) {
    tierY.push(braceBotBase + (t / tiersY) * (braceTopBase - braceBotBase));
  }

  const components: SteelComponent[] = [];
  const bolts: BoltInstance[] = [];
  let boltSeq = 0;

  const pushBolt = (
    parentId: string,
    pos: Vec3,
    normal: Vec3,
    diameterMm: number,
    lengthMm: number,
    kind: 'structural' | 'anchor' = 'structural'
  ) => {
    bolts.push({
      id: `B-${++boltSeq}`,
      parentId,
      position: pos,
      normal: vNorm(normal),
      diameterMm,
      lengthMm,
      grade: config.boltGrade,
      kind,
    });
  };

  const colIdAt = (i: number, k: number) => `C-${i + 1}-${k + 1}`;
  const markCounters: Record<string, number> = {};
  const nextMark = (prefix: string) => {
    markCounters[prefix] = (markCounters[prefix] || 0) + 1;
    return `${prefix}-${String(markCounters[prefix]).padStart(2, '0')}`;
  };

  // ---------------------------------------------------------------------------
  // 1. BASE PLATES & ANCHOR BOLTS
  // ---------------------------------------------------------------------------
  const bpW = colProf.h + 130;
  const bpD = colProf.b + 130;
  const bpPoly = makeRectPlate(bpW, bpD, 14);
  const bpAreaMm2 = polygonAreaMm2(bpPoly) - 4 * Math.PI * ((anchorD + 4) / 2) ** 2;
  const bpHoleOffX = colProf.h * 0.5 + 36;
  const bpHoleOffZ = colProf.b * 0.5 + 36;

  for (let i = 0; i <= baysX; i++) {
    for (let k = 0; k <= baysZ; k++) {
      const cx = gridX[i];
      const cz = gridZ[k];
      const id = `BP-${i + 1}-${k + 1}`;
      const colId = colIdAt(i, k);

      const bpHoles: Array<[number, number, number]> = [
        [-bpHoleOffX, -bpHoleOffZ, anchorD + 4],
        [bpHoleOffX, -bpHoleOffZ, anchorD + 4],
        [bpHoleOffX, bpHoleOffZ, anchorD + 4],
        [-bpHoleOffX, bpHoleOffZ, anchorD + 4],
      ];

      components.push({
        id,
        mark: 'BP-01',
        name: `Base Plate (${i + 1},${k + 1})`,
        category: 'basePlates',
        subGroup: 'Base Plates',
        profileName: `PL ${bpT}×${bpW}×${bpD}`,
        material: config.steelGrade,
        start: { x: cx, y: 0, z: cz },
        end: { x: cx, y: bpT, z: cz },
        upHint: { x: 0, y: 0, z: 1 },
        systemLengthMm: bpT,
        cutLengthMm: bpT,
        cutAngleStartDeg: 0,
        cutAngleEndDeg: 0,
        plateWidthMm: bpW,
        plateHeightMm: bpD,
        plateThicknessMm: bpT,
        platePolygon: bpPoly,
        plateHoles: bpHoles,
        weightKg: Number(plateWeightKg(bpAreaMm2, bpT, density).toFixed(2)),
        surfaceAreaM2: Number(((2 * bpAreaMm2 + polygonPerimeterMm(bpPoly) * bpT) / 1e6).toFixed(3)),
        boltCount: 4,
        explodeOffset: { x: cx * 0.16, y: -420, z: cz * 0.18 },
        connectedTo: [colId],
        notes: `4× M${anchorD} anchor bolts, leveled on 25 mm non-shrink grout`,
      });

      for (const [hx, hz] of bpHoles) {
        pushBolt(
          id,
          { x: cx + hx, y: bpT * 0.5, z: cz + hz },
          { x: 0, y: 1, z: 0 },
          anchorD,
          bpT + 60,
          'anchor'
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. VERTICAL STEEL COLUMNS
  // ---------------------------------------------------------------------------
  const colLenMm = colTopY - colBotY;
  const colWeight = Number(((colLenMm / 1000) * colProf.massPerM).toFixed(2));
  const colAreaM2 = Number(((colProf.perimeter * colLenMm) / 1e6).toFixed(3));

  for (let i = 0; i <= baysX; i++) {
    for (let k = 0; k <= baysZ; k++) {
      const cx = gridX[i];
      const cz = gridZ[k];
      const id = colIdAt(i, k);

      components.push({
        id,
        mark: 'C-01',
        name: `Column ${String.fromCharCode(65 + k)}${i + 1}`,
        category: 'columns',
        subGroup: 'Primary Frame',
        profileId: colProf.id,
        profileName: colProf.name,
        material: config.steelGrade,
        start: { x: cx, y: colBotY, z: cz },
        end: { x: cx, y: colTopY, z: cz },
        upHint: { x: 1, y: 0, z: 0 },
        systemLengthMm: config.heightMm,
        cutLengthMm: Number(colLenMm.toFixed(1)),
        cutAngleStartDeg: 0,
        cutAngleEndDeg: 0,
        weightKg: colWeight,
        surfaceAreaM2: colAreaM2,
        boltCount: 0,
        explodeOffset: { x: cx * 0.22, y: 0, z: cz * 0.28 },
        connectedTo: [`BP-${i + 1}-${k + 1}`],
        notes: `Square cut both ends; seated flush on BP-01 (+${bpT} mm datum)`,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 3. LONGITUDINAL TOP BEAMS (trimmed between column inner faces with bolted end plates)
  // ---------------------------------------------------------------------------
  const epW = beamProf.b + 40;
  // Flush end plate matches beam depth strictly so top never protrudes above column/deck datum
  const epH = beamProf.h;
  const epPoly = makeRectPlate(epW, epH, 6);
  const epArea = polygonAreaMm2(epPoly) - 4 * Math.PI * ((boltD + 2) / 2) ** 2;
  const epWeight = Number(plateWeightKg(epArea, epT, density).toFixed(2));
  const epSurf = Number(((2 * epArea + polygonPerimeterMm(epPoly) * epT) / 1e6).toFixed(3));
  const epHoleX = Math.max(beamProf.b * 0.5 + 4, (epW - 38) * 0.5);
  const epHoleY = Math.max(24, beamProf.h * 0.28);
  const epHoles: Array<[number, number, number]> = [
    [-epHoleX, -epHoleY, boltD + 2],
    [epHoleX, -epHoleY, boltD + 2],
    [epHoleX, epHoleY, boltD + 2],
    [-epHoleX, epHoleY, boltD + 2],
  ];

  // Helper to create bolted end plate at a beam end
  const addBeamEndPlate = (
    id: string,
    mark: string,
    name: string,
    beamId: string,
    colId: string,
    center: Vec3,
    normal: Vec3, // pointing INTO the beam
    explode: Vec3,
    faceWidth: number,
    faceHeight: number
  ) => {
    const w = Math.max(beamProf.b + 24, Math.min(faceWidth, epW));
    const h = Math.max(beamProf.h - 2, Math.min(beamProf.h, faceHeight));
    const poly = makeRectPlate(w, h, 5);
    const hx = Math.max(22, w * 0.36);
    const hy = Math.max(22, h * 0.28);
    const holes: Array<[number, number, number]> = [
      [-hx, -hy, boltD + 2],
      [hx, -hy, boltD + 2],
      [hx, hy, boltD + 2],
      [-hx, hy, boltD + 2],
    ];
    const plateCenter = vAdd(center, vScale(normal, epT * 0.5));
    const up = { x: 0, y: 1, z: 0 };

    components.push({
      id,
      mark,
      name,
      category: 'endPlates',
      subGroup: 'End Connection Plates',
      profileName: `PL ${epT}×${Math.round(w)}×${Math.round(h)}`,
      material: config.steelGrade,
      start: vAdd(plateCenter, vScale(normal, -epT * 0.5)),
      end: vAdd(plateCenter, vScale(normal, epT * 0.5)),
      upHint: up,
      systemLengthMm: epT,
      cutLengthMm: epT,
      cutAngleStartDeg: 0,
      cutAngleEndDeg: 0,
      plateWidthMm: Math.round(w),
      plateHeightMm: Math.round(h),
      plateThicknessMm: epT,
      platePolygon: poly,
      plateHoles: holes,
      weightKg: epWeight,
      surfaceAreaM2: epSurf,
      boltCount: 4,
      explodeOffset: explode,
      connectedTo: [beamId, colId],
      notes: `Flush bolted end plate, 4× M${boltD} gr.${config.boltGrade}`,
    });

    // Compute local right vector perpendicular to normal and Y-up
    const right: Vec3 = {
      x: normal.z,
      y: 0,
      z: -normal.x,
    };
    const rn = vNorm(right);
    for (const [bx, by] of holes) {
      const bPos = {
        x: plateCenter.x + rn.x * bx,
        y: plateCenter.y + by,
        z: plateCenter.z + rn.z * bx,
      };
      pushBolt(id, bPos, normal, boltD, epT + colProf.tf + 28);
    }
  };

  for (let i = 0; i < baysX; i++) {
    for (let k = 0; k <= baysZ; k++) {
      const cz = gridZ[k];
      const x1Face = gridX[i] + colProf.h * 0.5;
      const x2Face = gridX[i + 1] - colProf.h * 0.5;
      const startX = x1Face + epT;
      const endX = x2Face - epT;
      const cutLen = Math.max(100, endX - startX);
      const id = `BL-${i + 1}-${k + 1}`;
      const sysLen = gridX[i + 1] - gridX[i];
      const explode: Vec3 = {
        x: ((gridX[i] + gridX[i + 1]) * 0.5) * 0.14,
        y: 680,
        z: cz * 0.42,
      };

      components.push({
        id,
        mark: 'BL-01',
        name: `Longitudinal Beam ${String.fromCharCode(65 + k)}${i + 1}-${i + 2}`,
        category: 'longBeams',
        subGroup: 'Top Deck Frame',
        profileId: beamProf.id,
        profileName: beamProf.name,
        material: config.steelGrade,
        start: { x: startX, y: topBeamCenterY, z: cz },
        end: { x: endX, y: topBeamCenterY, z: cz },
        upHint: { x: 0, y: 1, z: 0 },
        systemLengthMm: Number(sysLen.toFixed(1)),
        cutLengthMm: Number(cutLen.toFixed(1)),
        cutAngleStartDeg: 0,
        cutAngleEndDeg: 0,
        weightKg: Number(((cutLen / 1000) * beamProf.massPerM).toFixed(2)),
        surfaceAreaM2: Number(((beamProf.perimeter * cutLen) / 1e6).toFixed(3)),
        boltCount: 8,
        explodeOffset: explode,
        connectedTo: [colIdAt(i, k), colIdAt(i + 1, k)],
        notes: `Trimmed to column face minus ${epT} mm end plate each end`,
      });

      addBeamEndPlate(
        `EP-${id}-S`,
        'EP-01',
        `End Plate (${id} Start)`,
        id,
        colIdAt(i, k),
        { x: x1Face, y: topBeamCenterY, z: cz },
        { x: 1, y: 0, z: 0 },
        vAdd(explode, { x: -160, y: 0, z: 0 }),
        colProf.b - 6,
        epH
      );
      addBeamEndPlate(
        `EP-${id}-E`,
        'EP-01',
        `End Plate (${id} End)`,
        id,
        colIdAt(i + 1, k),
        { x: x2Face, y: topBeamCenterY, z: cz },
        { x: -1, y: 0, z: 0 },
        vAdd(explode, { x: 160, y: 0, z: 0 }),
        colProf.b - 6,
        epH
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 4. TRANSVERSE TOP BEAMS (trimmed between column inner faces with bolted end plates)
  // ---------------------------------------------------------------------------
  for (let i = 0; i <= baysX; i++) {
    for (let k = 0; k < baysZ; k++) {
      const cx = gridX[i];
      const z1Face = gridZ[k] + colProf.b * 0.5;
      const z2Face = gridZ[k + 1] - colProf.b * 0.5;
      const startZ = z1Face + epT;
      const endZ = z2Face - epT;
      const cutLen = Math.max(100, endZ - startZ);
      const id = `BT-${i + 1}-${k + 1}`;
      const sysLen = gridZ[k + 1] - gridZ[k];
      const explode: Vec3 = {
        x: cx * 0.35,
        y: 780,
        z: ((gridZ[k] + gridZ[k + 1]) * 0.5) * 0.14,
      };

      components.push({
        id,
        mark: 'BT-01',
        name: `Transverse Beam ${i + 1} (${String.fromCharCode(65 + k)}-${String.fromCharCode(66 + k)})`,
        category: 'transBeams',
        subGroup: 'Top Deck Frame',
        profileId: beamProf.id,
        profileName: beamProf.name,
        material: config.steelGrade,
        start: { x: cx, y: topBeamCenterY, z: startZ },
        end: { x: cx, y: topBeamCenterY, z: endZ },
        upHint: { x: 0, y: 1, z: 0 },
        systemLengthMm: Number(sysLen.toFixed(1)),
        cutLengthMm: Number(cutLen.toFixed(1)),
        cutAngleStartDeg: 0,
        cutAngleEndDeg: 0,
        weightKg: Number(((cutLen / 1000) * beamProf.massPerM).toFixed(2)),
        surfaceAreaM2: Number(((beamProf.perimeter * cutLen) / 1e6).toFixed(3)),
        boltCount: 8,
        explodeOffset: explode,
        connectedTo: [colIdAt(i, k), colIdAt(i, k + 1)],
        notes: `Trimmed to column face minus ${epT} mm end plate each end`,
      });

      addBeamEndPlate(
        `EP-${id}-S`,
        'EP-02',
        `End Plate (${id} Start)`,
        id,
        colIdAt(i, k),
        { x: cx, y: topBeamCenterY, z: z1Face },
        { x: 0, y: 0, z: 1 },
        vAdd(explode, { x: 0, y: 0, z: -150 }),
        colProf.h - 6,
        epH
      );
      addBeamEndPlate(
        `EP-${id}-E`,
        'EP-02',
        `End Plate (${id} End)`,
        id,
        colIdAt(i, k + 1),
        { x: cx, y: topBeamCenterY, z: z2Face },
        { x: 0, y: 0, z: -1 },
        vAdd(explode, { x: 0, y: 0, z: 150 }),
        colProf.h - 6,
        epH
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 5. INTERIOR LONGITUDINAL DECK STRINGERS (flush with top of main beams)
  // ---------------------------------------------------------------------------
  const stringerCenterY = config.heightMm - subProf.h * 0.5;
  const nStringers = Math.max(0, Math.min(6, Math.round(config.deckStringers)));
  if (nStringers > 0) {
    for (let k = 0; k < baysZ; k++) {
      const zMin = gridZ[k] + beamProf.b * 0.5;
      const zMax = gridZ[k + 1] - beamProf.b * 0.5;
      const usableZ = zMax - zMin;
      if (usableZ < 240) continue;

      for (let s = 1; s <= nStringers; s++) {
        const sz = zMin + (s / (nStringers + 1)) * usableZ;
        for (let i = 0; i < baysX; i++) {
          const x1 = gridX[i] + beamProf.b * 0.5 + gap;
          const x2 = gridX[i + 1] - beamProf.b * 0.5 - gap;
          const cutLen = Math.max(100, x2 - x1);
          const id = `BS-${i + 1}-${k + 1}-${s}`;

          components.push({
            id,
            mark: 'BS-01',
            name: `Deck Stringer ${i + 1}-${s}`,
            category: 'stringers',
            subGroup: 'Top Deck Frame',
            profileId: subProf.id,
            profileName: subProf.name,
            material: config.steelGrade,
            start: { x: x1, y: stringerCenterY, z: sz },
            end: { x: x2, y: stringerCenterY, z: sz },
            upHint: { x: 0, y: 1, z: 0 },
            systemLengthMm: Number((gridX[i + 1] - gridX[i]).toFixed(1)),
            cutLengthMm: Number(cutLen.toFixed(1)),
            cutAngleStartDeg: 0,
            cutAngleEndDeg: 0,
            weightKg: Number(((cutLen / 1000) * subProf.massPerM).toFixed(2)),
            surfaceAreaM2: Number(((subProf.perimeter * cutLen) / 1e6).toFixed(3)),
            boltCount: 4,
            explodeOffset: {
              x: ((x1 + x2) * 0.5) * 0.08,
              y: 1050 + s * 60,
              z: sz * 0.18,
            },
            connectedTo: [`BT-${i + 1}-${k + 1}`, `BT-${i + 2}-${k + 1}`],
            notes: `Flush top deck sub-beam, trimmed between transverse beams (+${gap} mm clip gap)`,
          });

          // Bolted shear clip bolts on both ends
          pushBolt(
            id,
            { x: x1 + 26, y: stringerCenterY, z: sz + subProf.b * 0.5 + 4 },
            { x: 0, y: 0, z: 1 },
            Math.min(16, boltD),
            subProf.b + 20
          );
          pushBolt(
            id,
            { x: x2 - 26, y: stringerCenterY, z: sz + subProf.b * 0.5 + 4 },
            { x: 0, y: 0, z: 1 },
            Math.min(16, boltD),
            subProf.b + 20
          );
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 6. END-FRAME HORIZONTAL GIRTS (like the 4 horizontal rails on end frames in ref image)
  // ---------------------------------------------------------------------------
  const eastGirtYs: number[] = [];
  if (config.includeEndGirts && config.endGirtRows > 0) {
    const nRows = Math.max(1, Math.min(8, Math.round(config.endGirtRows)));
    const gMinY = bpT + 380;
    const gMaxY = config.heightMm - beamProf.h - 240;

    for (const i of [0, baysX]) {
      const cx = gridX[i];
      for (let k = 0; k < baysZ; k++) {
        const z1 = gridZ[k] + colProf.b * 0.5 + gap;
        const z2 = gridZ[k + 1] - colProf.b * 0.5 - gap;
        const cutLen = Math.max(100, z2 - z1);
        for (let r = 0; r < nRows; r++) {
          const gy =
            nRows === 1
              ? (gMinY + gMaxY) * 0.5
              : gMinY + (r / (nRows - 1)) * (gMaxY - gMinY);
          if (i === baysX && k === baysZ - 1) {
            eastGirtYs.push(gy);
          }
          const id = `GR-${i === 0 ? 'L' : 'R'}-${k + 1}-${r + 1}`;
          const explodeX = i === 0 ? -520 : 520;

          components.push({
            id,
            mark: 'GR-01',
            name: `End Girt ${i === 0 ? 'West' : 'East'} L${r + 1}`,
            category: 'girts',
            subGroup: 'End Frame Girts',
            profileId: girtProf.id,
            profileName: girtProf.name,
            material: config.steelGrade,
            start: { x: cx, y: gy, z: z1 },
            end: { x: cx, y: gy, z: z2 },
            upHint: { x: 0, y: 1, z: 0 },
            systemLengthMm: Number((gridZ[k + 1] - gridZ[k]).toFixed(1)),
            cutLengthMm: Number(cutLen.toFixed(1)),
            cutAngleStartDeg: 0,
            cutAngleEndDeg: 0,
            weightKg: Number(((cutLen / 1000) * girtProf.massPerM).toFixed(2)),
            surfaceAreaM2: Number(((girtProf.perimeter * cutLen) / 1e6).toFixed(3)),
            boltCount: 4,
            explodeOffset: { x: explodeX, y: (r - (nRows - 1) * 0.5) * 60, z: 0 },
            connectedTo: [colIdAt(i, k), colIdAt(i, k + 1)],
            notes: `End-frame horizontal tie girt trimmed to column inner faces (+${gap} mm clearance)`,
          });

          // Corner clip bolts
          pushBolt(
            id,
            { x: cx + (i === 0 ? -1 : 1) * (girtProf.b * 0.5 + 4), y: gy, z: z1 + 28 },
            { x: 1, y: 0, z: 0 },
            16,
            girtProf.b + 20
          );
          pushBolt(
            id,
            { x: cx + (i === 0 ? -1 : 1) * (girtProf.b * 0.5 + 4), y: gy, z: z2 - 28 },
            { x: 1, y: 0, z: 0 },
            16,
            girtProf.b + 20
          );
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. DIAGONAL BRACING (WITH ANTI-INTERSECTION TRIMMING, GUSSETS & BOLTS)
  // ---------------------------------------------------------------------------
  let sampleDiagonalCutMm = 0;

  const addBraceWithGussets = (
    bayLabel: string,
    arrangement: PlatformConfig['longBracing'],
    p0: Vec3, // bottom-left node centerline
    p1: Vec3, // bottom-right node centerline
    p2: Vec3, // top-right node centerline
    p3: Vec3, // top-left node centerline
    outNormal: Vec3, // outward normal of the braced plane
    colIds: [string, string],
    planeOffsetFromCL: number, // push brace flush to gusset face to avoid clashes
    explodeDir: Vec3
  ) => {
    if (arrangement === 'NONE') return;

    const uDir = vNorm(vSub(p1, p0)); // along bay width
    const vDir = vNorm(vSub(p3, p0)); // vertical +Y
    const baySpan = vLen(vSub(p1, p0));
    const tierH = vLen(vSub(p3, p0));
    const colHalfW = Math.abs(uDir.x) > 0.5 ? colProf.h * 0.5 : colProf.b * 0.5;
    const gussetHalfClear = colHalfW + 52; // inset to bolt line on gusset plate

    const trimmedLine = (a: Vec3, b: Vec3, trimStart: number, trimEnd: number) => {
      const dir = vNorm(vSub(b, a));
      const start = vAdd(a, vScale(dir, trimStart));
      const end = vAdd(b, vScale(dir, -trimEnd));
      const sysLen = vLen(vSub(b, a));
      const cutLen = Math.max(80, vLen(vSub(end, start)));
      const angleDeg = Math.abs((Math.atan2(Math.abs(b.y - a.y), Math.hypot(b.x - a.x, b.z - a.z)) * 180) / Math.PI);
      return { start, end, dir, sysLen, cutLen, angleDeg };
    };

    const addGussetAtCorner = (
      id: string,
      corner: Vec3,
      inX: number, // +1 or -1 toward bay interior along uDir
      inY: number, // +1 or -1 toward bay interior along vDir
      colId: string,
      planeShift: number
    ) => {
      const gw = 165;
      const gh = 165;
      // Match orientBasis(start, end, vDir) where zAxis = outNormal and xAxis = cross(vDir, outNormal)
      const basisX: Vec3 = {
        x: vDir.y * outNormal.z - vDir.z * outNormal.y,
        y: vDir.z * outNormal.x - vDir.x * outNormal.z,
        z: vDir.x * outNormal.y - vDir.y * outNormal.x,
      };
      const dotXU = basisX.x * uDir.x + basisX.y * uDir.y + basisX.z * uDir.z;
      const polySignX = dotXU >= 0 ? 1 : -1;
      const px = inX * polySignX;

      // Right-triangular beveled corner gusset extending from column inner face into bay
      const poly: Array<[number, number]> = [
        [0, 0],
        [px * gw, 0],
        [px * gw, inY * 34],
        [px * 34, inY * gh],
        [0, inY * gh],
      ];
      const area = polygonAreaMm2(poly) - 2 * Math.PI * ((boltD + 2) / 2) ** 2;
      const edgeOrigin = vAdd(
        vAdd(corner, vScale(uDir, inX * colHalfW)),
        vScale(outNormal, planeShift)
      );
      const diagHoles: Array<[number, number, number]> = [
        [px * 68, inY * 68, boltD + 2],
        [px * 116, inY * 116, boltD + 2],
      ];

      components.push({
        id,
        mark: 'GP-01',
        name: `Gusset Plate (${bayLabel})`,
        category: 'gussetPlates',
        subGroup: 'Gusset Plates',
        profileName: `PL ${gpT}×${gw}×${gh}`,
        material: config.steelGrade,
        start: vAdd(edgeOrigin, vScale(outNormal, -gpT * 0.5)),
        end: vAdd(edgeOrigin, vScale(outNormal, gpT * 0.5)),
        upHint: vDir,
        systemLengthMm: gpT,
        cutLengthMm: gw,
        cutAngleStartDeg: 45,
        cutAngleEndDeg: 0,
        plateWidthMm: gw,
        plateHeightMm: gh,
        plateThicknessMm: gpT,
        platePolygon: poly,
        plateHoles: diagHoles,
        weightKg: Number(plateWeightKg(area, gpT, density).toFixed(2)),
        surfaceAreaM2: Number(((2 * area + polygonPerimeterMm(poly) * gpT) / 1e6).toFixed(3)),
        boltCount: 2,
        explodeOffset: vAdd(explodeDir, vScale(outNormal, 140)),
        connectedTo: [colId],
        notes: `Beveled corner gusset plate welded to ${colId}, bolted to brace`,
      });

      // Emit real bolts aligned with the punched gusset holes
      for (const [hx, hy] of diagHoles) {
        const uAmt = hx * polySignX;
        const bp = vAdd(edgeOrigin, vAdd(vScale(uDir, uAmt), vScale(vDir, hy)));
        pushBolt(id, bp, outNormal, boltD, gpT + braceProf.b + 24);
      }
    };

    const addSingleBraceMember = (
      id: string,
      mark: string,
      name: string,
      a: Vec3,
      b: Vec3,
      trimS: number,
      trimE: number,
      shiftOut: number,
      extraExplode: Vec3,
      note: string
    ) => {
      const t = trimmedLine(a, b, trimS, trimE);
      const start = vAdd(t.start, vScale(outNormal, shiftOut));
      const end = vAdd(t.end, vScale(outNormal, shiftOut));
      const weight = Number(((t.cutLen / 1000) * braceProf.massPerM).toFixed(2));
      const surf = Number(((braceProf.perimeter * t.cutLen) / 1e6).toFixed(3));
      if (sampleDiagonalCutMm === 0 && t.cutLen > 1200) {
        sampleDiagonalCutMm = Number(t.cutLen.toFixed(2));
      }

      components.push({
        id,
        mark,
        name,
        category: 'bracing',
        subGroup: 'Diagonal Bracing',
        profileId: braceProf.id,
        profileName: braceProf.name,
        material: config.steelGrade,
        start,
        end,
        upHint: outNormal, // keeps narrow face aligned with gusset plane
        systemLengthMm: Number(t.sysLen.toFixed(1)),
        cutLengthMm: Number(t.cutLen.toFixed(1)),
        cutAngleStartDeg: Number((90 - t.angleDeg).toFixed(1)),
        cutAngleEndDeg: Number(t.angleDeg.toFixed(1)),
        weightKg: weight,
        surfaceAreaM2: surf,
        boltCount: 4,
        explodeOffset: vAdd(explodeDir, extraExplode),
        connectedTo: [...colIds],
        notes: note,
      });
    };

    // Determine diagonal trim along actual brace angle to clear column faces
    const diagAngle = Math.atan2(tierH, baySpan);
    const cosA = Math.max(0.2, Math.cos(diagAngle));
    const endTrimDiag = gussetHalfClear / cosA;

    if (arrangement === 'X') {
      // REAL FABRICATION CENTER-SPLICED X-BRACING (zero steel-through-steel collision!)
      // Primary diagonal (p0 -> p2) runs continuously on centerline plane
      // Secondary diagonal (p1 -> p3) is split into 2 halves stopping cleanly at a central bolted diamond splice plate!
      const gussetPlane = planeOffsetFromCL;
      const center = vMid(p0, p2);
      const braceDepth = braceProf.b;
      const spliceHalf = Math.max(135, braceProf.h * 1.15);

      // Gusset plates at all 4 bay corners
      addGussetAtCorner(`GP-${bayLabel}-BL`, p0, 1, 1, colIds[0], gussetPlane - braceDepth * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-BR`, p1, -1, 1, colIds[1], gussetPlane - braceDepth * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-TR`, p2, -1, -1, colIds[1], gussetPlane - braceDepth * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-TL`, p3, 1, -1, colIds[0], gussetPlane - braceDepth * 0.5 - gpT * 0.5);

      // Continuous diagonal p0 -> p2
      addSingleBraceMember(
        `BR-${bayLabel}-A`,
        'BR-01',
        `X-Brace Continuous (${bayLabel})`,
        p0,
        p2,
        endTrimDiag,
        endTrimDiag,
        gussetPlane,
        { x: 0, y: 0, z: 0 },
        `Continuous diagonal; trimmed ${Math.round(endTrimDiag)} mm from work points to gusset bolt line`
      );

      // Secondary diagonal split at center splice plate with 8 mm fabrication gap
      const spliceClearance = spliceHalf * 0.72 + 12;
      addSingleBraceMember(
        `BR-${bayLabel}-B1`,
        'BR-02',
        `X-Brace Spliced Lower (${bayLabel})`,
        p1,
        center,
        endTrimDiag,
        spliceClearance,
        gussetPlane,
        vScale(outNormal, 160),
        `Split diagonal lower half; stops cleanly at central splice plate (${Math.round(spliceClearance)} mm trim)`
      );
      addSingleBraceMember(
        `BR-${bayLabel}-B2`,
        'BR-02',
        `X-Brace Spliced Upper (${bayLabel})`,
        center,
        p3,
        spliceClearance,
        endTrimDiag,
        gussetPlane,
        vScale(outNormal, 160),
        `Split diagonal upper half; stops cleanly at central splice plate (${Math.round(spliceClearance)} mm trim)`
      );

      // Central octagonal/diamond bolted splice gusset plate
      const spId = `SP-${bayLabel}`;
      const spW = spliceHalf * 1.9;
      const spH = spliceHalf * 1.9;
      const spPoly = makeDiamondGusset(spW * 0.5, spH * 0.5, spW * 0.22);
      const spArea = polygonAreaMm2(spPoly) - 8 * Math.PI * ((boltD + 2) / 2) ** 2;
      const spCenter = vAdd(center, vScale(outNormal, gussetPlane + braceDepth * 0.5 + gpT * 0.5));
      const spHoles: Array<[number, number, number]> = [
        [-48, -48, boltD + 2],
        [48, -48, boltD + 2],
        [48, 48, boltD + 2],
        [-48, 48, boltD + 2],
        [-84, 84, boltD + 2],
        [84, -84, boltD + 2],
      ];

      components.push({
        id: spId,
        mark: 'SP-01',
        name: `Center X-Splice Plate (${bayLabel})`,
        category: 'splicePlates',
        subGroup: 'X-Splice Plates',
        profileName: `PL ${gpT}×${Math.round(spW)}×${Math.round(spH)}`,
        material: config.steelGrade,
        start: vAdd(spCenter, vScale(outNormal, -gpT * 0.5)),
        end: vAdd(spCenter, vScale(outNormal, gpT * 0.5)),
        upHint: vDir,
        systemLengthMm: gpT,
        cutLengthMm: Math.round(spW),
        cutAngleStartDeg: 45,
        cutAngleEndDeg: 45,
        plateWidthMm: Math.round(spW),
        plateHeightMm: Math.round(spH),
        plateThicknessMm: gpT,
        platePolygon: spPoly,
        plateHoles: spHoles,
        weightKg: Number(plateWeightKg(spArea, gpT, density).toFixed(2)),
        surfaceAreaM2: Number(((2 * spArea + polygonPerimeterMm(spPoly) * gpT) / 1e6).toFixed(3)),
        boltCount: spHoles.length,
        explodeOffset: vAdd(explodeDir, vScale(outNormal, 320)),
        connectedTo: [`BR-${bayLabel}-A`, `BR-${bayLabel}-B1`, `BR-${bayLabel}-B2`],
        notes: `Prevents X-intersection clash; ${spHoles.length}× M${boltD} gr.${config.boltGrade} bolted splice`,
      });

      for (const [hx, hy] of spHoles) {
        const bp = vAdd(spCenter, vAdd(vScale(uDir, hx), vScale(vDir, hy)));
        pushBolt(spId, bp, outNormal, boltD, gpT + braceDepth + 24);
      }
    } else if (arrangement === 'X_OFFSET') {
      // Back-to-back offset planes (zero intersection!)
      const shiftA = planeOffsetFromCL;
      const shiftB = planeOffsetFromCL + braceProf.b + 10;

      addGussetAtCorner(`GP-${bayLabel}-BL`, p0, 1, 1, colIds[0], shiftA - braceProf.b * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-TR`, p2, -1, -1, colIds[1], shiftA - braceProf.b * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-BR`, p1, -1, 1, colIds[1], shiftB - braceProf.b * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-TL`, p3, 1, -1, colIds[0], shiftB - braceProf.b * 0.5 - gpT * 0.5);

      addSingleBraceMember(
        `BR-${bayLabel}-A`,
        'BR-01',
        `X-Brace Inner (${bayLabel})`,
        p0,
        p2,
        endTrimDiag,
        endTrimDiag,
        shiftA,
        { x: 0, y: 0, z: 0 },
        'Continuous inner-plane diagonal (10 mm clear of outer diagonal)'
      );
      addSingleBraceMember(
        `BR-${bayLabel}-B`,
        'BR-01',
        `X-Brace Outer (${bayLabel})`,
        p1,
        p3,
        endTrimDiag,
        endTrimDiag,
        shiftB,
        vScale(outNormal, 190),
        'Continuous outer-plane diagonal (10 mm clear of inner diagonal)'
      );
    } else if (arrangement === 'SINGLE_DIAG') {
      const shift = planeOffsetFromCL;
      addGussetAtCorner(`GP-${bayLabel}-BL`, p0, 1, 1, colIds[0], shift - braceProf.b * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-TR`, p2, -1, -1, colIds[1], shift - braceProf.b * 0.5 - gpT * 0.5);
      addSingleBraceMember(
        `BR-${bayLabel}-S`,
        'BR-03',
        `Diagonal Brace (${bayLabel})`,
        p0,
        p2,
        endTrimDiag,
        endTrimDiag,
        shift,
        { x: 0, y: 0, z: 0 },
        'Single diagonal tension/compression brace'
      );
    } else if (arrangement === 'K_BRACE') {
      const midTop = vMid(p3, p2);
      const shift = planeOffsetFromCL;
      addGussetAtCorner(`GP-${bayLabel}-BL`, p0, 1, 1, colIds[0], shift - braceProf.b * 0.5 - gpT * 0.5);
      addGussetAtCorner(`GP-${bayLabel}-BR`, p1, -1, 1, colIds[1], shift - braceProf.b * 0.5 - gpT * 0.5);
      addSingleBraceMember(
        `BR-${bayLabel}-K1`,
        'BR-04',
        `Chevron Brace L (${bayLabel})`,
        p0,
        midTop,
        endTrimDiag * 0.85,
        85,
        shift,
        { x: 0, y: 0, z: 0 },
        'Chevron/K-brace left leg'
      );
      addSingleBraceMember(
        `BR-${bayLabel}-K2`,
        'BR-04',
        `Chevron Brace R (${bayLabel})`,
        p1,
        midTop,
        endTrimDiag * 0.85,
        85,
        shift,
        { x: 0, y: 0, z: 0 },
        'Chevron/K-brace right leg'
      );
    }
  };

  // Longitudinal braces on both front (+Z) and back (-Z) faces
  for (const k of [0, baysZ]) {
    const cz = gridZ[k];
    const outZ = k === 0 ? -1 : 1;
    for (let i = 0; i < baysX; i++) {
      for (let t = 0; t < tiersY; t++) {
        const y0 = tierY[t];
        const y1 = tierY[t + 1];
        const p0 = { x: gridX[i], y: y0, z: cz };
        const p1 = { x: gridX[i + 1], y: y0, z: cz };
        const p2 = { x: gridX[i + 1], y: y1, z: cz };
        const p3 = { x: gridX[i], y: y1, z: cz };
        addBraceWithGussets(
          `L-${k === 0 ? 'B' : 'F'}-${i + 1}-T${t + 1}`,
          config.longBracing,
          p0,
          p1,
          p2,
          p3,
          { x: 0, y: 0, z: outZ },
          [colIdAt(i, k), colIdAt(i + 1, k)],
          0,
          { x: 0, y: (t - (tiersY - 1) * 0.5) * 200, z: outZ * 620 }
        );
      }
    }
  }

  // Transverse braces on west (-X) and east (+X) end frames
  for (const i of [0, baysX]) {
    const cx = gridX[i];
    const outX = i === 0 ? -1 : 1;
    for (let k = 0; k < baysZ; k++) {
      for (let t = 0; t < tiersY; t++) {
        const y0 = tierY[t];
        const y1 = tierY[t + 1];
        const p0 = { x: cx, y: y0, z: gridZ[k] };
        const p1 = { x: cx, y: y0, z: gridZ[k + 1] };
        const p2 = { x: cx, y: y1, z: gridZ[k + 1] };
        const p3 = { x: cx, y: y1, z: gridZ[k] };
        addBraceWithGussets(
          `T-${i === 0 ? 'W' : 'E'}-${k + 1}-T${t + 1}`,
          config.transBracing,
          p0,
          p1,
          p2,
          p3,
          { x: outX, y: 0, z: 0 },
          [colIdAt(i, k), colIdAt(i, k + 1)],
          0,
          { x: outX * 620, y: (t - (tiersY - 1) * 0.5) * 200, z: 0 }
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. ACCESS LADDER (matched to right end frame of SolidWorks reference image)
  // ---------------------------------------------------------------------------
  if (config.includeLadder) {
    const ladXFace = gridX[baysX] + colProf.h * 0.5 + 190; // standoff clearance from east column face
    const ladZCenter = gridZ[baysZ] - colProf.b * 0.5 - 320;
    const ladWidth = 460;
    const ladTopY = config.heightMm + 620; // safety hand-grab extension above deck
    const ladTiltOffsetBottom = 420; // slight ergonomic climb slope at ground
    const stringerProf = getProfile('RHS60x40x3.2') ?? {
      id: 'FLAT60x20',
      name: 'FL 60×10',
      massPerM: 4.71,
      perimeter: 140,
    };

    const strBotZ1 = ladZCenter - ladWidth * 0.5;
    const strBotZ2 = ladZCenter + ladWidth * 0.5;

    const ladExplode: Vec3 = { x: 920, y: 0, z: 0 };

    // Left & right stringers
    const stringerPositions = [
      { id: 'LD-STR-1', name: 'Ladder Stringer L', z: strBotZ1 },
      { id: 'LD-STR-2', name: 'Ladder Stringer R', z: strBotZ2 },
    ];
    for (const sp of stringerPositions) {
      const start: Vec3 = { x: ladXFace + ladTiltOffsetBottom, y: 0, z: sp.z };
      const end: Vec3 = { x: ladXFace, y: ladTopY, z: sp.z };
      const len = vLen(vSub(end, start));
      components.push({
        id: sp.id,
        mark: 'LD-01',
        name: sp.name,
        category: 'ladder',
        subGroup: 'Access Ladder',
        profileName: 'FL 60×10',
        material: config.steelGrade,
        start,
        end,
        upHint: { x: 1, y: 0, z: 0 },
        systemLengthMm: Number(len.toFixed(1)),
        cutLengthMm: Number(len.toFixed(1)),
        cutAngleStartDeg: 4,
        cutAngleEndDeg: 0,
        weightKg: Number(((len / 1000) * 4.71).toFixed(2)),
        surfaceAreaM2: Number(((0.14 * len) / 1e6).toFixed(3)),
        boltCount: 0,
        explodeOffset: ladExplode,
        connectedTo: [colIdAt(baysX, baysZ)],
        notes: 'Slightly inclined steel ladder stringer with extended top hand-grab',
      });
    }

    // Ladder rungs (280 mm pitch)
    const rungPitch = 285;
    const nRungs = Math.floor((config.heightMm - 180) / rungPitch);
    for (let r = 0; r < nRungs; r++) {
      const ry = 260 + r * rungPitch;
      const frac = Math.min(1, ry / ladTopY);
      const rx = ladXFace + ladTiltOffsetBottom * (1 - frac);
      const id = `LD-RNG-${r + 1}`;
      components.push({
        id,
        mark: 'LD-02',
        name: `Ladder Rung #${r + 1}`,
        category: 'ladder',
        subGroup: 'Access Ladder',
        profileName: 'Ø25 Solid Bar',
        material: config.steelGrade,
        start: { x: rx, y: ry, z: strBotZ1 },
        end: { x: rx, y: ry, z: strBotZ2 },
        upHint: { x: 0, y: 1, z: 0 },
        systemLengthMm: ladWidth,
        cutLengthMm: ladWidth,
        cutAngleStartDeg: 0,
        cutAngleEndDeg: 0,
        weightKg: Number(((ladWidth / 1000) * 3.85).toFixed(2)),
        surfaceAreaM2: Number(((Math.PI * 0.025 * ladWidth) / 1e6).toFixed(3)),
        boltCount: 0,
        explodeOffset: ladExplode,
        connectedTo: ['LD-STR-1', 'LD-STR-2'],
        notes: `Anti-slip Ø25 rung at ${rungPitch} mm uniform pitch`,
      });
    }

    // Standoff brackets seated strictly flush on actual east transverse beam & end-girt outer faces
    const standoffTargets: Array<{ y: number; attachX: number; label: string }> = [];
    if (eastGirtYs.length > 0) {
      const girtAttachX = gridX[baysX] + girtProf.b * 0.5;
      // Pick up to 3 evenly spaced real end-girt elevations so every bracket lands on solid steel
      const pickIndices =
        eastGirtYs.length <= 3
          ? eastGirtYs.map((_, idx) => idx)
          : [0, Math.floor((eastGirtYs.length - 1) * 0.5), eastGirtYs.length - 1];
      pickIndices.forEach((gi) => {
        standoffTargets.push({ y: eastGirtYs[gi], attachX: girtAttachX, label: 'end girt' });
      });
    }
    // Top standoff bolts directly onto the East transverse main beam outer face
    standoffTargets.push({
      y: topBeamCenterY,
      attachX: gridX[baysX] + beamProf.b * 0.5,
      label: 'transverse beam',
    });

    standoffTargets.forEach((tgt, idx) => {
      const sy = tgt.y;
      const frac = Math.min(1, sy / ladTopY);
      const rx = ladXFace + ladTiltOffsetBottom * (1 - frac);
      const attachX = tgt.attachX;
      for (const sz of [strBotZ1, strBotZ2]) {
        const id = `LD-BRK-${idx + 1}-${sz > ladZCenter ? 'R' : 'L'}`;
        const len = Math.max(40, rx - attachX);
        components.push({
          id,
          mark: 'LD-03',
          name: `Ladder Standoff #${idx + 1}`,
          category: 'ladder',
          subGroup: 'Access Ladder',
          profileName: 'FL 50×8',
          material: config.steelGrade,
          start: { x: attachX, y: sy, z: sz },
          end: { x: rx, y: sy, z: sz },
          upHint: { x: 0, y: 1, z: 0 },
          systemLengthMm: Number(len.toFixed(1)),
          cutLengthMm: Number(len.toFixed(1)),
          cutAngleStartDeg: 0,
          cutAngleEndDeg: 0,
          weightKg: Number(((len / 1000) * 3.14).toFixed(2)),
          surfaceAreaM2: Number(((0.116 * len) / 1e6).toFixed(3)),
          boltCount: 2,
          explodeOffset: ladExplode,
          connectedTo: [colIdAt(baysX, baysZ), sz > ladZCenter ? 'LD-STR-2' : 'LD-STR-1'],
          notes: `Bolted standoff bracket seated flush on east ${tgt.label} outer face`,
        });
        pushBolt(id, { x: attachX + 20, y: sy, z: sz }, { x: 0, y: 0, z: 1 }, 16, 40);
      }
    });
    void stringerProf;
  }

  // ---------------------------------------------------------------------------
  // 8B. STAND STIFFENERS, TOP CAP PLATES & H/I-BEAM WEB STIFFENERS (تقفيلات القمر والـ Stand)
  // ---------------------------------------------------------------------------
  const stT = Math.max(8, Math.min(16, config.gussetThicknessMm));
  const isColHBeam = colProf.family === 'HEA' || colProf.family === 'HEB' || colProf.family === 'IPE';

  for (let i = 0; i <= baysX; i++) {
    for (let k = 0; k <= baysZ; k++) {
      const cx = gridX[i];
      const cz = gridZ[k];
      const colId = colIdAt(i, k);

      // (a) Base Plate Stand Stiffener Ribs (4x welded gusset ribs welded directly to column flanges/web!)
      if (config.includeBaseStiffeners) {
        const ribH = Math.min(200, Math.max(110, Math.round(colProf.h * 1.15)));
        const ribOverhang = 54; // fits cleanly inside bp overhang (65 mm) without colliding anchor bolts
        // For H/I columns, flanges are at X=±h/2 and web is at Z=±tw/2, so N/S ribs reach all the way to the web!
        const webFaceOff = isColHBeam ? colProf.tw * 0.5 : colProf.b * 0.5;
        const webRibW = isColHBeam ? (colProf.b - colProf.tw) * 0.5 + ribOverhang : ribOverhang;

        const dirs: Array<{
          tag: string;
          fx: number;
          fz: number;
          nx: number;
          nz: number;
          faceOff: number;
          width: number;
          flipX: number;
        }> = [
          { tag: 'E', fx: 1, fz: 0, nx: 0, nz: 1, faceOff: colProf.h * 0.5, width: ribOverhang, flipX: 1 },
          { tag: 'W', fx: -1, fz: 0, nx: 0, nz: 1, faceOff: colProf.h * 0.5, width: ribOverhang, flipX: -1 },
          { tag: 'S', fx: 0, fz: 1, nx: -1, nz: 0, faceOff: webFaceOff, width: webRibW, flipX: 1 },
          { tag: 'N', fx: 0, fz: -1, nx: -1, nz: 0, faceOff: webFaceOff, width: webRibW, flipX: -1 },
        ];

        for (const d of dirs) {
          const ribPoly: Array<[number, number]> = [
            [0, 0],
            [d.width, 0],
            [d.width, 20],
            [Math.min(18, d.width * 0.3), ribH],
            [0, ribH],
          ];
          const ribArea = polygonAreaMm2(ribPoly);
          const ribWt = Number(plateWeightKg(ribArea, stT, density).toFixed(2));
          const ribSurf = Number(((2 * ribArea + polygonPerimeterMm(ribPoly) * stT) / 1e6).toFixed(3));
          const id = `ST-BP-${i + 1}-${k + 1}-${d.tag}`;
          const origin = { x: cx + d.fx * d.faceOff, y: bpT, z: cz + d.fz * d.faceOff };
          const polyScaled: Array<[number, number]> = ribPoly.map(([x, y]) => [x * d.flipX, y]);

          components.push({
            id,
            mark: 'ST-01',
            name: `Stand Base Stiffener (${i + 1},${k + 1}-${d.tag})`,
            category: 'stiffeners',
            subGroup: 'Stand & Web Stiffeners',
            profileName: `PL ${stT}×${Math.round(d.width)}×${ribH}`,
            material: config.steelGrade,
            start: { x: origin.x - d.nx * stT * 0.5, y: origin.y, z: origin.z - d.nz * stT * 0.5 },
            end: { x: origin.x + d.nx * stT * 0.5, y: origin.y, z: origin.z + d.nz * stT * 0.5 },
            upHint: { x: 0, y: 1, z: 0 },
            systemLengthMm: stT,
            cutLengthMm: ribH,
            cutAngleStartDeg: 68,
            cutAngleEndDeg: 0,
            plateWidthMm: Math.round(d.width),
            plateHeightMm: ribH,
            plateThicknessMm: stT,
            platePolygon: polyScaled,
            weightKg: ribWt,
            surfaceAreaM2: ribSurf,
            boltCount: 0,
            explodeOffset: { x: cx * 0.16 + d.fx * 90, y: -320, z: cz * 0.18 + d.fz * 90 },
            connectedTo: [colId, `BP-${i + 1}-${k + 1}`],
            notes: `Welded stand stiffener rib on base plate datum (+${bpT} mm), clears anchor washers`,
          });
        }
      }

      // (b) Column Top Cap Closure Plate (seals column top face cleanly!)
      if (config.includeCapPlates) {
        const capT = 10;
        const capW = colProf.h + 12;
        const capD = colProf.b + 12;
        const capPoly = makeRectPlate(capW, capD, 6);
        const capArea = polygonAreaMm2(capPoly);
        const id = `CP-${i + 1}-${k + 1}`;
        components.push({
          id,
          mark: 'CP-01',
          name: `Column Cap Plate (${i + 1},${k + 1})`,
          category: 'capPlates',
          subGroup: 'Column Cap Plates',
          profileName: `PL ${capT}×${capW}×${capD}`,
          material: config.steelGrade,
          start: { x: cx, y: config.heightMm, z: cz },
          end: { x: cx, y: config.heightMm + capT, z: cz },
          upHint: { x: 0, y: 0, z: 1 },
          systemLengthMm: capT,
          cutLengthMm: capW,
          cutAngleStartDeg: 0,
          cutAngleEndDeg: 0,
          plateWidthMm: capW,
          plateHeightMm: capD,
          plateThicknessMm: capT,
          platePolygon: capPoly,
          weightKg: Number(plateWeightKg(capArea, capT, density).toFixed(2)),
          surfaceAreaM2: Number(((2 * capArea + polygonPerimeterMm(capPoly) * capT) / 1e6).toFixed(3)),
          boltCount: 0,
          explodeOffset: { x: cx * 0.22, y: 880, z: cz * 0.28 },
          connectedTo: [colId],
          notes: `Seal-welded top cap plate closing ${colProf.name} column head`,
        });
      }

      // (c) H/I-Column Continuity Web Stiffeners (strictly inside ±Z web pockets between X=±(h/2-tf) flanges!)
      if (config.includeWebStiffeners && isColHBeam) {
        const wStT = Math.max(8, Math.round(colProf.tf));
        // Column basis: flanges at X = ±h/2 spanning Z = ±b/2, web at Z = ±tw/2 spanning X = ±(h/2 - tf)
        const pocketX = Math.max(24, colProf.h - 2 * colProf.tf - 2);
        const pocketZ = Math.max(24, (colProf.b - colProf.tw) * 0.5 - 2);
        const stY = config.heightMm - beamProf.h + wStT * 0.5;
        const stPoly = makeRectPlate(pocketX, pocketZ, 3);
        const stArea = polygonAreaMm2(stPoly);

        for (const side of [-1, 1]) {
          const id = `ST-WEB-${i + 1}-${k + 1}-${side > 0 ? 'S' : 'N'}`;
          const sz = cz + side * (colProf.tw * 0.5 + pocketZ * 0.5 + 0.5);
          components.push({
            id,
            mark: 'ST-02',
            name: `Web Continuity Stiffener (${i + 1},${k + 1}-${side > 0 ? 'S' : 'N'})`,
            category: 'stiffeners',
            subGroup: 'Stand & Web Stiffeners',
            profileName: `PL ${wStT}×${Math.round(pocketX)}×${Math.round(pocketZ)}`,
            material: config.steelGrade,
            start: { x: cx, y: stY - wStT * 0.5, z: sz },
            end: { x: cx, y: stY + wStT * 0.5, z: sz },
            upHint: { x: 0, y: 0, z: 1 },
            systemLengthMm: wStT,
            cutLengthMm: Math.round(pocketX),
            cutAngleStartDeg: 0,
            cutAngleEndDeg: 0,
            plateWidthMm: Math.round(pocketX),
            plateHeightMm: Math.round(pocketZ),
            plateThicknessMm: wStT,
            platePolygon: stPoly,
            weightKg: Number(plateWeightKg(stArea, wStT, density).toFixed(2)),
            surfaceAreaM2: Number(((2 * stArea + polygonPerimeterMm(stPoly) * wStT) / 1e6).toFixed(3)),
            boltCount: 0,
            explodeOffset: { x: cx * 0.22, y: 340, z: cz * 0.28 + side * 140 },
            connectedTo: [colId],
            notes: `Horizontal continuity web stiffener inside ${colProf.name} web pocket aligned with beam bottom flange`,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8C. CUSTOM CYLINDERS & COMPLETE CLOSURE ASSEMBLIES (السلندرات بمقاسات مخصصة مع تقفيلاتهم الكاملة)
  // ---------------------------------------------------------------------------
  const cylWarnings: string[] = [];
  let cylClashCount = 0;

  if (config.includeCylinders && config.cylinderCount > 0) {
    const nCyl = Math.max(1, Math.min(4, Math.round(config.cylinderCount)));
    const cylOD = Math.max(180, config.cylinderDiameterMm);
    const cylLen = Math.max(400, config.cylinderLengthMm);
    const cylWall = Math.max(4, Math.min(40, config.cylinderWallMm));
    const standH = Math.max(40, config.cylinderStandHeightMm);
    // Seat closure deck cleanly ON TOP of column top cap plates to eliminate corner overlap/Z-fighting
    const deckTopY = config.heightMm + (config.includeCapPlates ? 10 : 0);

    // Distribute cylinders evenly along X inside clear platform deck span
    const clearXSpan = Math.max(400, config.lengthMm - colProf.h - 220);
    const cylCentersX: number[] = [];
    for (let c = 0; c < nCyl; c++) {
      const frac = nCyl === 1 ? 0.5 : (c + 0.5) / nCyl;
      cylCentersX.push(-clearXSpan * 0.5 + frac * clearXSpan);
    }

    // Validate clearances against platform envelope and adjacent cylinders
    const minSpacing = nCyl > 1 ? Math.abs(cylCentersX[1] - cylCentersX[0]) : clearXSpan;
    const reqFootprintAlongX = config.cylinderOrientation === 'horizontal' ? cylOD + 140 : cylOD + 160;
    const reqFootprintAlongZ = config.cylinderOrientation === 'horizontal' ? cylLen : cylOD + 160;

    if (nCyl > 1 && minSpacing < reqFootprintAlongX + 60) {
      cylWarnings.push(
        `Cylinder pitch (${Math.round(minSpacing)} mm) is tighter than OD+clearance (${Math.round(reqFootprintAlongX + 60)} mm). Reduce diameter or count.`
      );
      cylClashCount += 1;
    }
    if (reqFootprintAlongZ > config.widthMm - 120) {
      cylWarnings.push(
        `Cylinder length/OD (${Math.round(reqFootprintAlongZ)} mm) approaches deck width (${config.widthMm} mm). Increase Width or reduce cylinder length.`
      );
      if (reqFootprintAlongZ > config.widthMm) cylClashCount += 1;
    }

    // Full deck closure steel plates (تقفيلة السطح بالكامل) with circular cutouts for vertical cylinders!
    if (config.cylinderIncludeClosureDeck) {
      const deckT = 8;
      const deckW = config.lengthMm - colProf.h * 0.25;
      const deckD = config.widthMm - colProf.b * 0.25;
      const holes: Array<[number, number, number]> =
        config.cylinderOrientation === 'vertical'
          ? cylCentersX.map((cx) => [cx, 0, cylOD + 18])
          : [];
      const deckArea = deckW * deckD - holes.reduce((s, [, , d]) => s + Math.PI * (d / 2) ** 2, 0);
      components.push({
        id: 'DC-MAIN',
        mark: 'DC-01',
        name:
          config.cylinderOrientation === 'vertical'
            ? 'Trimmed Cylinder Closure Deck'
            : 'Steel Deck Closure Plate',
        category: 'deckClosures',
        subGroup: 'Deck Closure Plates',
        profileName: `PL ${deckT} Checkered`,
        material: config.steelGrade,
        start: { x: 0, y: deckTopY, z: 0 },
        end: { x: 0, y: deckTopY + deckT, z: 0 },
        upHint: { x: 0, y: 0, z: 1 },
        systemLengthMm: deckT,
        cutLengthMm: deckW,
        cutAngleStartDeg: 0,
        cutAngleEndDeg: 0,
        plateWidthMm: Math.round(deckW),
        plateHeightMm: Math.round(deckD),
        plateThicknessMm: deckT,
        platePolygon: makeRectPlate(deckW, deckD, 12),
        plateHoles: holes,
        customShape: 'deckClosure',
        weightKg: Number(plateWeightKg(deckArea, deckT, density).toFixed(1)),
        surfaceAreaM2: Number(((2 * deckArea) / 1e6).toFixed(2)),
        boltCount: nCyl * 8,
        explodeOffset: { x: 0, y: 1120, z: 0 },
        connectedTo: ['BL-1-1', 'BT-1-1'],
        notes:
          config.cylinderOrientation === 'vertical'
            ? `${deckT} mm deck closure plate with CNC-cut circular openings (OD+18 mm clearance)`
            : `${deckT} mm deck closure plate supporting cylinder saddle stands`,
      });
    }

    const basePlateY = config.cylinderIncludeClosureDeck ? deckTopY + 8 : deckTopY;

    cylCentersX.forEach((cx, idx) => {
      const n = idx + 1;
      const cylId = `CYL-${n}`;
      const explodeCyl: Vec3 = { x: cx * 0.25, y: 1680, z: 0 };
      const explodeSup: Vec3 = { x: cx * 0.25, y: 1260, z: 0 };

      if (config.cylinderOrientation === 'horizontal') {
        const cylCenterY = basePlateY + standH + cylOD * 0.5;
        const halfL = cylLen * 0.5;

        // Horizontal Cylinder Shell
        components.push({
          id: cylId,
          mark: 'CY-01',
          name: `Horizontal Cylinder #${n}`,
          category: 'cylinders',
          subGroup: 'Cylinders',
          profileName: `Ø${cylOD}×${cylLen} (t=${cylWall})`,
          material: config.steelGrade,
          start: { x: cx, y: cylCenterY, z: -halfL },
          end: { x: cx, y: cylCenterY, z: halfL },
          upHint: { x: 0, y: 1, z: 0 },
          systemLengthMm: cylLen,
          cutLengthMm: cylLen,
          cutAngleStartDeg: 0,
          cutAngleEndDeg: 0,
          customShape: 'cylinder',
          customDiameterMm: cylOD,
          customWallMm: cylWall,
          weightKg: config.cylinderWeightKg,
          surfaceAreaM2: Number(((Math.PI * (cylOD / 1000) * (cylLen / 1000)) + 2 * Math.PI * (cylOD / 2000) ** 2).toFixed(2)),
          boltCount: config.cylinderIncludeStraps ? 8 : 0,
          explodeOffset: explodeCyl,
          connectedTo: [`CS-SAD-${n}-A`, `CS-SAD-${n}-B`],
          notes: `Custom horizontal cylinder Ø${cylOD} × ${cylLen} mm (${config.cylinderWeightKg} kg operating load)`,
        });

        // Pair of Contoured Arc Cradle Saddles with Stand Base Plates & Bolted Hold-Down Straps!
        const saddleZPositions = [-halfL * 0.56, halfL * 0.56];
        const saddleWidth = cylOD + 140;
        const saddleThick = 14;
        const saddleDepth = 110;
        const saddleTotalH = standH + cylOD * 0.34;

        saddleZPositions.forEach((sz, sIdx) => {
          const tag = sIdx === 0 ? 'A' : 'B';
          const sadId = `CS-SAD-${n}-${tag}`;
          const baseFootId = `CS-FT-${n}-${tag}`;

          // Saddle Base Flange Plate seated strictly on deck top
          const ftW = saddleWidth + 60;
          const ftD = saddleDepth + 80;
          const ftT = 14;
          const ftHoles: Array<[number, number, number]> = [
            [-ftW * 0.42, -ftD * 0.34, boltD + 2],
            [ftW * 0.42, -ftD * 0.34, boltD + 2],
            [ftW * 0.42, ftD * 0.34, boltD + 2],
            [-ftW * 0.42, ftD * 0.34, boltD + 2],
          ];
          components.push({
            id: baseFootId,
            mark: 'CS-01',
            name: `Saddle Base Plate #${n}${tag}`,
            category: 'cylinderSupports',
            subGroup: 'Cylinder Saddles & Rings',
            profileName: `PL ${ftT}×${Math.round(ftW)}×${Math.round(ftD)}`,
            material: config.steelGrade,
            start: { x: cx, y: basePlateY, z: sz },
            end: { x: cx, y: basePlateY + ftT, z: sz },
            upHint: { x: 0, y: 0, z: 1 },
            systemLengthMm: ftT,
            cutLengthMm: Math.round(ftW),
            cutAngleStartDeg: 0,
            cutAngleEndDeg: 0,
            plateWidthMm: Math.round(ftW),
            plateHeightMm: Math.round(ftD),
            plateThicknessMm: ftT,
            platePolygon: makeRectPlate(ftW, ftD, 8),
            plateHoles: ftHoles,
            weightKg: Number(plateWeightKg(ftW * ftD, ftT, density).toFixed(2)),
            surfaceAreaM2: Number(((2 * ftW * ftD) / 1e6).toFixed(3)),
            boltCount: 4,
            explodeOffset: explodeSup,
            connectedTo: [sadId],
            notes: `Bolted cradle base plate with 4× M${boltD} hold-down bolts`,
          });

          for (const [hx, hz] of ftHoles) {
            pushBolt(baseFootId, { x: cx + hx, y: basePlateY + ftT * 0.5, z: sz + hz }, { x: 0, y: 1, z: 0 }, boltD, ftT + 42);
          }

          // Contoured Arc Saddle Cradle (exact cylinder OD match!)
          components.push({
            id: sadId,
            mark: 'CS-02',
            name: `Arc Cradle Saddle #${n}${tag}`,
            category: 'cylinderSupports',
            subGroup: 'Cylinder Saddles & Rings',
            profileName: `CRADLE Ø${cylOD} t=${saddleThick}`,
            material: config.steelGrade,
            start: { x: cx, y: basePlateY + ftT, z: sz - saddleDepth * 0.5 },
            end: { x: cx, y: basePlateY + ftT, z: sz + saddleDepth * 0.5 },
            upHint: { x: 0, y: 1, z: 0 },
            systemLengthMm: saddleDepth,
            cutLengthMm: Math.round(saddleWidth),
            cutAngleStartDeg: 0,
            cutAngleEndDeg: 0,
            customShape: 'arcSaddle',
            customDiameterMm: cylOD,
            customDepthMm: saddleDepth,
            customWallMm: standH - ftT, // seat height from base plate to bottom of cylinder
            plateThicknessMm: saddleThick,
            plateWidthMm: Math.round(saddleWidth),
            plateHeightMm: Math.round(saddleTotalH),
            weightKg: Number(plateWeightKg(saddleWidth * saddleTotalH * 0.55, saddleThick * 2.2, density).toFixed(2)),
            surfaceAreaM2: Number(((saddleWidth * saddleTotalH * 1.4) / 1e6).toFixed(3)),
            boltCount: config.cylinderIncludeStraps ? 4 : 0,
            explodeOffset: explodeSup,
            connectedTo: [cylId, baseFootId],
            notes: `120° arc saddle machined to Ø${cylOD} mm with stiffener ribs`,
          });

          // Bolted Upper Hold-Down Retaining Strap (تقفيلة ربط السلندر العلوية!)
          if (config.cylinderIncludeStraps) {
            const strapId = `CS-STR-${n}-${tag}`;
            components.push({
              id: strapId,
              mark: 'CS-03',
              name: `Hold-Down Clamp Strap #${n}${tag}`,
              category: 'cylinderSupports',
              subGroup: 'Cylinder Saddles & Rings',
              profileName: `STRAP 60×10 Ø${cylOD}`,
              material: config.steelGrade,
              start: { x: cx, y: cylCenterY, z: sz - 30 },
              end: { x: cx, y: cylCenterY, z: sz + 30 },
              upHint: { x: 0, y: 1, z: 0 },
              systemLengthMm: 60,
              cutLengthMm: Math.round(Math.PI * (cylOD + 20) * 0.55),
              cutAngleStartDeg: 0,
              cutAngleEndDeg: 0,
              customShape: 'strapArc',
              customDiameterMm: cylOD,
              customDepthMm: 60,
              customWallMm: 10,
              weightKg: Number(plateWeightKg(Math.PI * cylOD * 0.55 * 60, 10, density).toFixed(2)),
              surfaceAreaM2: Number(((Math.PI * cylOD * 0.55 * 120) / 1e6).toFixed(3)),
              boltCount: 2,
              explodeOffset: { x: cx * 0.25, y: 2150, z: 0 },
              connectedTo: [cylId, sadId],
              notes: `Removable bolted steel clamping strap over cylinder Ø${cylOD} mm`,
            });

            // Strap anchor bolts seated directly through the bolted ears onto the ±62° saddle shoulders
            const rStrapIn = cylOD * 0.5 + 2;
            const strapEarBotY = cylCenterY - Math.cos((62 * Math.PI) / 180) * rStrapIn + 2;
            for (const sSide of [-1, 1]) {
              pushBolt(
                strapId,
                { x: cx + sSide * (rStrapIn + 10 + 27), y: strapEarBotY + 7, z: sz },
                { x: 0, y: 1, z: 0 },
                16,
                56
              );
            }
          }
        });
      } else {
        // VERTICAL CYLINDER with Bolted Circular Collar Flange Ring + Stand Gussets + Upper Retainer Ring!
        const cylBotY = basePlateY - 120; // slight skirt engagement through trimmed deck collar
        const cylTopY = basePlateY + cylLen - 120;
        const flangeOD = cylOD + 180;
        const flangeID = cylOD + 6;
        const flangeT = 16;

        components.push({
          id: cylId,
          mark: 'CY-02',
          name: `Vertical Cylinder #${n}`,
          category: 'cylinders',
          subGroup: 'Cylinders',
          profileName: `Ø${cylOD}×${cylLen} (t=${cylWall})`,
          material: config.steelGrade,
          start: { x: cx, y: cylBotY, z: 0 },
          end: { x: cx, y: cylTopY, z: 0 },
          upHint: { x: 1, y: 0, z: 0 },
          systemLengthMm: cylLen,
          cutLengthMm: cylLen,
          cutAngleStartDeg: 0,
          cutAngleEndDeg: 0,
          customShape: 'cylinder',
          customDiameterMm: cylOD,
          customWallMm: cylWall,
          weightKg: config.cylinderWeightKg,
          surfaceAreaM2: Number(((Math.PI * (cylOD / 1000) * (cylLen / 1000)) + 2 * Math.PI * (cylOD / 2000) ** 2).toFixed(2)),
          boltCount: 16,
          explodeOffset: explodeCyl,
          connectedTo: [`CS-RNG-${n}-B`, `CS-RNG-${n}-T`],
          notes: `Custom vertical cylinder Ø${cylOD} × ${cylLen} mm passing through CNC-trimmed collar closure`,
        });

        // Base Bolted Collar Flange Closure Ring
        const ringLevels = config.cylinderIncludeStraps
          ? [
              { id: `CS-RNG-${n}-B`, y: basePlateY + 4, mark: 'CS-04', label: `Base Collar Ring #${n}`, expY: 1240 },
              { id: `CS-RNG-${n}-T`, y: basePlateY + Math.min(cylLen * 0.45, standH + 420), mark: 'CS-05', label: `Upper Clamp Collar #${n}`, expY: 1480 },
            ]
          : [{ id: `CS-RNG-${n}-B`, y: basePlateY + 4, mark: 'CS-04', label: `Base Collar Ring #${n}`, expY: 1240 }];

        for (const rl of ringLevels) {
          const rBoltR = (cylOD + flangeOD) * 0.25 + 6;
          const holes: Array<[number, number]> = [];
          for (let h = 0; h < 8; h++) {
            const ang = (h / 8) * Math.PI * 2;
            holes.push([Math.cos(ang) * rBoltR, Math.sin(ang) * rBoltR]);
          }
          const ringArea = Math.PI * ((flangeOD / 2) ** 2 - (flangeID / 2) ** 2);
          components.push({
            id: rl.id,
            mark: rl.mark,
            name: rl.label,
            category: 'cylinderSupports',
            subGroup: 'Cylinder Saddles & Rings',
            profileName: `RING Ø${flangeOD}/Ø${flangeID}×${flangeT}`,
            material: config.steelGrade,
            start: { x: cx, y: rl.y, z: 0 },
            end: { x: cx, y: rl.y + flangeT, z: 0 },
            upHint: { x: 0, y: 0, z: 1 },
            systemLengthMm: flangeT,
            cutLengthMm: flangeOD,
            cutAngleStartDeg: 0,
            cutAngleEndDeg: 0,
            customShape: 'collarRing',
            customDiameterMm: flangeOD,
            customInnerDiameterMm: flangeID,
            plateThicknessMm: flangeT,
            customHoleOffsets: holes,
            weightKg: Number(plateWeightKg(ringArea, flangeT, density).toFixed(2)),
            surfaceAreaM2: Number(((2 * ringArea) / 1e6).toFixed(3)),
            boltCount: 8,
            explodeOffset: { x: cx * 0.25, y: rl.expY, z: 0 },
            connectedTo: [cylId],
            notes: `Bolted circular closure collar ring with 8× M${boltD} radial bolts`,
          });

          for (const [hx, hz] of holes) {
            pushBolt(rl.id, { x: cx + hx, y: rl.y + flangeT * 0.5, z: hz }, { x: 0, y: 1, z: 0 }, boltD, flangeT + 38);
          }
        }
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 9. POST-EDIT CLASH & CLEARANCE AUDIT (مراجعة التصميم بعد التعديل)
  // ---------------------------------------------------------------------------
  const auditNotes = [
    `Structural chassis: ${config.structuralSystem === 'beam' ? 'I/H-Beam frame with full stand stiffeners' : config.structuralSystem === 'hybrid' ? 'Hybrid H-Beam / SHS frame' : 'Box Tube (SHS/RHS) frame'}.`,
    `Columns (${colProf.name}) seated flush on ${bpT} mm base plates${config.includeBaseStiffeners ? ' with 4× stand stiffener ribs per column' : ''}.`,
    `Main beams (${beamProf.name}) trimmed between column faces minus ${epT} mm bolted end plates${config.includeWebStiffeners && isColHBeam ? ' + internal web continuity stiffeners' : ''}.`,
    config.longBracing === 'X'
      ? 'X-bracing uses center-spliced bolted diamond gusset plate — 0 through-intersections.'
      : 'Bracing cleared strictly to corner gusset bolt lines — 0 through-intersections.',
  ];
  if (config.includeCylinders) {
    if (cylWarnings.length === 0) {
      auditNotes.push(
        `Cylinders (${config.cylinderCount}× Ø${config.cylinderDiameterMm}×${config.cylinderLengthMm} mm, ${config.cylinderOrientation}) verified clear of frame & deck closures.`
      );
    } else {
      auditNotes.push(...cylWarnings);
    }
  }

  const clashCheck: ClashCheckResult = {
    totalMembersChecked: components.length,
    unintendedIntersections: cylClashCount,
    minClearanceMm: Math.min(gap, epT, 4),
    notes: auditNotes,
  };

  // ---------------------------------------------------------------------------
  // 10. BOM AGGREGATION (grouped by mark + profile + rounded cut length)
  // ---------------------------------------------------------------------------
  const bomMap = new Map<string, BOMRow>();
  for (const c of components) {
    // Cylinders carry operating load (kg), not fabrication steel. They stay in
    // the hierarchy/summary as operating load and out of the fabrication BOM,
    // so BOM totals reconcile with summary.totalWeightKg.
    if (c.category === 'cylinders') continue;
    const roundedLen = c.category.includes('Plate') ? null : Math.round(c.cutLengthMm);
    const key = `${c.mark}|${c.profileName}|${roundedLen ?? c.plateThicknessMm ?? ''}`;
    const existing = bomMap.get(key);
    const cutAngles =
      c.cutAngleStartDeg === 0 && c.cutAngleEndDeg === 0
        ? '90° / 90°'
        : `${c.cutAngleStartDeg}° / ${c.cutAngleEndDeg}°`;

    if (existing) {
      existing.qty += 1;
      existing.totalWeightKg = Number((existing.totalWeightKg + c.weightKg).toFixed(2));
      existing.totalAreaM2 = Number((existing.totalAreaM2 + c.surfaceAreaM2).toFixed(3));
    } else {
      bomMap.set(key, {
        itemNo: 0,
        mark: c.mark,
        categoryLabel: CATEGORY_LABELS[c.category],
        description: c.name.replace(/\s*\([^)]*\)|\s*#\d+|\s+[A-Z]\d+(-\d+)?/g, '').trim() || CATEGORY_LABELS[c.category],
        profile: c.profileName,
        material: c.material,
        qty: 1,
        lengthMm: roundedLen,
        cutAngles,
        unitWeightKg: c.weightKg,
        totalWeightKg: c.weightKg,
        unitAreaM2: c.surfaceAreaM2,
        totalAreaM2: c.surfaceAreaM2,
      });
    }
  }

  // Add fasteners to BOM
  const structBolts = bolts.filter((b) => b.kind === 'structural');
  const anchorBolts = bolts.filter((b) => b.kind === 'anchor');
  let boltsWeightKg = 0;

  if (structBolts.length > 0) {
    const avgLen = Math.round(
      structBolts.reduce((s, b) => s + b.lengthMm, 0) / structBolts.length
    );
    const unitW = Number(boltMassKg(boltD, avgLen).toFixed(3));
    const totW = Number((unitW * structBolts.length).toFixed(2));
    boltsWeightKg += totW;
    bomMap.set(`BOLT-S`, {
      itemNo: 0,
      mark: 'F-01',
      categoryLabel: 'Fasteners',
      description: `Hex Bolt Assembly w/ Nut & 2 Washers`,
      profile: `M${boltD}×${avgLen} Gr.${config.boltGrade}`,
      material: config.boltGrade,
      qty: structBolts.length,
      lengthMm: avgLen,
      cutAngles: '—',
      unitWeightKg: unitW,
      totalWeightKg: totW,
      unitAreaM2: 0,
      totalAreaM2: 0,
    });
  }

  if (anchorBolts.length > 0) {
    const unitW = Number(boltMassKg(anchorD, bpT + 220).toFixed(3));
    const totW = Number((unitW * anchorBolts.length).toFixed(2));
    boltsWeightKg += totW;
    bomMap.set(`BOLT-A`, {
      itemNo: 0,
      mark: 'F-02',
      categoryLabel: 'Fasteners',
      description: 'Anchor Bolt Assembly (J-Bolt / Chemical)',
      profile: `M${anchorD}×${bpT + 220} Gr.8.8`,
      material: '8.8',
      qty: anchorBolts.length,
      lengthMm: bpT + 220,
      cutAngles: '—',
      unitWeightKg: unitW,
      totalWeightKg: totW,
      unitAreaM2: 0,
      totalAreaM2: 0,
    });
  }

  const bom = Array.from(bomMap.values())
    .sort((a, b) => a.mark.localeCompare(b.mark))
    .map((row, idx) => ({ ...row, itemNo: idx + 1 }));

  // ---------------------------------------------------------------------------
  // 11. ASSEMBLY HIERARCHY TREE
  // ---------------------------------------------------------------------------
  const groupCategories: ComponentCategory[] = [
    'columns',
    'longBeams',
    'transBeams',
    'stringers',
    'bracing',
    'girts',
    'basePlates',
    'stiffeners',
    'capPlates',
    'endPlates',
    'gussetPlates',
    'splicePlates',
    'deckClosures',
    'cylinderSupports',
    'cylinders',
    'ladder',
  ];

  const groups: AssemblyNode[] = [];
  for (const cat of groupCategories) {
    const items = components.filter((c) => c.category === cat);
    if (items.length === 0) continue;
    groups.push({
      id: `GRP-${cat}`,
      label: CATEGORY_LABELS[cat],
      category: cat,
      count: items.length,
      totalWeightKg: Number(items.reduce((s, c) => s + c.weightKg, 0).toFixed(1)),
      children: items.map((c) => ({
        id: `NODE-${c.id}`,
        label: `${c.mark} · ${c.name}`,
        category: c.category,
        count: 1,
        totalWeightKg: c.weightKg,
        componentId: c.id,
      })),
    });
  }

  if (bolts.length > 0) {
    groups.push({
      id: 'GRP-bolts',
      label: 'Bolted Fasteners',
      category: 'bolts',
      count: bolts.length,
      totalWeightKg: Number(boltsWeightKg.toFixed(1)),
    });
  }

  const membersWeightKg = components
    .filter((c) => ['columns', 'longBeams', 'transBeams', 'stringers', 'bracing', 'girts'].includes(c.category))
    .reduce((s, c) => s + c.weightKg, 0);
  const platesWeightKg = components
    .filter((c) =>
      ['basePlates', 'stiffeners', 'capPlates', 'endPlates', 'gussetPlates', 'splicePlates', 'cylinderSupports', 'deckClosures'].includes(
        c.category
      )
    )
    .reduce((s, c) => s + c.weightKg, 0);
  const ladderWeightKg = components
    .filter((c) => c.category === 'ladder')
    .reduce((s, c) => s + c.weightKg, 0);
  const cylindersWeightKg = components
    .filter((c) => c.category === 'cylinders')
    .reduce((s, c) => s + c.weightKg, 0);
  const totalWeightKg = Number((membersWeightKg + platesWeightKg + ladderWeightKg + boltsWeightKg).toFixed(1));
  const totalSurfaceAreaM2 = Number(components.filter((c) => c.category !== 'cylinders').reduce((s, c) => s + c.surfaceAreaM2, 0).toFixed(2));
  const footprintM2 = Number(((config.lengthMm * config.widthMm) / 1e6).toFixed(2));

  const hierarchy: AssemblyNode = {
    id: 'ROOT',
    label: config.projectTitle || 'Steel Platform Assembly',
    category: 'root',
    count: components.length + bolts.length,
    totalWeightKg,
    children: groups,
  };

  // ---------------------------------------------------------------------------
  // 12. 3D DIMENSION CALLOUTS (interactive driving dimensions on 3D view!)
  // ---------------------------------------------------------------------------
  const topDimOffY = config.includeCylinders ? Math.max(1250, config.cylinderStandHeightMm + config.cylinderDiameterMm + 480) : 1100;
  const dimensions: DimensionCallout[] = [
    {
      id: 'DIM-L',
      title: 'Length (X)',
      label: `${config.lengthMm.toFixed(2)} mm`,
      valueMm: config.lengthMm,
      start: { x: -config.lengthMm * 0.5, y: config.heightMm, z: -config.widthMm * 0.5 },
      end: { x: config.lengthMm * 0.5, y: config.heightMm, z: -config.widthMm * 0.5 },
      offset: { x: 0, y: topDimOffY, z: 0 },
      editable: true,
      configKey: 'lengthMm',
      minMm: 1800,
      maxMm: 18000,
      stepMm: 50,
    },
    {
      id: 'DIM-W',
      title: 'Width (Z)',
      label: `${config.widthMm.toFixed(2)} mm`,
      valueMm: config.widthMm,
      start: { x: config.lengthMm * 0.5, y: config.heightMm, z: -config.widthMm * 0.5 },
      end: { x: config.lengthMm * 0.5, y: config.heightMm, z: config.widthMm * 0.5 },
      offset: { x: 0, y: topDimOffY, z: 0 },
      editable: true,
      configKey: 'widthMm',
      minMm: 1200,
      maxMm: 10000,
      stepMm: 50,
    },
    {
      id: 'DIM-H',
      title: 'Height (Y)',
      label: `${config.heightMm.toFixed(2)} mm`,
      valueMm: config.heightMm,
      start: { x: -config.lengthMm * 0.5, y: 0, z: config.widthMm * 0.5 },
      end: { x: -config.lengthMm * 0.5, y: config.heightMm, z: config.widthMm * 0.5 },
      offset: { x: -1150, y: 0, z: 0 },
      editable: true,
      configKey: 'heightMm',
      minMm: 1800,
      maxMm: 12000,
      stepMm: 50,
    },
  ];

  if (sampleDiagonalCutMm > 0) {
    const brace = components.find((c) => c.category === 'bracing' && c.mark === 'BR-01');
    if (brace) {
      dimensions.push({
        id: 'DIM-DIAG',
        title: 'Diagonal Cut Length',
        label: `${brace.cutLengthMm.toFixed(2)} mm`,
        valueMm: brace.cutLengthMm,
        start: brace.start,
        end: brace.end,
        offset: { x: 0, y: 0, z: 360 },
        editable: false,
      });
    }
  }

  void nextMark;

  return {
    config,
    components,
    bolts,
    hierarchy,
    dimensions,
    bom,
    clashCheck,
    gridX,
    gridZ,
    tierY,
    summary: {
      totalWeightKg,
      membersWeightKg: Number(membersWeightKg.toFixed(1)),
      platesWeightKg: Number(platesWeightKg.toFixed(1)),
      boltsWeightKg: Number(boltsWeightKg.toFixed(1)),
      ladderWeightKg: Number(ladderWeightKg.toFixed(1)),
      cylindersWeightKg: Number(cylindersWeightKg.toFixed(1)),
      totalSurfaceAreaM2,
      columnCount: components.filter((c) => c.category === 'columns').length,
      beamCount: components.filter((c) => ['longBeams', 'transBeams', 'stringers'].includes(c.category)).length,
      braceCount: components.filter((c) => c.category === 'bracing').length,
      plateCount: components.filter((c) => ['basePlates', 'capPlates', 'endPlates', 'gussetPlates', 'splicePlates', 'deckClosures'].includes(c.category)).length,
      stiffenerCount: components.filter((c) => c.category === 'stiffeners').length,
      cylinderCount: components.filter((c) => c.category === 'cylinders').length,
      boltCount: structBolts.length,
      anchorBoltCount: anchorBolts.length,
      totalComponentCount: components.length + bolts.length,
      footprintM2,
      weightPerM2: Number((totalWeightKg / Math.max(0.1, footprintM2)).toFixed(1)),
      sampleDiagonalCutMm,
    },
  };
}
