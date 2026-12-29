export type ProfileFamily = 'SHS' | 'RHS' | 'HEA' | 'HEB' | 'IPE' | 'UPN' | 'L';

export interface SteelProfile {
  id: string;
  name: string;
  family: ProfileFamily;
  /** Depth (vertical height of section in standard orientation) in mm */
  h: number;
  /** Width (flange/horizontal width) in mm */
  b: number;
  /** Web thickness in mm */
  tw: number;
  /** Flange or wall thickness in mm */
  tf: number;
  /** Root/corner radius in mm */
  r: number;
  /** Cross-sectional area in mm² */
  area: number;
  /** Linear mass in kg/m */
  massPerM: number;
  /** Major moment of inertia Ix in mm⁴ */
  Ix: number;
  /** Minor moment of inertia Iy in mm⁴ */
  Iy: number;
  /** Elastic section modulus Wx in mm³ */
  Wx: number;
  /** Elastic section modulus Wy in mm³ */
  Wy: number;
  /** Plastic section modulus Wpx in mm³ */
  Wpx: number;
  /** Radius of gyration ix in mm */
  ix: number;
  /** Radius of gyration iy in mm */
  iy: number;
  /** Shear area Avz in mm² */
  Avz: number;
  /** Outer perimeter for painting surface area in mm */
  perimeter: number;
}

export type SteelGradeId = 'S235' | 'S275' | 'S355' | 'A36' | 'A992';

export interface SteelGrade {
  id: SteelGradeId;
  name: string;
  standard: string;
  fy: number; // Yield strength MPa
  fu: number; // Ultimate tensile strength MPa
  E: number; // Elastic modulus MPa
  G: number; // Shear modulus MPa
  density: number; // kg/m³
}

export type EngineeringCode = 'EC3' | 'AISC360' | 'BS5950';

export type BracingArrangement = 'X' | 'X_OFFSET' | 'SINGLE_DIAG' | 'K_BRACE' | 'NONE';

export type BoltGrade = '8.8' | '10.9' | 'A325';

export type SteelFinish = 'graphite' | 'galvanized' | 'primer' | 'navy';

export type StructuralSystem = 'box' | 'beam' | 'hybrid';

export type CylinderOrientation = 'vertical' | 'horizontal';

export interface PlatformConfig {
  // Structural system switch (علب SHS/RHS vs قمر I/H-Beam مع الـ Stand vs هجين)
  structuralSystem: StructuralSystem;

  // Primary envelope dimensions in millimeters
  lengthMm: number; // X axis overall
  widthMm: number; // Z axis overall
  heightMm: number; // Y axis overall (bottom of base plate to top of deck beam)

  // Bay distribution
  autoBays: boolean;
  baysX: number; // longitudinal bays
  baysZ: number; // transverse bays
  tiersY: number; // vertical bracing tiers
  endGirtRows: number; // intermediate horizontal girts on end frames
  deckStringers: number; // interior longitudinal deck beams

  // Structural profiles (profile IDs)
  columnProfileId: string;
  mainBeamProfileId: string; // longitudinal & transverse top perimeter beams
  subBeamProfileId: string; // deck internal stringers
  braceProfileId: string;
  girtProfileId: string;

  // Bracing & accessories
  longBracing: BracingArrangement;
  transBracing: BracingArrangement;
  includeEndGirts: boolean;
  includeLadder: boolean;
  includeDeckPlate: boolean; // steel closure deck plate

  // Stand & structural closures (تقفيلات الـ Stand والتدعيمات)
  includeBaseStiffeners: boolean; // triangular gusset ribs around base plates
  includeWebStiffeners: boolean; // continuity stiffeners on H/I columns & beam ends
  includeCapPlates: boolean; // top closure cap plates sealing columns

  // Custom Cylinders & Complete Closures (السلندرات بمقاسات مخصصة مع تقفيلاتهم الكاملة)
  includeCylinders: boolean;
  cylinderCount: number; // 1..4
  cylinderOrientation: CylinderOrientation;
  cylinderDiameterMm: number; // outer diameter OD
  cylinderLengthMm: number; // height (vertical) or length (horizontal)
  cylinderWallMm: number; // shell wall thickness
  cylinderStandHeightMm: number; // elevation offset above deck top
  cylinderWeightKg: number; // operating mass per cylinder (for engineering checks)
  cylinderIncludeStraps: boolean; // bolted clamping straps / hold-down rings
  cylinderIncludeClosureDeck: boolean; // trimmed top closure plates around cylinders

  // Connections & plate geometry (mm)
  basePlateThicknessMm: number;
  gussetThicknessMm: number;
  endPlateThicknessMm: number;
  boltDiameterMm: 16 | 20 | 24;
  boltGrade: BoltGrade;
  weldClearanceMm: number;

  // Engineering & materials
  steelGrade: SteelGradeId;
  designCode: EngineeringCode;
  liveLoadKpa: number; // kN/m²
  deadLoadKpa: number; // kN/m² (deck grating + equipment allowance)
  windPressureKpa: number; // kN/m² lateral wind load

  // Presentation
  finish: SteelFinish;
  projectTitle: string;
}

