import * as THREE from 'three';
import { SteelProfile } from '../core/types';

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw * 0.45, hh * 0.45);
  s.moveTo(-hw + rr, -hh);
  s.lineTo(hw - rr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  s.lineTo(hw, hh - rr);
  s.quadraticCurveTo(hw, hh, hw - rr, hh);
  s.lineTo(-hw + rr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  s.lineTo(-hw, -hh + rr);
  s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return s;
}

function roundedRectPath(w: number, h: number, r: number): THREE.Path {
  const p = new THREE.Path();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.max(0.5, Math.min(r, hw * 0.4, hh * 0.4));
  p.moveTo(-hw + rr, -hh);
  p.lineTo(hw - rr, -hh);
  p.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  p.lineTo(hw, hh - rr);
  p.quadraticCurveTo(hw, hh, hw - rr, hh);
  p.lineTo(-hw + rr, hh);
  p.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  p.lineTo(-hw, -hh + rr);
  p.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return p;
}

/**
 * Builds a true 2D cross-section THREE.Shape centered at (0,0) in XY (mm).
 * Width = b (X), Depth = h (Y).
 */
export function createProfileShape(profile: SteelProfile): THREE.Shape {
  const { h, b, tw, tf, r, family } = profile;
  const hh = h * 0.5;
  const hb = b * 0.5;

  if (family === 'SHS' || family === 'RHS') {
    const outer = roundedRectShape(b, h, r);
    const innerW = Math.max(4, b - 2 * tw);
    const innerH = Math.max(4, h - 2 * tf);
    const inner = roundedRectPath(innerW, innerH, Math.max(1, r - tw * 0.6));
    outer.holes.push(inner);
    return outer;
  }

  if (family === 'HEA' || family === 'HEB' || family === 'IPE') {
    const htw = tw * 0.5;
    const rr = Math.min(r, (b - tw) * 0.4, (h - 2 * tf) * 0.35);
    const s = new THREE.Shape();
    // Trace counter-clockwise starting bottom-left of bottom flange
    s.moveTo(-hb, -hh);
    s.lineTo(hb, -hh);
    s.lineTo(hb, -hh + tf);
    s.lineTo(htw + rr, -hh + tf);
    s.quadraticCurveTo(htw, -hh + tf, htw, -hh + tf + rr);
    s.lineTo(htw, hh - tf - rr);
    s.quadraticCurveTo(htw, hh - tf, htw + rr, hh - tf);
    s.lineTo(hb, hh - tf);
    s.lineTo(hb, hh);
    s.lineTo(-hb, hh);
    s.lineTo(-hb, hh - tf);
    s.lineTo(-htw - rr, hh - tf);
    s.quadraticCurveTo(-htw, hh - tf, -htw, hh - tf - rr);
    s.lineTo(-htw, -hh + tf + rr);
    s.quadraticCurveTo(-htw, -hh + tf, -htw - rr, -hh + tf);
    s.lineTo(-hb, -hh + tf);
    s.closePath();
    return s;
  }

  if (family === 'UPN') {
    const s = new THREE.Shape();
    s.moveTo(-hb, -hh);
    s.lineTo(hb, -hh);
    s.lineTo(hb, -hh + tf);
    s.lineTo(-hb + tw + Math.min(r, 6), -hh + tf);
    s.quadraticCurveTo(-hb + tw, -hh + tf, -hb + tw, -hh + tf + Math.min(r, 6));
    s.lineTo(-hb + tw, hh - tf - Math.min(r, 6));
    s.quadraticCurveTo(-hb + tw, hh - tf, -hb + tw + Math.min(r, 6), hh - tf);
    s.lineTo(hb, hh - tf);
    s.lineTo(hb, hh);
    s.lineTo(-hb, hh);
    s.closePath();
    return s;
  }

  // L-Angle section centered approximately on centroid
  const s = new THREE.Shape();
  s.moveTo(-hb, -hh);
  s.lineTo(hb, -hh);
  s.lineTo(hb, -hh + tf);
  s.lineTo(-hb + tw, -hh + tf);
  s.lineTo(-hb + tw, hh);
  s.lineTo(-hb, hh);
  s.closePath();
  return s;
}

/**
 * Extrudes a structural profile along local +Z from 0 to lengthMm.
 * Caller positions and orients the mesh from start -> end.
 */
export function buildProfileGeometry(profile: SteelProfile, lengthMm: number): THREE.ExtrudeGeometry {
  const shape = createProfileShape(profile);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, lengthMm),
    bevelEnabled: false,
    steps: 1,
    curveSegments: 4,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a flat steel plate (base plate, gusset plate, end plate, splice plate)
 * with actual circular bolt holes punched through it. Extruded along local Z from -t/2 to +t/2.
 */
export function buildPlateGeometry(
  polygon: Array<[number, number]>,
  thicknessMm: number,
  holes?: Array<[number, number, number]>
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  if (polygon.length >= 3) {
    shape.moveTo(polygon[0][0], polygon[0][1]);
    for (let i = 1; i < polygon.length; i++) {
      shape.lineTo(polygon[i][0], polygon[i][1]);
    }
    shape.closePath();
  }
  if (holes && holes.length > 0) {
    for (const [hx, hy, dia] of holes) {
      const p = new THREE.Path();
      p.absarc(hx, hy, Math.max(2, dia * 0.5), 0, Math.PI * 2, true);
      shape.holes.push(p);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, thicknessMm),
    bevelEnabled: true,
    bevelThickness: Math.min(1.0, thicknessMm * 0.08),
    bevelSize: Math.min(1.0, thicknessMm * 0.08),
    bevelSegments: 1,
    curveSegments: 10,
  });
  geo.translate(0, 0, -thicknessMm * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a subtle procedural brushed structural steel albedo/roughness map.
 */
export function createBrushedSteelTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle directional mill scale / rolling grain
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const len = 18 + Math.random() * 64;
      const alpha = 0.025 + Math.random() * 0.04;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.1})`;
      ctx.fillRect(x, y, len, 1);
    }
    // Very soft blotches for authentic hot-rolled steel variation
    for (let i = 0; i < 36; i++) {
      const cx = Math.random() * size;
      const cy = Math.random() * size;
      const r = 12 + Math.random() * 34;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.035)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Generates a crisp floating text sprite for 3D CAD dimension annotations (e.g. "5300.00 mm").
 */
export function createDimensionSprite(text: string, isDark: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const w = 384;
  const h = 88;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(248, 250, 252, 0.94)';
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 3;

    const r = 10;
    ctx.beginPath();
    ctx.moveTo(12 + r, 10);
    ctx.lineTo(w - 12 - r, 10);
    ctx.quadraticCurveTo(w - 12, 10, w - 12, 10 + r);
    ctx.lineTo(w - 12, h - 10 - r);
    ctx.quadraticCurveTo(w - 12, h - 10, w - 12 - r, h - 10);
    ctx.lineTo(12 + r, h - 10);
    ctx.quadraticCurveTo(12, h - 10, 12, h - 10 - r);
    ctx.lineTo(12, 10 + r);
    ctx.quadraticCurveTo(12, 10, 12 + r, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 38px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
    ctx.fillText(text, w / 2, h / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(920, 210, 1);
  sprite.renderOrder = 25;
  sprite.userData.isDimension = true;
  return sprite;
}

/**
 * Generates a soft radial contact shadow texture under the steel platform footprint.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    g.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
    g.addColorStop(0.55, 'rgba(15, 23, 42, 0.11)');
    g.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a contoured steel arc cradle saddle machined to match exact cylinder OD.
 * Local origin sits at bottom-center of saddle web (y=0), extending up to saddle shoulders,
 * extruded along Z from 0 to depthMm.
 */
export function buildArcSaddleGeometry(
  outerDiaMm: number,
  saddleHeightToBottomMm: number,
  depthMm: number
): THREE.ExtrudeGeometry {
  const r = outerDiaMm * 0.5 + 2; // 2 mm seating clearance
  const centerY = saddleHeightToBottomMm + r;
  const halfW = r + 70;
  // Arc spans ±62° from bottom (-pi/2)
  const arcHalfRad = (62 * Math.PI) / 180;
  const shoulderX = Math.sin(arcHalfRad) * r;
  const shoulderY = centerY - Math.cos(arcHalfRad) * r;

  const s = new THREE.Shape();
  s.moveTo(-halfW, 0);
  s.lineTo(halfW, 0);
  s.lineTo(halfW, shoulderY);
  s.lineTo(shoulderX, shoulderY);
  // Trace circular cradle arc clockwise from right shoulder to left shoulder
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 + arcHalfRad - (i / segs) * (2 * arcHalfRad);
    s.lineTo(Math.cos(a) * r, centerY + Math.sin(a) * r);
  }
  s.lineTo(-halfW, shoulderY);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(8, depthMm),
    bevelEnabled: true,
    bevelThickness: 1.5,
    bevelSize: 1.5,
    bevelSegments: 1,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a circular bolted steel flange collar ring with punched center opening & bolt holes.
 */
export function buildCollarRingGeometry(
  outerDiaMm: number,
  innerDiaMm: number,
  thicknessMm: number,
  holeOffsets?: Array<[number, number]>,
  boltDiaMm = 22
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, outerDiaMm * 0.5, 0, Math.PI * 2, false);

  const inner = new THREE.Path();
  inner.absarc(0, 0, innerDiaMm * 0.5, 0, Math.PI * 2, true);
  s.holes.push(inner);

  if (holeOffsets) {
    for (const [hx, hy] of holeOffsets) {
      const hp = new THREE.Path();
      hp.absarc(hx, hy, boltDiaMm * 0.5, 0, Math.PI * 2, true);
      s.holes.push(hp);
    }
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(2, thicknessMm),
    bevelEnabled: true,
    bevelThickness: 1,
    bevelSize: 1,
    bevelSegments: 1,
    curveSegments: 32,
  });
  geo.translate(0, 0, -thicknessMm * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved upper steel clamping strap hugging the top half of a horizontal cylinder
 * with vertical drop legs & bolted ears seated strictly flush on the ±62° arc cradle saddle shoulders.
 */
export const SADDLE_ARC_HALF_RAD = (62 * Math.PI) / 180;

export function buildStrapArcGeometry(
  cylinderOdMm: number,
  widthMm: number,
  thicknessMm: number
): THREE.ExtrudeGeometry {
  const rIn = cylinderOdMm * 0.5 + 2;
  const rOut = rIn + thicknessMm;
  const segs = 28;
  const earW = 54;
  const earH = 14;
  // Match buildArcSaddleGeometry shoulder elevation (saddle origin is +2 mm above cylinder center offset)
  const shoulderDrop = Math.cos(SADDLE_ARC_HALF_RAD) * rIn - 2;
  const earBotY = -shoulderDrop;
  const earTopY = earBotY + earH;

  const s = new THREE.Shape();
  // Start left bolt ear bottom (flush on saddle shoulder)
  s.moveTo(-(rOut + earW), earBotY);
  s.lineTo(-rIn, earBotY);
  s.lineTo(-rIn, 0);
  // Inner semicircular arc over top (+Y) from PI -> 0
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI - (i / segs) * Math.PI;
    s.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  s.lineTo(rIn, earBotY);
  s.lineTo(rOut + earW, earBotY);
  s.lineTo(rOut + earW, earTopY);
  s.lineTo(rOut, earTopY);
  s.lineTo(rOut, 0);
  // Outer arc back 0 -> PI
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    s.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
  }
  s.lineTo(-rOut, earTopY);
  s.lineTo(-(rOut + earW), earTopY);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(8, widthMm),
    bevelEnabled: false,
  });
  geo.computeVertexNormals();
  return geo;
}
