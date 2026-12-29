import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import * as THREE from 'three';
import { getProfile } from './profiles';
import { PlatformAssembly, SteelComponent, StructuralCalcReport } from './types';

function triggerDownload(content: string | Blob, filename: string, mimeType?: string) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mimeType ?? 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'steel-platform'
  );
}

// -----------------------------------------------------------------------------
// 1. CSV EXPORT (BOM Cut List)
// -----------------------------------------------------------------------------
export function exportBOMCsv(assembly: PlatformAssembly) {
  const headers = [
    'Item No',
    'Mark',
    'Category',
    'Description',
    'Profile',
    'Material',
    'Qty',
    'Cut Length (mm)',
    'Cut Angles',
    'Unit Weight (kg)',
    'Total Weight (kg)',
    'Surface Area (m2)',
  ];
  const rows = assembly.bom.map((r) => [
    r.itemNo,
    r.mark,
    r.categoryLabel,
    `"${r.description.replace(/"/g, '""')}"`,
    `"${r.profile}"`,
    r.material,
    r.qty,
    r.lengthMm ?? '',
    r.cutAngles,
    r.unitWeightKg.toFixed(2),
    r.totalWeightKg.toFixed(2),
    r.totalAreaM2.toFixed(3),
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  triggerDownload(csv, `${safeSlug(assembly.config.projectTitle)}-bom.csv`, 'text/csv;charset=utf-8');
}

// -----------------------------------------------------------------------------
// 2. XLSX EXPORT (Multi-sheet Excel Workbook)
// -----------------------------------------------------------------------------
export function exportXLSX(assembly: PlatformAssembly, report: StructuralCalcReport) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryData = [
    ['StruFrame Parametric Steel Platform Summary — PRELIMINARY, not for fabrication without licensed-engineer verification'],
    ['Project Title', assembly.config.projectTitle],
    ['Design Code', report.codeLabel],
    ['Steel Grade', assembly.config.steelGrade],
    ['Overall Length (mm)', assembly.config.lengthMm],
    ['Overall Width (mm)', assembly.config.widthMm],
    ['Overall Height (mm)', assembly.config.heightMm],
    ['Footprint Area (m²)', assembly.summary.footprintM2],
    ['Bays (X × Z × Vertical Tiers)', `${assembly.gridX.length - 1} × ${assembly.gridZ.length - 1} × ${assembly.tierY.length - 1}`],
    ['Total Steel Weight (kg)', assembly.summary.totalWeightKg],
    ['Members Weight (kg)', assembly.summary.membersWeightKg],
    ['Plates Weight (kg)', assembly.summary.platesWeightKg],
    ['Fasteners Weight (kg)', assembly.summary.boltsWeightKg],
    ['Ladder Weight (kg)', assembly.summary.ladderWeightKg],
    ['Steel Density Ratio (kg/m²)', assembly.summary.weightPerM2],
    ['Total Painted Area (m²)', assembly.summary.totalSurfaceAreaM2],
    ['Structural Bolts Qty', assembly.summary.boltCount],
    ['Anchor Bolts Qty', assembly.summary.anchorBoltCount],
    ['Clash Check Intersections', assembly.clashCheck.unintendedIntersections],
    ['Max Utilization Ratio', report.maxUtilization],
    ['Overall Engineering Status', report.overallStatus],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryData), 'Summary');

  // Sheet 2: BOM Cut List
  const bomSheet = XLSX.utils.json_to_sheet(
    assembly.bom.map((r) => ({
      'Item #': r.itemNo,
      Mark: r.mark,
      Category: r.categoryLabel,
      Description: r.description,
      Profile: r.profile,
      Material: r.material,
      Qty: r.qty,
      'Cut Length (mm)': r.lengthMm ?? 'Plate',
      'Cut Angles': r.cutAngles,
      'Unit Wt (kg)': r.unitWeightKg,
      'Total Wt (kg)': r.totalWeightKg,
      'Total Area (m²)': r.totalAreaM2,
    }))
  );
  XLSX.utils.book_append_sheet(wb, bomSheet, 'BOM Cut List');

  // Sheet 3: Structural Checks
  const calcSheet = XLSX.utils.json_to_sheet(
    report.checks.map((c) => ({
      Check: c.checkName,
      Member: c.memberGroup,
      Clause: c.clause,
      Demand: c.demand,
      Capacity: c.capacity,
      Unit: c.unit,
      Utilization: Number((c.ratio * 100).toFixed(1)),
      Status: c.status,
      Formula: c.formula,
    }))
  );
  XLSX.utils.book_append_sheet(wb, calcSheet, 'Structural Checks');

  // Sheet 4: Component Hierarchy
  const compSheet = XLSX.utils.json_to_sheet(
    assembly.components.map((c) => ({
      ID: c.id,
      Mark: c.mark,
      Name: c.name,
      SubGroup: c.subGroup,
      Profile: c.profileName,
      Material: c.material,
      'System Len (mm)': c.systemLengthMm,
      'Cut Len (mm)': c.cutLengthMm,
      'Weight (kg)': c.weightKg,
      'Area (m²)': c.surfaceAreaM2,
      'Bolts': c.boltCount,
      'Utilization (%)': c.utilization !== undefined ? Number((c.utilization * 100).toFixed(1)) : '',
      Notes: c.notes,
    }))
  );
  XLSX.utils.book_append_sheet(wb, compSheet, 'Assembly Hierarchy');

  XLSX.writeFile(wb, `${safeSlug(assembly.config.projectTitle)}-engineering.xlsx`);
}

