import { Download } from 'lucide-react';
import { PlatformAssembly } from '../core/types';

interface BomExportViewProps {
  assembly: PlatformAssembly;
  onExport: (format: 'dxf' | 'stl' | 'step' | 'pdf' | 'xlsx' | 'csv') => void;
  exportBlockers?: string[];
}

const EXPORT_ITEMS: Array<{
  id: 'dxf' | 'stl' | 'step' | 'pdf' | 'xlsx' | 'csv';
  title: string;
  desc: string;
}> = [
  { id: 'dxf', title: 'DXF (AutoCAD)', desc: 'Bounding-box wireframe, bolt points & mm — not a fabrication drawing' },
  { id: 'stl', title: 'STL (Binary 3D)', desc: 'Watertight solid mesh exported in millimeters' },
  { id: 'step', title: 'STEP (AP214)', desc: 'Rectangular block per part — reference only' },
  { id: 'pdf', title: 'PDF Report', desc: 'Engineering checks, 3D snapshot & full BOM' },
  { id: 'xlsx', title: 'XLSX Workbook', desc: 'Summary, cut list, calcs & assembly sheets' },
  { id: 'csv', title: 'CSV Cut List', desc: 'Spreadsheet-ready BOM with lengths & masses' },
];

export function BomExportView({ assembly, onExport, exportBlockers = [] }: BomExportViewProps) {
  const { summary, bom } = assembly;
  const totalQty = bom.reduce((s, r) => s + r.qty, 0);

  return (
    <div className="h-full overflow-y-auto cad-scroll bg-[#f4f7fa]">
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Top Summary */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <p className="text-xs text-slate-500">
              {assembly.config.projectTitle} · {assembly.config.lengthMm} × {assembly.config.widthMm} × {assembly.config.heightMm} mm · {assembly.config.steelGrade}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 mt-1">
              Bill of Materials & Fabrication Exports
            </h1>
          </div>
          <div className="flex items-center gap-6 text-right">
            <div>
              <p className="text-xs text-slate-500">Total Steel Weight</p>
              <p className="text-xl font-mono font-semibold text-slate-900 tabular-nums">
                {summary.totalWeightKg.toFixed(1)} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Surface Area</p>
              <p className="text-xl font-mono font-semibold text-slate-900 tabular-nums">
                {summary.totalSurfaceAreaM2.toFixed(2)} m²
              </p>
            </div>
          </div>
        </div>

        {/* Mass Breakdown Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs border-b border-slate-200 pb-6">
          <div>
            <p className="text-slate-500">Structural Members</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 text-sm">
              {summary.membersWeightKg.toFixed(1)} kg
            </p>
          </div>
          <div>
            <p className="text-slate-500">Plates & Gussets</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 text-sm">
              {summary.platesWeightKg.toFixed(1)} kg
            </p>
          </div>
          <div>
            <p className="text-slate-500">Bolted Fasteners</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 text-sm">
              {summary.boltsWeightKg.toFixed(1)} kg
            </p>
          </div>
          <div>
            <p className="text-slate-500">Access Ladder</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 text-sm">
              {summary.ladderWeightKg.toFixed(1)} kg
            </p>
          </div>
          <div>
            <p className="text-slate-500">Bolts / Anchors</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 text-sm">
              {summary.boltCount} / {summary.anchorBoltCount} pcs
            </p>
          </div>
          <div>
            <p className="text-slate-500">Steel Intensity</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 text-sm">
              {summary.weightPerM2.toFixed(1)} kg/m²
            </p>
          </div>
        </div>

        {exportBlockers.length > 0 && (
          <div className="px-3 py-2 bg-red-50 border border-red-300 text-red-800 text-[11px] rounded-md">
            Fabrication export blocked: {exportBlockers.join('; ')}. PDF/XLSX reports remain available, labelled preliminary.
          </div>
        )}
        <p className="text-[11px] text-slate-500">
          Cylinder operating load ({summary.cylindersWeightKg.toFixed(0)} kg) is excluded from fabrication BOM and total steel weight.
        </p>

        {/* Export Cards */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Export CAD & Fabrication Package</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {EXPORT_ITEMS.map((item) => {
              const blocked = exportBlockers.length > 0 && ['dxf', 'stl', 'step', 'csv'].includes(item.id);
              return (
              <button
                key={item.id}
                disabled={blocked}
                onClick={() => onExport(item.id)}
                className={`flex items-center justify-between px-4 py-3 bg-white border rounded-lg text-left transition-colors group ${blocked ? 'border-slate-200 opacity-45 cursor-not-allowed' : 'border-slate-200 hover:border-[#0f4c81] hover:bg-blue-50/30 cursor-pointer'}`}
              >
                <div className="min-w-0 pr-3">
                  <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                </div>
                <Download className="w-4 h-4 text-slate-400 group-hover:text-[#0f4c81] shrink-0" />
              </button>
              );
            })}
          </div>
        </section>

        {/* Full BOM Table */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Complete Fabrication Cut List</h2>
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Mark</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Profile / Spec</th>
                    <th className="py-2.5 px-3">Material</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Cut (mm)</th>
                    <th className="py-2.5 px-3">Angles</th>
                    <th className="py-2.5 px-3 text-right">Unit kg</th>
                    <th className="py-2.5 px-3 text-right">Total kg</th>
                    <th className="py-2.5 px-3 text-right">Area m²</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {bom.map((r) => (
                    <tr key={`${r.itemNo}-${r.mark}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{r.itemNo}</td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#0f4c81]">{r.mark}</td>
                      <td className="py-2.5 px-3 text-slate-700">{r.categoryLabel}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">{r.profile}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{r.material}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">{r.qty}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {r.lengthMm ?? 'Plate'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {r.cutAngles}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {r.unitWeightKg.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {r.totalWeightKg.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {r.totalAreaM2.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900">
                    <td colSpan={5} className="py-2.5 px-3">
                      Total Assembly Summary
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totalQty}</td>
                    <td colSpan={3} />
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {summary.totalWeightKg.toFixed(1)} kg
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {summary.totalSurfaceAreaM2.toFixed(2)} m²
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
