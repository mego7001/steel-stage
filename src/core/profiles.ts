import { SteelGrade, SteelGradeId, SteelProfile } from './types';

function makeSHS(id: string, h: number, t: number): SteelProfile {
  const b = h;
  const r = Math.min(t * 1.5, h * 0.12);
  const innerH = h - 2 * t;
  const area = h * b - innerH * innerH - 4 * (1 - Math.PI / 4) * (r * r - Math.max(0, r - t) ** 2);
  const massPerM = (area * 7850) / 1e6;
  const Ix = (b * Math.pow(h, 3) - (b - 2 * t) * Math.pow(innerH, 3)) / 12;
  const Wx = Ix / (h / 2);
  const Wpx = Wx * 1.16;
  const ix = Math.sqrt(Ix / area);
  const Avz = area * 0.5;
  const perimeter = 4 * h - 8 * r + 2 * Math.PI * r;
  return {
    id,
    name: `SHS ${h}×${h}×${t}`,
    family: 'SHS',
    h,
    b,
    tw: t,
    tf: t,
    r,
    area: Math.round(area),
    massPerM: Number(massPerM.toFixed(2)),
    Ix: Math.round(Ix),
    Iy: Math.round(Ix),
    Wx: Math.round(Wx),
    Wy: Math.round(Wx),
    Wpx: Math.round(Wpx),
    ix: Number(ix.toFixed(1)),
    iy: Number(ix.toFixed(1)),
    Avz: Math.round(Avz),
    perimeter: Math.round(perimeter),
  };
}

function makeRHS(id: string, h: number, b: number, t: number): SteelProfile {
  const r = Math.min(t * 1.5, b * 0.12);
  const innerH = h - 2 * t;
  const innerB = b - 2 * t;
  const area = h * b - innerH * innerB - 4 * (1 - Math.PI / 4) * (r * r - Math.max(0, r - t) ** 2);
  const massPerM = (area * 7850) / 1e6;
  const Ix = (b * Math.pow(h, 3) - innerB * Math.pow(innerH, 3)) / 12;
  const Iy = (h * Math.pow(b, 3) - innerH * Math.pow(innerB, 3)) / 12;
  const Wx = Ix / (h / 2);
  const Wy = Iy / (b / 2);
  const Wpx = Wx * 1.19;
  const ix = Math.sqrt(Ix / area);
  const iy = Math.sqrt(Iy / area);
  const Avz = area * (h / (b + h));
  const perimeter = 2 * (h + b) - 8 * r + 2 * Math.PI * r;
  return {
    id,
    name: `RHS ${h}×${b}×${t}`,
    family: 'RHS',
    h,
    b,
    tw: t,
    tf: t,
    r,
    area: Math.round(area),
    massPerM: Number(massPerM.toFixed(2)),
    Ix: Math.round(Ix),
    Iy: Math.round(Iy),
    Wx: Math.round(Wx),
    Wy: Math.round(Wy),
    Wpx: Math.round(Wpx),
    ix: Number(ix.toFixed(1)),
    iy: Number(iy.toFixed(1)),
    Avz: Math.round(Avz),
    perimeter: Math.round(perimeter),
  };
}

function makeIBeam(
  id: string,
  name: string,
  family: 'HEA' | 'HEB' | 'IPE',
  h: number,
  b: number,
  tw: number,
  tf: number,
  r: number,
  area: number,
  IxCm4: number,
  IyCm4: number,
  WpxCm3: number
): SteelProfile {
  const massPerM = (area * 7850) / 1e6;
  const Ix = IxCm4 * 1e4;
  const Iy = IyCm4 * 1e4;
  const Wx = Ix / (h / 2);
  const Wy = Iy / (b / 2);
  const Wpx = WpxCm3 * 1e3;
  const ix = Math.sqrt(Ix / area);
  const iy = Math.sqrt(Iy / area);
  const Avz = Math.max(h * tw, area - 2 * b * tf + (tw + 2 * r) * tf);
  const perimeter = 2 * (h + 2 * b - tw);
  return {
    id,
    name,
    family,
    h,
    b,
    tw,
    tf,
    r,
    area,
    massPerM: Number(massPerM.toFixed(2)),
    Ix,
    Iy,
    Wx: Math.round(Wx),
    Wy: Math.round(Wy),
    Wpx,
    ix: Number(ix.toFixed(1)),
    iy: Number(iy.toFixed(1)),
    Avz: Math.round(Avz),
    perimeter: Math.round(perimeter),
  };
}