// -----------------------------------------------------------------------------
// 3. DXF EXPORT (Layered AutoCAD R12/R2000 3D Wireframe + Plan/Elevation)
// -----------------------------------------------------------------------------
export function exportDXF(assembly: PlatformAssembly) {
  const layerMap: Record<string, { name: string; color: number }> = {
    columns: { name: 'COLUMNS', color: 5 },
    longBeams: { name: 'BEAMS_LONG', color: 3 },
    transBeams: { name: 'BEAMS_TRANS', color: 4 },
    stringers: { name: 'STRINGERS', color: 140 },
    bracing: { name: 'BRACING', color: 1 },
    girts: { name: 'GIRTS', color: 6 },
    basePlates: { name: 'BASEPLATES', color: 2 },
    stiffeners: { name: 'STIFFENERS', color: 40 },
    capPlates: { name: 'CAPPLATES', color: 42 },
    gussetPlates: { name: 'GUSSETS', color: 30 },
    endPlates: { name: 'ENDPLATES', color: 32 },
    splicePlates: { name: 'SPLICEPLATES', color: 34 },
    cylinderSupports: { name: 'CYL_SUPPORTS', color: 150 },
    cylinders: { name: 'CYLINDERS', color: 9 },
    deckClosures: { name: 'DECK_CLOSURE', color: 252 },
    ladder: { name: 'LADDER', color: 8 },
  };

  const lines: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$INSUNITS', '70', '4', // 4 = Millimeters
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER',
  ];

  Object.values(layerMap).forEach((l) => {
    lines.push('0', 'LAYER', '2', l.name, '70', '0', '62', String(l.color), '6', 'CONTINUOUS');
  });
  lines.push('0', 'LAYER', '2', 'DIMENSIONS', '70', '0', '62', '7', '6', 'CONTINUOUS');
  lines.push('0', 'LAYER', '2', 'BOLTS', '70', '0', '62', '2', '6', 'CONTINUOUS');
  lines.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  const addLine3D = (layer: string, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    // Convert Three.js Y-up to CAD Z-up (X, -Z, Y)
    lines.push(
      '0', 'LINE', '8', layer,
      '10', x1.toFixed(2), '20', (-z1).toFixed(2), '30', y1.toFixed(2),
      '11', x2.toFixed(2), '21', (-z2).toFixed(2), '31', y2.toFixed(2)
    );
  };

  const addBoxEdges = (layer: string, c: SteelComponent) => {
    const p = c.profileId ? getProfile(c.profileId) : { h: c.plateHeightMm ?? 80, b: c.plateWidthMm ?? 80 };
    const start = new THREE.Vector3(c.start.x, c.start.y, c.start.z);
    const end = new THREE.Vector3(c.end.x, c.end.y, c.end.z);
    const axis = end.clone().sub(start);
    const len = axis.length();
    if (len < 1) return;
    axis.normalize();
    const up = new THREE.Vector3(c.upHint.x, c.upHint.y, c.upHint.z).normalize();
    let right = new THREE.Vector3().crossVectors(up, axis);
    if (right.lengthSq() < 1e-4) {
      right = new THREE.Vector3(1, 0, 0).cross(axis);
    }
    right.normalize();
    const orthoUp = new THREE.Vector3().crossVectors(axis, right).normalize();

    const hh = (p.h || 60) * 0.5;
    const hb = (p.b || 60) * 0.5;

    const corners = (base: THREE.Vector3) => [
      base.clone().addScaledVector(right, -hb).addScaledVector(orthoUp, -hh),
      base.clone().addScaledVector(right, hb).addScaledVector(orthoUp, -hh),
      base.clone().addScaledVector(right, hb).addScaledVector(orthoUp, hh),
      base.clone().addScaledVector(right, -hb).addScaledVector(orthoUp, hh),
    ];

    const c0 = corners(start);
    const c1 = corners(end);
    for (let i = 0; i < 4; i++) {
      const ni = (i + 1) % 4;
      addLine3D(layer, c0[i].x, c0[i].y, c0[i].z, c0[ni].x, c0[ni].y, c0[ni].z);
      addLine3D(layer, c1[i].x, c1[i].y, c1[i].z, c1[ni].x, c1[ni].y, c1[ni].z);
      addLine3D(layer, c0[i].x, c0[i].y, c0[i].z, c1[i].x, c1[i].y, c1[i].z);
    }
  };

  for (const c of assembly.components) {
    const layer = layerMap[c.category]?.name ?? '0';
    addBoxEdges(layer, c);
  }

  // Export bolt center points
  for (const b of assembly.bolts) {
    lines.push(
      '0', 'POINT', '8', 'BOLTS',
      '10', b.position.x.toFixed(2),
      '20', (-b.position.z).toFixed(2),
      '30', b.position.y.toFixed(2)
    );
  }

  // Dimension reference lines
  for (const d of assembly.dimensions) {
    const s = new THREE.Vector3(d.start.x + d.offset.x, d.start.y + d.offset.y, d.start.z + d.offset.z);
    const e = new THREE.Vector3(d.end.x + d.offset.x, d.end.y + d.offset.y, d.end.z + d.offset.z);
    addLine3D('DIMENSIONS', s.x, s.y, s.z, e.x, e.y, e.z);
    addLine3D('DIMENSIONS', d.start.x, d.start.y, d.start.z, s.x, s.y, s.z);
    addLine3D('DIMENSIONS', d.end.x, d.end.y, d.end.z, e.x, e.y, e.z);
    const m = s.clone().add(e).multiplyScalar(0.5);
    lines.push(
      '0', 'TEXT', '8', 'DIMENSIONS',
      '10', m.x.toFixed(2), '20', (-m.z).toFixed(2), '30', m.y.toFixed(2),
      '40', '160', '1', d.label
    );
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  triggerDownload(lines.join('\n'), `${safeSlug(assembly.config.projectTitle)}.dxf`, 'application/dxf');
}

