import { PlatformAssembly, PlatformConfig, StructuralCalcReport } from './types';

export type ExportFormatId = 'dxf' | 'stl' | 'step' | 'pdf' | 'xlsx' | 'csv';

/** Formats that can reach a workshop. PDF/XLSX are reports and stay available, labelled preliminary. */
export const FABRICATION_FORMATS: ExportFormatId[] = ['dxf', 'stl', 'step', 'csv'];

const NUMERIC_RANGES: Array<[keyof PlatformConfig, number, number]> = [
  ['lengthMm', 1800, 18000],
  ['widthMm', 1200, 10000],
  ['heightMm', 1800, 12000],
  ['baysX', 1, 6],
  ['baysZ', 1, 4],
  ['tiersY', 1, 4],
  ['endGirtRows', 0, 8],
  ['deckStringers', 0, 6],
  ['cylinderCount', 1, 4],
  ['cylinderDiameterMm', 200, 1800],
  ['cylinderLengthMm', 400, 3200],
  ['cylinderWallMm', 4, 40],
  ['cylinderStandHeightMm', 60, 800],
  ['cylinderWeightKg', 50, 5000],
  ['basePlateThicknessMm', 8, 40],
  ['gussetThicknessMm', 6, 25],
  ['endPlateThicknessMm', 8, 30],
  ['liveLoadKpa', 1, 25],
  ['deadLoadKpa', 0.1, 10],
  ['windPressureKpa', 0, 3],
];

/** Explicit validation issues. Nothing is silently clamped or repaired here. */
export function validatePlatformConfig(config: PlatformConfig): string[] {
  const issues: string[] = [];
  if (!config || typeof config !== 'object') return ['Configuration is missing or corrupt'];
  for (const [key, min, max] of NUMERIC_RANGES) {
    const v = config[key] as number;
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      issues.push(`${String(key)} is not a finite number`);
    } else if (v < min || v > max) {
      issues.push(`${String(key)}=${v} is outside the supported ${min}–${max} range`);
    }
  }
  if (![16, 20, 24].includes(config.boltDiameterMm)) issues.push('boltDiameterMm must be 16, 20 or 24');
  return issues;
}

export function isValidPlatformConfig(config: unknown): config is PlatformConfig {
  return validatePlatformConfig(config as PlatformConfig).length === 0;
}

/**
 * Reasons fabrication export must be blocked. Empty array = allowed.
 * Warnings (WARN) do not block; FAIL, clashes and invalid data do.
 */
export function fabricationExportBlockers(
  assembly: PlatformAssembly,
  report: StructuralCalcReport
): string[] {
  const blockers: string[] = [];
  blockers.push(...validatePlatformConfig(assembly.config));
  if (report.overallStatus === 'FAIL') {
    blockers.push(
      `Structural verification FAIL (${(report.maxUtilization * 100).toFixed(0)}% — ${report.governingCheck})`
    );
  }
  if (assembly.clashCheck.unintendedIntersections > 0) {
    blockers.push(
      `${assembly.clashCheck.unintendedIntersections} unintended clash(es) detected`
    );
  }
  const bad = assembly.components.filter(
    (c) => !Number.isFinite(c.weightKg) || !Number.isFinite(c.cutLengthMm) || c.cutLengthMm < 0
  );
  if (bad.length > 0) blockers.push(`${bad.length} component(s) have invalid geometry/weight`);
  if (!Number.isFinite(assembly.summary.totalWeightKg)) blockers.push('Total weight is not finite');
  return blockers;
}