function makeUPN(
  id: string,
  h: number,
  b: number,
  tw: number,
  tf: number,
  r: number,
  area: number,
  IxCm4: number,
  IyCm4: number
): SteelProfile {
  const massPerM = (area * 7850) / 1e6;
  const Ix = IxCm4 * 1e4;
  const Iy = IyCm4 * 1e4;
  const Wx = Ix / (h / 2);
  const Wy = Iy / (b * 0.65);
  return {
    id,
    name: `UPN ${h}`,
    family: 'UPN',
    h,
    b,
    tw,
    tf,
    r,
    area,
    massPerM: Number(massPerM.toFixed(2)),
    Ix,
    Iy,
    Wx: Math.round(Wx),
    Wy: Math.round(Wy),
    Wpx: Math.round(Wx * 1.18),
    ix: Number(Math.sqrt(Ix / area).toFixed(1)),
    iy: Number(Math.sqrt(Iy / area).toFixed(1)),
    Avz: Math.round(h * tw),
    perimeter: Math.round(2 * h + 4 * b - 2 * tw),
  };
}

function makeAngle(id: string, h: number, t: number): SteelProfile {
  const r = Math.min(t * 1.2, 10);
  const area = (2 * h - t) * t;
  const massPerM = (area * 7850) / 1e6;
  // Approximate second moment about centroidal principal axes
  const Ix = (area * h * h) / 10.5;
  const Wx = Ix / (0.7 * h);
  return {
    id,
    name: `L ${h}×${h}×${t}`,
    family: 'L',
    h,
    b: h,
    tw: t,
    tf: t,
    r,
    area: Math.round(area),
    massPerM: Number(massPerM.toFixed(2)),
    Ix: Math.round(Ix),
    Iy: Math.round(Ix * 0.4),
    Wx: Math.round(Wx),
    Wy: Math.round(Wx),
    Wpx: Math.round(Wx * 1.4),
    ix: Number((0.305 * h).toFixed(1)),
    iy: Number((0.195 * h).toFixed(1)),
    Avz: Math.round(h * t),
    perimeter: Math.round(4 * h),
  };
}

export const STEEL_PROFILES: SteelProfile[] = [
  // Square Hollow Sections (SHS) — default matching crisp tubular reference aesthetic
  makeSHS('SHS100x5', 100, 5),
  makeSHS('SHS120x5', 120, 5),
  makeSHS('SHS120x6', 120, 6),
  makeSHS('SHS140x6', 140, 6),
  makeSHS('SHS150x6', 150, 6),
  makeSHS('SHS160x8', 160, 8),
  makeSHS('SHS80x4', 80, 4),
  makeSHS('SHS80x5', 80, 5),
  makeSHS('SHS60x4', 60, 4),

  // Rectangular Hollow Sections (RHS)
  makeRHS('RHS160x80x5', 160, 80, 5),
  makeRHS('RHS140x80x5', 140, 80, 5),
  makeRHS('RHS120x80x5', 120, 80, 5),
  makeRHS('RHS120x60x4', 120, 60, 4),
  makeRHS('RHS100x60x4', 100, 60, 4),
  makeRHS('RHS100x50x4', 100, 50, 4),
  makeRHS('RHS80x50x4', 80, 50, 4),
  makeRHS('RHS80x40x3.2', 80, 40, 3.2),

  // Wide Flange H-Beams (HEA / HEB)
  makeIBeam('HEA120', 'HEA 120', 'HEA', 114, 120, 5, 8, 12, 2530, 606, 231, 119),
  makeIBeam('HEA140', 'HEA 140', 'HEA', 133, 140, 5.5, 8.5, 12, 3140, 1033, 389, 173),
  makeIBeam('HEA160', 'HEA 160', 'HEA', 152, 160, 6, 9, 15, 3880, 1673, 616, 245),
  makeIBeam('HEA200', 'HEA 200', 'HEA', 190, 200, 6.5, 10, 18, 5380, 3692, 1336, 429),
  makeIBeam('HEB140', 'HEB 140', 'HEB', 140, 140, 7, 12, 12, 4300, 1509, 550, 245),
  makeIBeam('HEB160', 'HEB 160', 'HEB', 160, 160, 8, 13, 15, 5430, 2492, 889, 354),
  makeIBeam('HEB200', 'HEB 200', 'HEB', 200, 200, 9, 15, 18, 7810, 5696, 2003, 643),

  // European I-Beams (IPE)
  makeIBeam('IPE140', 'IPE 140', 'IPE', 140, 73, 4.7, 6.9, 7, 1640, 541, 44.9, 88.3),
  makeIBeam('IPE160', 'IPE 160', 'IPE', 160, 82, 5.0, 7.4, 9, 2010, 869, 68.3, 124),
  makeIBeam('IPE180', 'IPE 180', 'IPE', 180, 91, 5.3, 8.0, 9, 2390, 1317, 101, 166),
  makeIBeam('IPE200', 'IPE 200', 'IPE', 200, 100, 5.6, 8.5, 12, 2850, 1943, 142, 221),
  makeIBeam('IPE240', 'IPE 240', 'IPE', 240, 120, 6.2, 9.8, 15, 3910, 3892, 284, 367),
  makeIBeam('IPE300', 'IPE 300', 'IPE', 300, 150, 7.1, 10.7, 15, 5380, 8356, 604, 628),

  // Channels & Angles
  makeUPN('UPN100', 100, 50, 6, 8.5, 8.5, 1350, 206, 29.3),
  makeUPN('UPN120', 120, 55, 7, 9, 9, 1700, 364, 43.2),
  makeUPN('UPN160', 160, 65, 7.5, 10.5, 10.5, 2400, 925, 85.3),
  makeAngle('L60x6', 60, 6),
  makeAngle('L80x8', 80, 8),
  makeAngle('L100x10', 100, 10),
];