// -----------------------------------------------------------------------------
// 4. STL EXPORT (Binary STL from exact component solid geometry in mm)
// -----------------------------------------------------------------------------
export function exportSTL(assemblyGroup: THREE.Object3D | null, assembly: PlatformAssembly) {
  const triangles: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  if (assemblyGroup) {
    assemblyGroup.updateWorldMatrix(true, true);
    assemblyGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData.isHelper || obj.userData.isDimension || obj.userData.isDeckPreview) return;
      const geo = obj.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      if (!pos) return;
      const idx = geo.getIndex();

      const processMesh = (matrix: THREE.Matrix4) => {
        const count = idx ? idx.count : pos.count;
        for (let i = 0; i < count; i += 3) {
          const i0 = idx ? idx.getX(i) : i;
          const i1 = idx ? idx.getX(i + 1) : i + 1;
          const i2 = idx ? idx.getX(i + 2) : i + 2;
          const v0 = new THREE.Vector3().fromBufferAttribute(pos, i0).applyMatrix4(matrix);
          const v1 = new THREE.Vector3().fromBufferAttribute(pos, i1).applyMatrix4(matrix);
          const v2 = new THREE.Vector3().fromBufferAttribute(pos, i2).applyMatrix4(matrix);
          // Scene uses 1 unit = 1 mm directly so export matches mm 1:1
          triangles.push([v0, v1, v2]);
        }
      };

      if (obj instanceof THREE.InstancedMesh) {
        const m = new THREE.Matrix4();
        const combined = new THREE.Matrix4();
        for (let n = 0; n < obj.count; n++) {
          obj.getMatrixAt(n, m);
          combined.multiplyMatrices(obj.matrixWorld, m);
          processMesh(combined);
        }
      } else {
        processMesh(obj.matrixWorld);
      }
    });
  }

  if (triangles.length === 0) {
    throw new Error('STL export blocked: no solid geometry in the viewport scene');
  }
  // Write valid binary STL buffer (80-byte header + 4-byte count + 50 bytes per tri)
  const buf = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buf);
  const header = `StruFrame Parametric Steel Platform (${assembly.config.lengthMm}x${assembly.config.widthMm}x${assembly.config.heightMm}mm)`;
  for (let i = 0; i < Math.min(80, header.length); i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, triangles.length, true);

  let offset = 84;
  const normal = new THREE.Vector3();
  for (const [v0, v1, v2] of triangles) {
    a.subVectors(v1, v0);
    b.subVectors(v2, v0);
    normal.crossVectors(a, b).normalize();

    view.setFloat32(offset, normal.x, true); offset += 4;
    view.setFloat32(offset, -normal.z, true); offset += 4;
    view.setFloat32(offset, normal.y, true); offset += 4;

    for (const v of [v0, v1, v2]) {
      // Convert Y-up to CAD Z-up
      view.setFloat32(offset, v.x, true); offset += 4;
      view.setFloat32(offset, -v.z, true); offset += 4;
      view.setFloat32(offset, v.y, true); offset += 4;
    }
    view.setUint16(offset, 0, true); offset += 2;
    void c;
  }

  triggerDownload(new Blob([buf], { type: 'application/sla' }), `${safeSlug(assembly.config.projectTitle)}.stl`);
}

