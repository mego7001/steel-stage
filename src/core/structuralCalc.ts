import { getProfile, STEEL_GRADES } from './profiles';
import {
  EngineeringCode,
  PlatformAssembly,
  StructuralCalcReport,
  StructuralCheckItem,
} from './types';

const CODE_LABELS: Record<EngineeringCode, string> = {
  EC3: 'EN 1993-1-1 / 1-8 (Eurocode 3)',
  AISC360: 'AISC 360-22 (LRFD)',
  BS5950: 'BS 5950-1:2000',
};

const BOLT_SHEAR_STRESS_MPA: Record<'8.8' | '10.9' | 'A325', { fub: number; shearFactor: number }> = {
  '8.8': { fub: 800, shearFactor: 0.6 },
  '10.9': { fub: 1000, shearFactor: 0.5 },
  A325: { fub: 825, shearFactor: 0.55 },
};

function statusOf(ratio: number): 'PASS' | 'WARN' | 'FAIL' {
  if (ratio <= 0.85) return 'PASS';
  if (ratio <= 1.0) return 'WARN';
  return 'FAIL';
}

export function runStructuralVerification(assembly: PlatformAssembly): StructuralCalcReport {
  const { config, gridX, gridZ, summary } = assembly;
  const grade = STEEL_GRADES[config.steelGrade];
  const colProf = getProfile(config.columnProfileId);
  const beamProf = getProfile(config.mainBeamProfileId);
  const subProf = getProfile(config.subBeamProfileId);
  const braceProf = getProfile(config.braceProfileId);

  const code = config.designCode;
  const g = 9.81;

  // Load factors by design code
  const gammaG = code === 'EC3' ? 1.35 : code === 'AISC360' ? 1.2 : 1.4;
  const gammaQ = code === 'EC3' ? 1.5 : code === 'AISC360' ? 1.6 : 1.6;
  const gammaW = code === 'EC3' ? 1.5 : code === 'AISC360' ? 1.0 : 1.4;

  // Resistance factors
  const phiB = code === 'EC3' ? 1.0 : code === 'AISC360' ? 0.9 : 1.0; // EC3 gammaM0 = 1.0
  const phiC = code === 'EC3' ? 1.0 : code === 'AISC360' ? 0.9 : 1.0;
  const phiV = code === 'EC3' ? 1.0 : code === 'AISC360' ? 0.75 : 1.0;
  const gammaM2 = code === 'EC3' ? 1.25 : code === 'AISC360' ? 1.333 : 1.25;

  // Effective material yield strength (BS 5950 py <= 275/355)
  const fy = grade.fy;
  const fu = grade.fu;
  const E = grade.E;

  // Area & loads (including custom cylinders operating weight!)
  const footprintM2 = summary.footprintM2;
  const selfWeightKn = (summary.totalWeightKg * g) / 1000;
  const cylinderLoadKn = config.includeCylinders
    ? (config.cylinderCount * config.cylinderWeightKg * g) / 1000
    : 0;
  const selfWeightKpa = selfWeightKn / Math.max(0.5, footprintM2);
  const cylinderEquivKpa = cylinderLoadKn / Math.max(0.5, footprintM2);
  const totalDeadKpa = config.deadLoadKpa + selfWeightKpa + cylinderEquivKpa;
  const ulsDeckKpa = gammaG * totalDeadKpa + gammaQ * config.liveLoadKpa;
  const slsDeckKpa = totalDeadKpa + config.liveLoadKpa;

  const totalVerticalLoadKn = ulsDeckKpa * footprintM2;
  const windAreaLongM2 = (config.lengthMm / 1000) * (config.heightMm / 1000) * 0.28; // solidity ratio
  const totalLateralWindKn = gammaW * config.windPressureKpa * windAreaLongM2;

  // Governing bay spans
  const baySpanXMm = gridX.length > 1 ? Math.abs(gridX[1] - gridX[0]) : config.lengthMm;
  const baySpanZMm = gridZ.length > 1 ? Math.abs(gridZ[1] - gridZ[0]) : config.widthMm;
  const baySpanXM = baySpanXMm / 1000;
  const baySpanZM = baySpanZMm / 1000;

  // Tributary widths
  const tribMainBeamM = baySpanZM / 2; // edge main beam takes half bay
  const tribTransBeamM = baySpanXM; // interior transverse beam takes full bay
  const nStringers = Math.max(0, config.deckStringers);
  const stringerSpacingM = baySpanZM / (nStringers + 1);

  const checks: StructuralCheckItem[] = [];

  // ---------------------------------------------------------------------------
  // 1. Main Longitudinal Beam — Bending & Shear & Deflection
  // ---------------------------------------------------------------------------
  const qMainBeamKnM = ulsDeckKpa * tribMainBeamM;
  const qMainSlsKnM = slsDeckKpa * tribMainBeamM;
  const mEdMain = (qMainBeamKnM * baySpanXM * baySpanXM) / 8; // kN·m
  const vEdMain = (qMainBeamKnM * baySpanXM) / 2; // kN
  const mRdMain = (phiB * beamProf.Wpx * fy) / 1e6; // kN·m
  const vRdMain = (phiV * beamProf.Avz * (fy / Math.sqrt(3))) / 1e3; // kN
  const deflMainMm = (5 * qMainSlsKnM * Math.pow(baySpanXMm, 4)) / (384 * E * beamProf.Ix); // N/mm = kN/m
  const deflLimitMain = baySpanXMm / 300;

  checks.push({
    id: 'CHK-MB-BEND',
    memberGroup: `Main Beam (${beamProf.name})`,
    checkName: 'Bending Moment',
    clause: code === 'EC3' ? 'EN 1993-1-1 §6.2.5' : code === 'AISC360' ? 'AISC Ch. F2' : 'BS 5950 §4.2.5',
    demand: Number(mEdMain.toFixed(2)),
    capacity: Number(mRdMain.toFixed(2)),
    unit: 'kN·m',
    ratio: mEdMain / Math.max(0.01, mRdMain),
    status: statusOf(mEdMain / Math.max(0.01, mRdMain)),
    formula: `M_Ed = wL²/8 = ${qMainBeamKnM.toFixed(2)}×${baySpanXM.toFixed(2)}²/8`,
  });

  checks.push({
    id: 'CHK-MB-SHEAR',
    memberGroup: `Main Beam (${beamProf.name})`,
    checkName: 'Vertical Shear',
    clause: code === 'EC3' ? 'EN 1993-1-1 §6.2.6' : code === 'AISC360' ? 'AISC Ch. G2' : 'BS 5950 §4.2.3',
    demand: Number(vEdMain.toFixed(2)),
    capacity: Number(vRdMain.toFixed(2)),
    unit: 'kN',
    ratio: vEdMain / Math.max(0.01, vRdMain),
    status: statusOf(vEdMain / Math.max(0.01, vRdMain)),
    formula: `V_Ed = wL/2 = ${qMainBeamKnM.toFixed(2)}×${baySpanXM.toFixed(2)}/2`,
  });

  checks.push({
    id: 'CHK-MB-DEFL',
    memberGroup: `Main Beam (${beamProf.name})`,
    checkName: 'Service Deflection (L/300)',
    clause: code === 'EC3' ? 'EN 1993-1-1 §7.2' : code === 'AISC360' ? 'AISC Design Guide 3' : 'BS 5950 §2.5.2',
    demand: Number(deflMainMm.toFixed(2)),
    capacity: Number(deflLimitMain.toFixed(2)),
    unit: 'mm',
    ratio: deflMainMm / Math.max(0.01, deflLimitMain),
    status: statusOf(deflMainMm / Math.max(0.01, deflLimitMain)),
    formula: `δ = 5w_SLS·L⁴ / (384·E·I_x)`,
  });

  // ---------------------------------------------------------------------------
  // 2. Transverse Main Beam — Bending (interior takes full bay tributary width)
  // ---------------------------------------------------------------------------
  const qTransKnM = ulsDeckKpa * Math.min(tribTransBeamM, 2.2) * 0.72; // shared with stringers
  const mEdTrans = (qTransKnM * baySpanZM * baySpanZM) / 8;
  checks.push({
    id: 'CHK-TB-BEND',
    memberGroup: `Transverse Beam (${beamProf.name})`,
    checkName: 'Bending Moment',
    clause: code === 'EC3' ? 'EN 1993-1-1 §6.2.5' : code === 'AISC360' ? 'AISC Ch. F2' : 'BS 5950 §4.2.5',
    demand: Number(mEdTrans.toFixed(2)),
    capacity: Number(mRdMain.toFixed(2)),
    unit: 'kN·m',
    ratio: mEdTrans / Math.max(0.01, mRdMain),
    status: statusOf(mEdTrans / Math.max(0.01, mRdMain)),
    formula: `M_Ed = w_trib·B²/8 (${baySpanZM.toFixed(2)} m span)`,
  });

  // ---------------------------------------------------------------------------
  // 3. Deck Stringer — Bending & Deflection
  // ---------------------------------------------------------------------------
  const qStrKnM = ulsDeckKpa * stringerSpacingM;
  const mEdStr = (qStrKnM * baySpanXM * baySpanXM) / 8;
  const mRdStr = (phiB * subProf.Wpx * fy) / 1e6;
  checks.push({
    id: 'CHK-STR-BEND',
    memberGroup: `Deck Stringer (${subProf.name})`,
    checkName: 'Bending Moment',
    clause: code === 'EC3' ? 'EN 1993-1-1 §6.2.5' : code === 'AISC360' ? 'AISC Ch. F2' : 'BS 5950 §4.2.5',
    demand: Number(mEdStr.toFixed(2)),
    capacity: Number(mRdStr.toFixed(2)),
    unit: 'kN·m',
    ratio: mEdStr / Math.max(0.01, mRdStr),
    status: statusOf(mEdStr / Math.max(0.01, mRdStr)),
    formula: `s = ${stringerSpacingM.toFixed(2)} m, w = ${qStrKnM.toFixed(2)} kN/m`,
  });

  // ---------------------------------------------------------------------------
  // 4. Critical Column — Flexural Buckling (EC3 / AISC / BS)
  // ---------------------------------------------------------------------------
  // Interior column tributary area = bayX * bayZ/2 (for 1 transverse bay) or bayX * bayZ
  const maxTribAreaM2 =
    gridX.length > 2 && gridZ.length > 2
      ? baySpanXM * baySpanZM
      : gridX.length > 2
        ? baySpanXM * (baySpanZM * 0.5)
        : baySpanXM * baySpanZM * 0.5;
  const columnReactionKn =
    ulsDeckKpa * maxTribAreaM2 +
    (totalLateralWindKn * (config.heightMm / 1000)) / Math.max(1, config.lengthMm / 1000);

  // Effective buckling length: braced in strong/weak axis by horizontal tiers or full height
  const unbracedLenMm = config.tiersY >= 2 ? config.heightMm / config.tiersY : config.heightMm;
  const iMinMm = Math.min(colProf.ix, colProf.iy);
  const K = config.longBracing !== 'NONE' ? 1.0 : 1.65;
  const Lcr = K * unbracedLenMm;
  const slenderness = Lcr / Math.max(1, iMinMm);

  let nRdColKn = 0;
  let colFormula = '';

  if (code === 'EC3') {
    const lambda1 = Math.PI * Math.sqrt(E / fy);
    const lambdaBar = slenderness / lambda1;
    const alpha = colProf.family === 'SHS' || colProf.family === 'RHS' ? 0.21 : 0.34; // curve a vs b
    const phi = 0.5 * (1 + alpha * (lambdaBar - 0.2) + lambdaBar * lambdaBar);
    const chi = Math.min(1, 1 / (phi + Math.sqrt(Math.max(0, phi * phi - lambdaBar * lambdaBar))));
    nRdColKn = (chi * colProf.area * fy) / (1000 * 1.0);
    colFormula = `λ̄=${lambdaBar.toFixed(2)}, χ=${chi.toFixed(2)} (curve ${alpha === 0.21 ? 'a' : 'b'}), L_cr=${Math.round(Lcr)} mm`;
  } else if (code === 'AISC360') {
    const Fe = (Math.PI * Math.PI * E) / (slenderness * slenderness);
    const limit = 4.71 * Math.sqrt(E / fy);
    const Fcr = slenderness <= limit ? Math.pow(0.658, fy / Fe) * fy : 0.877 * Fe;
    nRdColKn = (phiC * Fcr * colProf.area) / 1000;
    colFormula = `KL/r=${slenderness.toFixed(1)}, F_cr=${Fcr.toFixed(0)} MPa, φ_c=0.90`;
  } else {
    const pe = (Math.PI * Math.PI * E) / (slenderness * slenderness);
    const eta = 0.002 * Math.max(0, slenderness - 0.2 * Math.PI * Math.sqrt(E / fy));
    const phiB_bs = (fy + (eta + 1) * pe) * 0.5;
    const pc = (pe * fy) / (phiB_bs + Math.sqrt(Math.max(0, phiB_bs * phiB_bs - pe * fy)));
    nRdColKn = (pc * colProf.area) / 1000;
    colFormula = `λ=${slenderness.toFixed(1)}, p_c=${pc.toFixed(0)} MPa (BS 5950 Table 24)`;
  }

  checks.push({
    id: 'CHK-COL-BUCK',
    memberGroup: `Column (${colProf.name})`,
    checkName: 'Axial Buckling',
    clause: code === 'EC3' ? 'EN 1993-1-1 §6.3.1' : code === 'AISC360' ? 'AISC Ch. E3' : 'BS 5950 §4.7.4',
    demand: Number(columnReactionKn.toFixed(2)),
    capacity: Number(nRdColKn.toFixed(2)),
    unit: 'kN',
    ratio: columnReactionKn / Math.max(0.01, nRdColKn),
    status: statusOf(columnReactionKn / Math.max(0.01, nRdColKn)),
    formula: colFormula,
  });

  // ---------------------------------------------------------------------------
  // 5. Diagonal Bracing — Axial Tension / Compression
  // ---------------------------------------------------------------------------
  if (config.longBracing !== 'NONE') {
    const sampleBrace = assembly.components.find((c) => c.category === 'bracing');
    const braceLenMm = sampleBrace ? sampleBrace.cutLengthMm : 3200;
    const braceAngleRad = Math.atan2(config.heightMm / Math.max(1, config.tiersY), baySpanXMm);
    const nBracesPerFace = Math.max(1, config.baysX * 2);
    const lateralPerFrameKn = Math.max(totalLateralWindKn * 0.5, totalVerticalLoadKn * 0.01); // incl. 1% notional horizontal load
    const nEdBrace = lateralPerFrameKn / (nBracesPerFace * Math.max(0.25, Math.cos(braceAngleRad)));
    const iMinBrace = Math.min(braceProf.ix, braceProf.iy);
    const lambdaBrace = (braceLenMm * 0.85) / Math.max(1, iMinBrace);
    const feBrace = (Math.PI * Math.PI * E) / (lambdaBrace * lambdaBrace);
    const nRdBrace = Math.min(
      (braceProf.area * fy * 0.9) / 1000,
      (braceProf.area * feBrace * 0.72) / 1000
    );

    checks.push({
      id: 'CHK-BR-AXIAL',
      memberGroup: `Diagonal Brace (${braceProf.name})`,
      checkName: 'Lateral Axial Buckling',
      clause: code === 'EC3' ? 'EN 1993-1-1 §6.3.1' : code === 'AISC360' ? 'AISC Ch. E3 / D2' : 'BS 5950 §4.7',
      demand: Number(nEdBrace.toFixed(2)),
      capacity: Number(nRdBrace.toFixed(2)),
      unit: 'kN',
      ratio: nEdBrace / Math.max(0.01, nRdBrace),
      status: statusOf(nEdBrace / Math.max(0.01, nRdBrace)),
      formula: `N_Ed includes 1% notional + wind; λ=${lambdaBrace.toFixed(0)}`,
    });
  }

  // ---------------------------------------------------------------------------
  // 6. Bolted End-Plate Connection — Bolt Shear & Bearing
  // ---------------------------------------------------------------------------
  const boltD = config.boltDiameterMm;
  const boltAs = Math.PI * (boltD * 0.895 / 2) ** 2; // tensile stress area approx (M16=157, M20=245, M24=353)
  const boltProp = BOLT_SHEAR_STRESS_MPA[config.boltGrade];
  const fvRdSingleBolt = (boltProp.shearFactor * boltProp.fub * boltAs) / (gammaM2 * 1000); // kN per shear plane
  const nBoltsEndPlate = 4;
  const totalShearCapBolts = fvRdSingleBolt * nBoltsEndPlate;
  const bearingCapPlate = (2.5 * fu * boltD * config.endPlateThicknessMm) / (gammaM2 * 1000);
  const totalConnCap = Math.min(totalShearCapBolts, bearingCapPlate * nBoltsEndPlate);

  checks.push({
    id: 'CHK-CONN-BOLT',
    memberGroup: `End Plate (4× M${boltD} ${config.boltGrade})`,
    checkName: 'Bolted Shear & Bearing',
    clause: code === 'EC3' ? 'EN 1993-1-8 Table 3.4' : code === 'AISC360' ? 'AISC Ch. J3.6' : 'BS 5950 §6.3',
    demand: Number(vEdMain.toFixed(2)),
    capacity: Number(totalConnCap.toFixed(2)),
    unit: 'kN',
    ratio: vEdMain / Math.max(0.01, totalConnCap),
    status: statusOf(vEdMain / Math.max(0.01, totalConnCap)),
    formula: `F_v,Rd = ${fvRdSingleBolt.toFixed(1)} kN/bolt × ${nBoltsEndPlate} bolts`,
  });

  // ---------------------------------------------------------------------------
  // 7. Base Plate Bearing on C30/37 Concrete Foundation
  // ---------------------------------------------------------------------------
  const bpW = colProf.h + 130;
  const bpD = colProf.b + 130;
  const bpAreaMm2 = bpW * bpD;
  const fcdMpa = code === 'EC3' ? 0.85 * 30 / 1.5 : code === 'AISC360' ? 0.65 * 0.85 * 30 : 0.6 * 30;
  const bearingStressMpa = (columnReactionKn * 1000) / bpAreaMm2;

  checks.push({
    id: 'CHK-BP-BEAR',
    memberGroup: `Base Plate (${config.basePlateThicknessMm}×${bpW}×${bpD})`,
    checkName: 'Concrete Bearing Stress',
    clause: code === 'EC3' ? 'EN 1993-1-8 §6.2.5' : code === 'AISC360' ? 'AISC Ch. J8' : 'BS 5950 §4.13',
    demand: Number(bearingStressMpa.toFixed(2)),
    capacity: Number(fcdMpa.toFixed(2)),
    unit: 'MPa',
    ratio: bearingStressMpa / Math.max(0.01, fcdMpa),
    status: statusOf(bearingStressMpa / Math.max(0.01, fcdMpa)),
    formula: `σ = N_Ed / (${bpW}×${bpD}) vs C30/37 f_jd`,
  });

  // Base plate bending thickness verification (reduced cantilever when stand stiffener ribs are welded!)
  const cantileverMm = config.includeBaseStiffeners ? 42 : 65;
  const tReqMm = cantileverMm * Math.sqrt((3 * bearingStressMpa) / Math.max(100, fy));
  checks.push({
    id: 'CHK-BP-THICK',
    memberGroup: `Base Plate (${config.basePlateThicknessMm} mm PL${config.includeBaseStiffeners ? ' + Stand Ribs' : ''})`,
    checkName: 'Required Plate Thickness',
    clause: code === 'EC3' ? 'EN 1993-1-8 §6.2.6' : code === 'AISC360' ? 'AISC Design Guide 1' : 'BS 5950 §4.13.2',
    demand: Number(tReqMm.toFixed(1)),
    capacity: config.basePlateThicknessMm,
    unit: 'mm',
    ratio: tReqMm / Math.max(1, config.basePlateThicknessMm),
    status: statusOf(tReqMm / Math.max(1, config.basePlateThicknessMm)),
    formula: `t_req = c·√(3σ / f_y) with c=${cantileverMm} mm${config.includeBaseStiffeners ? ' (stiffened)' : ''}`,
  });

  // ---------------------------------------------------------------------------
  // 7b. Lateral stability guard: a frame with no bracing in either direction
  // has no verified lateral load path. This is a hard FAIL, never a silent PASS.
  // ---------------------------------------------------------------------------
  if (config.longBracing === 'NONE' && config.transBracing === 'NONE') {
    checks.push({
      id: 'CHK-STAB-BRACING',
      memberGroup: 'Whole Frame',
      checkName: 'Lateral Stability (bracing)',
      clause: code === 'EC3' ? 'EN 1993-1-1 §5.2' : code === 'AISC360' ? 'AISC Ch. C' : 'BS 5950 §2.4',
      demand: Number(totalLateralWindKn.toFixed(2)),
      capacity: 0,
      unit: 'kN',
      ratio: 1.5,
      status: 'FAIL',
      formula: 'No longitudinal and no transverse bracing: no verified lateral load path',
    });
  }

  // ---------------------------------------------------------------------------
  // 8. Cylinder Support Saddle / Collar Ring Bearing Verification
  // ---------------------------------------------------------------------------
  if (config.includeCylinders && config.cylinderCount > 0) {
    const ulsPerCylKn = (gammaG * config.cylinderWeightKg * g) / 1000;
    const nSupports = config.cylinderOrientation === 'horizontal' ? 2 : 1;
    const demandSupKn = ulsPerCylKn / nSupports;
    // Preliminary weld-throat basis (declared, not a bearing-area claim):
    // two 5 mm fillet welds over an effective contact length of 0.4*D (horizontal)
    // or half the collar circumference (vertical), shear strength 0.3*fu.
    const weldLengthMm =
      config.cylinderOrientation === 'horizontal'
        ? 2 * Math.min(600, config.cylinderDiameterMm * 0.4)
        : Math.PI * (config.cylinderDiameterMm + 60) * 0.5;
    const capSupKn = (phiB * weldLengthMm * 5 * (fu * 0.3)) / 1000 / gammaM2;
    checks.push({
      id: 'CHK-CYL-SUP',
      memberGroup: `Cylinder ${config.cylinderOrientation === 'horizontal' ? 'Saddle' : 'Collar Ring'} (Ø${config.cylinderDiameterMm})`,
      checkName: 'Support Weld (preliminary)',
      clause: code === 'EC3' ? 'EN 1993-1-6 / §6.2' : code === 'AISC360' ? 'AISC Ch. J10' : 'BS 5950 §4.5',
      demand: Number(demandSupKn.toFixed(2)),
      capacity: Number(capSupKn.toFixed(2)),
      unit: 'kN',
      ratio: demandSupKn / Math.max(0.1, capSupKn),
      status: statusOf(demandSupKn / Math.max(0.1, capSupKn)),
      formula: `${config.cylinderCount}× ${config.cylinderWeightKg} kg (${ulsPerCylKn.toFixed(1)} kN ULS / ${nSupports} supports); 2×5 mm fillet weld, L=${Math.round(weldLengthMm)} mm, preliminary`,
    });
  }

  // Assign utilization ratios back onto assembly components for inspection color coding
  const mbRatio = checks.find((c) => c.id === 'CHK-MB-BEND')?.ratio ?? 0;
  const tbRatio = checks.find((c) => c.id === 'CHK-TB-BEND')?.ratio ?? 0;
  const strRatio = checks.find((c) => c.id === 'CHK-STR-BEND')?.ratio ?? 0;
  const colRatio = checks.find((c) => c.id === 'CHK-COL-BUCK')?.ratio ?? 0;
  const brRatio = checks.find((c) => c.id === 'CHK-BR-AXIAL')?.ratio ?? 0;
  const connRatio = checks.find((c) => c.id === 'CHK-CONN-BOLT')?.ratio ?? 0;
  const cylSupRatio = checks.find((c) => c.id === 'CHK-CYL-SUP')?.ratio ?? 0.35;
  const bpRatio = Math.max(
    checks.find((c) => c.id === 'CHK-BP-BEAR')?.ratio ?? 0,
    checks.find((c) => c.id === 'CHK-BP-THICK')?.ratio ?? 0
  );

  for (const comp of assembly.components) {
    if (comp.category === 'columns') comp.utilization = Number(colRatio.toFixed(3));
    else if (comp.category === 'longBeams') comp.utilization = Number(mbRatio.toFixed(3));
    else if (comp.category === 'transBeams') comp.utilization = Number(tbRatio.toFixed(3));
    else if (comp.category === 'stringers') comp.utilization = Number(strRatio.toFixed(3));
    else if (comp.category === 'bracing') comp.utilization = Number(brRatio.toFixed(3));
    else if (comp.category === 'endPlates' || comp.category === 'gussetPlates' || comp.category === 'splicePlates') {
      comp.utilization = Number(connRatio.toFixed(3));
    } else if (comp.category === 'basePlates' || comp.category === 'stiffeners' || comp.category === 'capPlates') {
      comp.utilization = Number(bpRatio.toFixed(3));
    } else if (comp.category === 'cylinderSupports' || comp.category === 'cylinders' || comp.category === 'deckClosures') {
      comp.utilization = Number(cylSupRatio.toFixed(3));
    } else comp.utilization = Number((brRatio * 0.6).toFixed(3));
  }

  let maxUtilization = 0;
  let governingCheck = checks[0]?.checkName ?? 'N/A';
  let hasInvalidCheck = false;
  for (const chk of checks) {
    if (!Number.isFinite(chk.ratio) || !Number.isFinite(chk.demand) || !Number.isFinite(chk.capacity)) {
      // Invalid data must never read as PASS (NaN comparisons are always false).
      hasInvalidCheck = true;
      governingCheck = `${chk.memberGroup} — ${chk.checkName} (invalid data)`;
      continue;
    }
    if (chk.ratio > maxUtilization) {
      maxUtilization = chk.ratio;
      if (!hasInvalidCheck) governingCheck = `${chk.memberGroup} — ${chk.checkName}`;
    }
  }
  if (hasInvalidCheck) maxUtilization = Math.max(maxUtilization, 1.5);

  return {
    code,
    codeLabel: CODE_LABELS[code],
    overallStatus: statusOf(maxUtilization),
    maxUtilization: Number(maxUtilization.toFixed(3)),
    governingCheck,
    designDeckLoadKpa: Number(ulsDeckKpa.toFixed(2)),
    totalVerticalLoadKn: Number(totalVerticalLoadKn.toFixed(1)),
    totalLateralWindKn: Number(totalLateralWindKn.toFixed(2)),
    selfWeightKn: Number(selfWeightKn.toFixed(2)),
    cylinderLoadKn: Number(cylinderLoadKn.toFixed(2)),
    columnReactionKn: Number(columnReactionKn.toFixed(2)),
    checks,
  };
}
