import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PLATFORM_CONFIG, generatePlatformAssembly } from './steelEngine';
import { runStructuralVerification } from './structuralCalc';
import { fabricationExportBlockers, validatePlatformConfig } from './validation';
import { exportSTL } from './exporters';

test('corrupt NaN config never reads as PASS and blocks fabrication export', () => {
  const asm = generatePlatformAssembly({ ...DEFAULT_PLATFORM_CONFIG, lengthMm: NaN, heightMm: -100 });
  const rep = runStructuralVerification(asm);
  assert.equal(rep.overallStatus, 'FAIL');
  assert.ok(fabricationExportBlockers(asm, rep).length > 0);
  assert.ok(validatePlatformConfig(asm.config).length > 0);
});

test('completely unbraced frame at max wind FAILs lateral stability', () => {
  const asm = generatePlatformAssembly({
    ...DEFAULT_PLATFORM_CONFIG,
    longBracing: 'NONE',
    transBracing: 'NONE',
    windPressureKpa: 3,
  });
  const rep = runStructuralVerification(asm);
  assert.equal(rep.overallStatus, 'FAIL');
  assert.ok(rep.checks.some((c) => c.id === 'CHK-STAB-BRACING' && c.status === 'FAIL'));
  assert.ok(fabricationExportBlockers(asm, rep).length > 0);
});

test('default config passes preliminary checks with no export blockers', () => {
  const asm = generatePlatformAssembly(DEFAULT_PLATFORM_CONFIG);
  const rep = runStructuralVerification(asm);
  assert.equal(rep.overallStatus, 'PASS');
  assert.deepEqual(fabricationExportBlockers(asm, rep), []);
});

test('heavy FAIL case blocks fabrication export', () => {
  const asm = generatePlatformAssembly({
    ...DEFAULT_PLATFORM_CONFIG,
    liveLoadKpa: 25,
    cylinderCount: 4,
    cylinderWeightKg: 5000,
  });
  const rep = runStructuralVerification(asm);
  assert.equal(rep.overallStatus, 'FAIL');
  assert.ok(fabricationExportBlockers(asm, rep).some((b) => b.includes('FAIL')));
});

test('oversize cylinders clash and block fabrication export', () => {
  const asm = generatePlatformAssembly({
    ...DEFAULT_PLATFORM_CONFIG,
    cylinderDiameterMm: 1800,
    cylinderLengthMm: 3200,
    cylinderCount: 4,
  });
  const rep = runStructuralVerification(asm);
  assert.ok(asm.clashCheck.unintendedIntersections > 0);
  assert.ok(fabricationExportBlockers(asm, rep).some((b) => b.includes('clash')));
});

test('BOM weight reconciles with summary total (cylinder operating load excluded)', () => {
  const asm = generatePlatformAssembly(DEFAULT_PLATFORM_CONFIG);
  const bomWeight = asm.bom.reduce((s, r) => s + r.totalWeightKg, 0);
  assert.ok(Math.abs(bomWeight - asm.summary.totalWeightKg) < 1, `${bomWeight} vs ${asm.summary.totalWeightKg}`);
  assert.equal(asm.summary.cylindersWeightKg, 840);
});

test('empty STL export throws instead of writing an empty file', () => {
  const asm = generatePlatformAssembly(DEFAULT_PLATFORM_CONFIG);
  assert.throws(() => exportSTL(null, asm), /no solid geometry/);
});