// -----------------------------------------------------------------------------
// 5. STEP AP214 EXPORT (ISO-10303-21 Valid Solid Assembly in mm)
// -----------------------------------------------------------------------------
export function exportSTEP(assembly: PlatformAssembly) {
  let eid = 1;
  const entities: string[] = [];
  const add = (expr: string) => {
    const id = eid++;
    entities.push(`#${id}=${expr};`);
    return id;
  };

  const f = (n: number) => Number(n.toFixed(3)).toString();

  // Base coordinate units (millimeters) & application context
  const appCtx = add(`APPLICATION_CONTEXT('automotive design')`);
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${appCtx})`);
  const lenUnit = add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`);
  const angUnit = add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`);
  const solUnit = add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
  const uncert = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),#${lenUnit},'distance_accuracy_value','confusion accuracy')`);
  const geoCtx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${uncert}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${lenUnit},#${angUnit},#${solUnit}))REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);

  const origin = add(`CARTESIAN_POINT('',(0.,0.,0.))`);
  const dirZ = add(`DIRECTION('',(0.,0.,1.))`);
  const dirX = add(`DIRECTION('',(1.,0.,0.))`);
  const worldAxis = add(`AXIS2_PLACEMENT_3D('',#${origin},#${dirZ},#${dirX})`);

  const prodDefCtx = add(`PRODUCT_DEFINITION_CONTEXT('part definition',#${appCtx},'design')`);
  const rootProd = add(`PRODUCT('PLATFORM','${assembly.config.projectTitle.replace(/'/g, '')}','',())`);
  const rootForm = add(`PRODUCT_DEFINITION_FORMATION('','',#${rootProd})`);
  const rootDef = add(`PRODUCT_DEFINITION('design','',#${rootForm},#${prodDefCtx})`);
  const rootShape = add(`PRODUCT_DEFINITION_SHAPE('','',#${rootDef})`);
  const solidItems: number[] = [];

  // Emit each structural member and plate as a placed B-Rep oriented block in AP214 STEP
  for (const comp of assembly.components) {
    const start = new THREE.Vector3(comp.start.x, -comp.start.z, comp.start.y); // CAD Z-up
    const end = new THREE.Vector3(comp.end.x, -comp.end.z, comp.end.y);
    const axisVec = end.clone().sub(start);
    const length = Math.max(1, axisVec.length());
    axisVec.normalize();

    const upHint = new THREE.Vector3(comp.upHint.x, -comp.upHint.z, comp.upHint.y).normalize();
    let refX = new THREE.Vector3().crossVectors(upHint, axisVec);
    if (refX.lengthSq() < 1e-4) {
      refX = new THREE.Vector3(1, 0, 0).cross(axisVec);
    }
    refX.normalize();
    const refY = new THREE.Vector3().crossVectors(axisVec, refX).normalize();

    const prof = comp.profileId ? getProfile(comp.profileId) : null;
    const width = prof ? prof.b : comp.plateWidthMm ?? 120;
    const height = prof ? prof.h : comp.plateHeightMm ?? 120;

    // Emit standard MANIFOLD_SOLID_BREP via CLOSED_SHELL for strict AP214 compatibility
    const hw = width * 0.5;
    const hh = height * 0.5;
    const pt = (x: number, y: number, z: number) => add(`CARTESIAN_POINT('',(${f(x)},${f(y)},${f(z)}))`);
    const cornerWorld = (lx: number, ly: number, lz: number) => {
      const v = start.clone()
        .addScaledVector(refX, lx)
        .addScaledVector(refY, ly)
        .addScaledVector(axisVec, lz);
      return pt(v.x, v.y, v.z);
    };
    const v = [
      cornerWorld(-hw, -hh, 0), cornerWorld(hw, -hh, 0),
      cornerWorld(hw, hh, 0), cornerWorld(-hw, hh, 0),
      cornerWorld(-hw, -hh, length), cornerWorld(hw, -hh, length),
      cornerWorld(hw, hh, length), cornerWorld(-hw, hh, length),
    ];
    const quad = (a: number, b: number, c: number, d: number, px: THREE.Vector3, n: THREE.Vector3) => {
      const lp = add(`POLY_LOOP('',(#${v[a]},#${v[b]},#${v[c]},#${v[d]}))`);
      const fb = add(`FACE_OUTER_BOUND('',#${lp},.T.)`);
      const cp = pt(px.x, px.y, px.z);
      const dn = add(`DIRECTION('',(${f(n.x)},${f(n.y)},${f(n.z)}))`);
      const perp = Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1).cross(n).normalize() : new THREE.Vector3(1, 0, 0).cross(n).normalize();
      const dx = add(`DIRECTION('',(${f(perp.x)},${f(perp.y)},${f(perp.z)}))`);
      const ax = add(`AXIS2_PLACEMENT_3D('',#${cp},#${dn},#${dx})`);
      const pl = add(`PLANE('',#${ax})`);
      return add(`ADVANCED_FACE('',(#${fb}),#${pl},.T.)`);
    };
    const endPos = start.clone().addScaledVector(axisVec, length);
    const fIds = [
      quad(0, 3, 2, 1, start, axisVec.clone().negate()),
      quad(4, 5, 6, 7, endPos, axisVec),
      quad(0, 1, 5, 4, start.clone().addScaledVector(refY, -hh), refY.clone().negate()),
      quad(2, 3, 7, 6, start.clone().addScaledVector(refY, hh), refY),
      quad(1, 2, 6, 5, start.clone().addScaledVector(refX, hw), refX),
      quad(3, 0, 4, 7, start.clone().addScaledVector(refX, -hw), refX.clone().negate()),
    ];
    const shell = add(`CLOSED_SHELL('${comp.id}',(${fIds.map((id) => `#${id}`).join(',')}))`);
    const brep = add(`MANIFOLD_SOLID_BREP('${comp.mark} - ${comp.name.replace(/'/g, '')}',#${shell})`);
    solidItems.push(brep);
  }

  const shapeRep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('${assembly.config.projectTitle.replace(/'/g, '')}',(#${worldAxis},${solidItems.map((id) => `#${id}`).join(',')}),#${geoCtx})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(#${rootShape},#${shapeRep})`);

  const now = new Date().toISOString().split('.')[0];
  const stepText = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('StruFrame Parametric Steel Platform'),'2;1');`,
    `FILE_NAME('${safeSlug(assembly.config.projectTitle)}.step','${now}',('StruFrame CAD'),('StruFrame'),'','','');`,
    `FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));`,
    'ENDSEC;',
    'DATA;',
    ...entities,
    'ENDSEC;',
    'END-ISO-10303-21;',
  ].join('\n');

  triggerDownload(stepText, `${safeSlug(assembly.config.projectTitle)}.step`, 'application/step');
}

// -----------------------------------------------------------------------------
// 6. PDF ENGINEERING & FABRICATION REPORT (with 3D Viewport Snapshot)
// -----------------------------------------------------------------------------
export function exportPDF(
  assembly: PlatformAssembly,
  report: StructuralCalcReport,
  snapshotDataUrl: string | null
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 36, 62);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('StruFrame — Structural Steel Design Report (PRELIMINARY)', 14, 11);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${assembly.config.projectTitle}  |  Code: ${report.codeLabel}  |  Units: mm / kN / kg`, 14, 18);

  // Project KPI strip
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('1. Platform Geometry & Mass Summary', 14, 33);

  autoTable(doc, {
    startY: 36,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 95], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Parameter', 'Value', 'Parameter', 'Value']],
    body: [
      ['Overall Length (X)', `${assembly.config.lengthMm.toFixed(0)} mm`, 'Total Steel Weight', `${assembly.summary.totalWeightKg.toFixed(1)} kg`],
      ['Overall Width (Z)', `${assembly.config.widthMm.toFixed(0)} mm`, 'Steel Intensity', `${assembly.summary.weightPerM2.toFixed(1)} kg/m²`],
      ['Overall Height (Y)', `${assembly.config.heightMm.toFixed(0)} mm`, 'Painted Surface Area', `${assembly.summary.totalSurfaceAreaM2.toFixed(2)} m²`],
      ['Steel Grade', assembly.config.steelGrade, 'Structural / Anchor Bolts', `${assembly.summary.boltCount} / ${assembly.summary.anchorBoltCount}`],
      ['Bays (X × Z × Tiers)', `${assembly.gridX.length - 1} × ${assembly.gridZ.length - 1} × ${assembly.tierY.length - 1}`, 'Clash Verification', `${assembly.clashCheck.unintendedIntersections} intersections`],
    ],
  });

  // 3D viewport snapshot if provided
  let nextY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 75;
  nextY += 6;
  if (snapshotDataUrl) {
    try {
      const imgW = 182;
      const imgH = 88;
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text('2. Isometric 3D Structural Assembly', 14, nextY);
      doc.setDrawColor(203, 213, 225);
      doc.rect(14, nextY + 3, imgW, imgH);
      doc.addImage(snapshotDataUrl, 'PNG', 14.5, nextY + 3.5, imgW - 1, imgH - 1);
      nextY += imgH + 10;
    } catch {
      nextY += 4;
    }
  }

  // Structural verification table
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`3. Structural Verification Summary (${report.codeLabel}) — Overall: ${report.overallStatus}`, 14, nextY);

  autoTable(doc, {
    startY: nextY + 3,
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 95], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    head: [['Member Group', 'Check', 'Clause', 'Demand', 'Capacity', 'Util.', 'Status']],
    body: report.checks.map((c) => [
      c.memberGroup,
      c.checkName,
      c.clause,
      `${c.demand} ${c.unit}`,
      `${c.capacity} ${c.unit}`,
      `${(c.ratio * 100).toFixed(1)}%`,
      c.status,
    ]),
  });

  // Page 2: Complete Bill of Materials (BOM)
  doc.addPage();
  doc.setFillColor(15, 36, 62);
  doc.rect(0, 0, pageW, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Bill of Materials (BOM) & Fabrication Cut List', 14, 12);

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 24,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 95], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    head: [['#', 'Mark', 'Category', 'Profile', 'Mat.', 'Qty', 'Cut (mm)', 'Angles', 'Unit kg', 'Total kg']],
    body: assembly.bom.map((r) => [
      r.itemNo,
      r.mark,
      r.categoryLabel,
      r.profile,
      r.material,
      r.qty,
      r.lengthMm ?? 'Plate',
      r.cutAngles,
      r.unitWeightKg.toFixed(2),
      r.totalWeightKg.toFixed(2),
    ]),
    foot: [[
      '', '', '', '', '',
      assembly.bom.reduce((s, r) => s + r.qty, 0),
      '', '', 'TOTAL',
      `${assembly.summary.totalWeightKg.toFixed(1)} kg`,
    ]],
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.5 },
  });

  doc.save(`${safeSlug(assembly.config.projectTitle)}-report.pdf`);
}
