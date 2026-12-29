import test from 'node:test';
import assert from 'node:assert/strict';
import { getProfile } from './profiles';
import {
  applyStructuralSystem,
  DEFAULT_PLATFORM_CONFIG,
  generatePlatformAssembly,
} from './steelEngine';

test('beam end plates sit strictly flush with top of columns/beams in beam and box modes', () => {
  for (const sys of ['beam', 'box', 'hybrid'] as const) {
    const cfg = applyStructuralSystem(DEFAULT_PLATFORM_CONFIG, sys);
    const asm = generatePlatformAssembly(cfg);
    const endPlates = asm.components.filter((c) => c.category === 'endPlates');
    assert.ok(endPlates.length > 0, `expected end plates in ${sys} mode`);
    for (const ep of endPlates) {
      const topY = ep.start.y + (ep.plateHeightMm ?? 0) * 0.5;
      assert.equal(
        topY,
        cfg.heightMm,
        `${sys} end plate ${ep.id} top (${topY}) must equal heightMm (${cfg.heightMm})`
      );
    }
  }
});

test('closure deck clears column top cap plates with zero overlap', () => {
  const asm = generatePlatformAssembly(DEFAULT_PLATFORM_CONFIG);
  const deck = asm.components.find((c) => c.id === 'DC-MAIN');
  const cap = asm.components.find((c) => c.id === 'CP-3-2');
  assert.ok(deck, 'expected DC-MAIN closure deck');
  assert.ok(cap, 'expected CP-3-2 corner cap plate');
  assert.ok(
    deck.start.y >= cap.end.y,
    `deck bottom (${deck.start.y}) must sit at or above cap top (${cap.end.y})`
  );
});

test('H-beam column web continuity stiffeners sit strictly inside +Z/-Z web pockets', () => {
  const cfg = DEFAULT_PLATFORM_CONFIG;
  const colProf = getProfile(cfg.columnProfileId);
  const asm = generatePlatformAssembly(cfg);
  const col = asm.components.find((c) => c.id === 'C-3-2')!;
  const stiffeners = asm.components.filter((c) => c.id.startsWith('ST-WEB-3-2-'));
  assert.equal(stiffeners.length, 2, 'expected two web continuity stiffeners per H-column');

  const flangeInnerHalfX = colProf.h * 0.5 - colProf.tf;
  const webHalfZ = colProf.tw * 0.5;
  const colHalfZ = colProf.b * 0.5;

  for (const st of stiffeners) {
    assert.equal(st.start.x, col.start.x, `${st.id} must be centered along X with the column`);
    const halfX = (st.plateWidthMm ?? 0) * 0.5;
    const halfZ = (st.plateHeightMm ?? 0) * 0.5;
    const relZ = Math.abs(st.start.z - col.start.z);
    assert.ok(
      halfX <= flangeInnerHalfX,
      `${st.id} X half-width (${halfX}) must fit inside column flange inner face (${flangeInnerHalfX})`
    );
    assert.ok(
      relZ - halfZ >= webHalfZ,
      `${st.id} inner Z edge (${relZ - halfZ}) must clear web face (${webHalfZ})`
    );
    assert.ok(
      relZ + halfZ <= colHalfZ,
      `${st.id} outer Z edge (${relZ + halfZ}) must stay inside column flange edge (${colHalfZ})`
    );
  }
});

test('H-beam N/S base plate stand stiffener ribs weld directly to the web face', () => {
  const cfg = DEFAULT_PLATFORM_CONFIG;
  const colProf = getProfile(cfg.columnProfileId);
  const asm = generatePlatformAssembly(cfg);
  const col = asm.components.find((c) => c.id === 'C-3-2')!;
  const sRib = asm.components.find((c) => c.id === 'ST-BP-3-2-S')!;
  const nRib = asm.components.find((c) => c.id === 'ST-BP-3-2-N')!;
  assert.ok(sRib && nRib, 'expected N and S base stiffener ribs');
  assert.equal(Math.abs(sRib.start.z - col.start.z), colProf.tw * 0.5);
  assert.equal(Math.abs(nRib.start.z - col.start.z), colProf.tw * 0.5);
  assert.ok((sRib.plateWidthMm ?? 0) > (colProf.b - colProf.tw) * 0.5 + 40);
});

test('ladder standoff brackets seat flush on east transverse beam and end girts', () => {
  const cfg = DEFAULT_PLATFORM_CONFIG;
  const beamProf = getProfile(cfg.mainBeamProfileId);
  const girtProf = getProfile(cfg.girtProfileId);
  const asm = generatePlatformAssembly(cfg);
  const colX = asm.gridX[asm.gridX.length - 1];
  const brackets = asm.components.filter((c) => c.id.startsWith('LD-BRK-'));
  assert.ok(brackets.length >= 4, 'expected ladder standoff brackets');

  const topBrackets = brackets.filter((b) => Math.abs(b.start.y - (cfg.heightMm - beamProf.h * 0.5)) < 1);
  assert.equal(topBrackets.length, 2, 'expected top pair aligned with transverse beam');
  for (const tb of topBrackets) {
    assert.equal(tb.start.x, colX + beamProf.b * 0.5);
  }

  const girtBrackets = brackets.filter((b) => !topBrackets.includes(b));
  assert.ok(girtBrackets.length >= 2);
  for (const gb of girtBrackets) {
    assert.equal(gb.start.x, colX + girtProf.b * 0.5);
  }
});

test('3D dimensions include editable metadata for Length, Width, and Height', () => {
  const asm = generatePlatformAssembly(DEFAULT_PLATFORM_CONFIG);
  const dimL = asm.dimensions.find((d) => d.id === 'DIM-L');
  const dimW = asm.dimensions.find((d) => d.id === 'DIM-W');
  const dimH = asm.dimensions.find((d) => d.id === 'DIM-H');
  const dimDiag = asm.dimensions.find((d) => d.id === 'DIM-DIAG');

  assert.equal(dimL?.editable, true);
  assert.equal(dimL?.configKey, 'lengthMm');
  assert.equal(dimW?.editable, true);
  assert.equal(dimW?.configKey, 'widthMm');
  assert.equal(dimH?.editable, true);
  assert.equal(dimH?.configKey, 'heightMm');
  assert.equal(dimDiag?.editable, false);
});