export const PROFILE_MAP: Record<string, SteelProfile> = Object.fromEntries(
  STEEL_PROFILES.map((p) => [p.id, p])
);

export function getProfile(id: string): SteelProfile {
  return PROFILE_MAP[id] ?? PROFILE_MAP['SHS120x5'];
}

export const COLUMN_PROFILE_OPTIONS = STEEL_PROFILES.filter((p) =>
  ['SHS', 'HEA', 'HEB'].includes(p.family) && p.h >= 100
);

export const BEAM_PROFILE_OPTIONS = STEEL_PROFILES.filter((p) =>
  ['RHS', 'SHS', 'IPE', 'HEA', 'UPN'].includes(p.family) && p.h >= 100
);

export const SUB_BEAM_PROFILE_OPTIONS = STEEL_PROFILES.filter((p) =>
  ['RHS', 'SHS', 'IPE', 'UPN'].includes(p.family) && p.h >= 80 && p.h <= 200
);

export const BRACE_PROFILE_OPTIONS = STEEL_PROFILES.filter((p) =>
  ['RHS', 'SHS', 'L', 'UPN'].includes(p.family) && p.h <= 140
);

export const GIRT_PROFILE_OPTIONS = STEEL_PROFILES.filter((p) =>
  ['RHS', 'SHS', 'UPN', 'L'].includes(p.family) && p.h <= 120
);

export const STEEL_GRADES: Record<SteelGradeId, SteelGrade> = {
  S235: {
    id: 'S235',
    name: 'S235JR',
    standard: 'EN 10025-2',
    fy: 235,
    fu: 360,
    E: 210000,
    G: 81000,
    density: 7850,
  },
  S275: {
    id: 'S275',
    name: 'S275JR',
    standard: 'EN 10025-2',
    fy: 275,
    fu: 430,
    E: 210000,
    G: 81000,
    density: 7850,
  },
  S355: {
    id: 'S355',
    name: 'S355J2',
    standard: 'EN 10025-2',
    fy: 355,
    fu: 510,
    E: 210000,
    G: 81000,
    density: 7850,
  },
  A36: {
    id: 'A36',
    name: 'ASTM A36',
    standard: 'ASTM A36',
    fy: 250,
    fu: 400,
    E: 200000,
    G: 77200,
    density: 7850,
  },
  A992: {
    id: 'A992',
    name: 'ASTM A992',
    standard: 'ASTM A992',
    fy: 345,
    fu: 450,
    E: 200000,
    G: 77200,
    density: 7850,
  },
};

export function boltMassKg(diameterMm: number, lengthMm: number): number {
  const shankArea = Math.PI * (diameterMm / 2) ** 2;
  const volMm3 = shankArea * lengthMm + shankArea * diameterMm * 1.45; // head + nut + washer
  return (volMm3 * 7850) / 1e9;
}
