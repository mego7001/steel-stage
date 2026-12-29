import { Download, X } from 'lucide-react';

export type ExportFormat = 'dxf' | 'stl' | 'step' | 'pdf' | 'xlsx' | 'csv';

interface ExportModalProps {
  onClose: () => void;
  onExport: (format: ExportFormat) => void;
  projectTitle: string;
  exportBlockers?: string[];
}

const FORMATS: Array<{ id: ExportFormat; name: string; ext: string; note: string }> = [
  { id: 'dxf', name: 'AutoCAD DXF', ext: '.dxf', note: '3D bounding-box wireframe with layers, bolt points & mm dimensions — not a fabrication drawing' },
  { id: 'stl', name: '3D Solid Mesh', ext: '.stl', note: 'Binary STL directly in millimeters for CAM/3D print' },
  { id: 'step', name: 'STEP AP214 Assembly', ext: '.step', note: 'Rectangular block per part (profiles/cylinders/holes not modelled) — reference only' },
  { id: 'pdf', name: 'Engineering Report', ext: '.pdf', note: 'Preliminary: 3D snapshot, simplified code checks & BOM' },
  { id: 'xlsx', name: 'Excel Workbook', ext: '.xlsx', note: 'Multi-sheet Summary, BOM, Calcs & Hierarchy' },
  { id: 'csv', name: 'BOM Cut List', ext: '.csv', note: 'RFC-4180 CSV with marks, cut lengths & masses' },
];

export function ExportModal({ onClose, onExport, projectTitle, exportBlockers = [] }: ExportModalProps) {
  const fabricationBlocked = exportBlockers.length > 0;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Export Package</h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">{projectTitle}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {fabricationBlocked && (
          <div className="mx-4 mt-4 px-3 py-2 bg-red-50 border border-red-300 text-red-800 text-[11px] rounded-md">
            Fabrication export blocked: {exportBlockers.join('; ')}. PDF/XLSX reports remain available, labelled preliminary.
          </div>
        )}
        <div className="p-4 grid grid-cols-1 gap-2">
          {FORMATS.map((f) => {
            const blocked = fabricationBlocked && ['dxf', 'stl', 'step', 'csv'].includes(f.id);
            return (
            <button
              key={f.id}
              disabled={blocked}
              onClick={() => {
                onExport(f.id);
                onClose();
              }}
              className={`flex items-center justify-between px-4 py-3 text-left border rounded-lg transition-colors group ${blocked ? 'border-slate-200 opacity-45 cursor-not-allowed' : 'border-slate-200 hover:border-[#0f4c81] hover:bg-blue-50/40 cursor-pointer'}`}
            >
              <div className="min-w-0 pr-4">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold text-slate-900">{f.name}</span>
                  <span className="font-mono text-[11px] text-slate-400">{f.ext}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{f.note}</p>
              </div>
              <Download className="w-4 h-4 text-slate-400 group-hover:text-[#0f4c81] shrink-0" />
            </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