export type ComponentCategory =
  | 'columns'
  | 'longBeams'
  | 'transBeams'
  | 'stringers'
  | 'bracing'
  | 'girts'
  | 'basePlates'
  | 'stiffeners'
  | 'capPlates'
  | 'gussetPlates'
  | 'endPlates'
  | 'splicePlates'
  | 'cylinderSupports'
  | 'cylinders'
  | 'deckClosures'
  | 'bolts'
  | 'ladder';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BoltInstance {
  id: string;
  parentId: string;
  position: Vec3;
  normal: Vec3; // bolt axis direction (unit vector)
  diameterMm: number;
  lengthMm: number;
  grade: BoltGrade;
  kind: 'structural' | 'anchor';
}

export interface SteelComponent {
  id: string;
  mark: string;
  name: string;
  category: ComponentCategory;
  subGroup: string;
  profileId?: string;
  profileName: string;
  material: SteelGradeId;
  /** Exact 3D start/end points of the trimmed physical member (in mm) */
  start: Vec3;
  end: Vec3;
  /** Vector that defines the section's local "up / depth" orientation */
  upHint: Vec3;
  /** Theoretical node-to-node length (mm) */
  systemLengthMm: number;
  /** Actual fabrication cut length after end trimming (mm) */
  cutLengthMm: number;
  /** Start miter cut angle from square (deg) */
  cutAngleStartDeg: number;
  /** End miter cut angle from square (deg) */
  cutAngleEndDeg: number;
  /** Plate dimensions if plate component (mm) */
  plateWidthMm?: number;
  plateHeightMm?: number;
  plateThicknessMm?: number;
  /** Custom 2D polygon vertices in local XY plane (centered at 0,0) for gusset plates */
  platePolygon?: Array<[number, number]>;
  /** Exact hole positions in local XY plane for plates */
  plateHoles?: Array<[number, number, number]>; // [x, y, dia]
  /** Optional custom 3D primitive type for cylinders & contoured supports */
  customShape?: 'cylinder' | 'arcSaddle' | 'collarRing' | 'strapArc' | 'deckClosure';
  customDiameterMm?: number;
  customInnerDiameterMm?: number;
  customWallMm?: number;
  customDepthMm?: number;
  customHoleOffsets?: Array<[number, number]>;
  /** Calculated mass in kg */
  weightKg: number;
  /** Calculated surface area in m² */
  surfaceAreaM2: number;
  /** Connected bolt IDs */
  boltCount: number;
  /** Exploded view displacement vector (normalized direction * magnitude in mm) */
  explodeOffset: Vec3;
  /** Engineering utilization ratio assigned by structural solver */
  utilization?: number;
  /** Connected mark IDs for traceability */
  connectedTo: string[];
  /** Fabrication notes */
  notes: string;
  /** Internal flag for miter orientation */
  sectionRotationRad?: number;
}

export interface AssemblyNode {
  id: string;
  label: string;
  category: ComponentCategory | 'root' | 'group';
  count: number;
  totalWeightKg: number;
  componentId?: string;
  children?: AssemblyNode[];
}

export interface DimensionCallout {
  id: string;
  label: string;
  valueMm: number;
  start: Vec3;
  end: Vec3;
  offset: Vec3;
  title?: string;
  editable?: boolean;
  configKey?: 'lengthMm' | 'widthMm' | 'heightMm';
  minMm?: number;
  maxMm?: number;
  stepMm?: number;
}

export interface ClashCheckResult {
  totalMembersChecked: number;
  unintendedIntersections: number;
  minClearanceMm: number;
  notes: string[];
}

export interface BOMRow {
  itemNo: number;
  mark: string;
  categoryLabel: string;
  description: string;
  profile: string;
  material: string;
  qty: number;
  lengthMm: number | null;
  cutAngles: string;
  unitWeightKg: number;
  totalWeightKg: number;
  unitAreaM2: number;
  totalAreaM2: number;
}

export interface StructuralCheckItem {
  id: string;
  memberGroup: string;
  checkName: string;
  clause: string;
  demand: number;
  capacity: number;
  unit: string;
  ratio: number;
  status: 'PASS' | 'WARN' | 'FAIL';
  formula: string;
}

export interface StructuralCalcReport {
  code: EngineeringCode;
  codeLabel: string;
  overallStatus: 'PASS' | 'WARN' | 'FAIL';
  maxUtilization: number;
  governingCheck: string;
  designDeckLoadKpa: number;
  totalVerticalLoadKn: number;
  totalLateralWindKn: number;
  selfWeightKn: number;
  cylinderLoadKn: number;
  columnReactionKn: number;
  checks: StructuralCheckItem[];
}

export interface PlatformAssembly {
  config: PlatformConfig;
  components: SteelComponent[];
  bolts: BoltInstance[];
  hierarchy: AssemblyNode;
  dimensions: DimensionCallout[];
  bom: BOMRow[];
  clashCheck: ClashCheckResult;
  gridX: number[]; // column X centerlines in mm (centered around 0)
  gridZ: number[]; // column Z centerlines in mm (centered around 0)
  tierY: number[]; // elevation levels in mm
  summary: {
    totalWeightKg: number;
    membersWeightKg: number;
    platesWeightKg: number;
    boltsWeightKg: number;
    ladderWeightKg: number;
    cylindersWeightKg: number;
    totalSurfaceAreaM2: number;
    columnCount: number;
    beamCount: number;
    braceCount: number;
    plateCount: number;
    stiffenerCount: number;
    cylinderCount: number;
    boltCount: number;
    anchorBoltCount: number;
    totalComponentCount: number;
    footprintM2: number;
    weightPerM2: number;
    sampleDiagonalCutMm: number;
  };
}
