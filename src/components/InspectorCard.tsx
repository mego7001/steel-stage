import { X } from 'lucide-react';
import { SteelComponent } from '../core/types';

interface InspectorCardProps {
  component: SteelComponent;
  onClose: () => void;
  onSelectConnected: (id: string) => void;
}

export function InspectorCard({ component, onClose, onSelectConnected }: InspectorCardProps) {
  const utilPct =
    component.utilization !== undefined ? Number((component.utilization * 100).toFixed(1)) : null;
  const utilStatus =
    utilPct === null ? null : utilPct <= 85 ? 'PASS' : utilPct <= 100 ? 'WARN' : 'FAIL';

  const utilColorClass =
    utilStatus === 'PASS'
      ? 'text-emerald-700'
      : utilStatus === 'WARN'
        ? 'text-amber-700'
        : 'text-red-700';

  const isPlate = component.category.includes('Plate');

  return (
    <div className="absolute top-16 right-4 w-[292px] bg-white/95 border border-slate-300/90 rounded-lg shadow-lg z-20 overflow-hidden">
      <div className="flex items-start justify-between px-4 py-3 border-b border-slate-200">
        <div className="min-w-0">
          <p className="text-[11px] font-mono text-[#0f4c81] font-semibold">
            {component.mark} · {component.id}
          </p>
          <h3 className="text-sm font-semibold text-slate-900 truncate mt-0.5">{component.name}</h3>
          <p className="text-xs text-slate-500">{component.subGroup}</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close component inspector"
          className="p-1 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-3 space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-y-2 gap-x-3">
          <div>
            <p className="text-slate-500 text-[11px]">Profile / Spec</p>
            <p className="font-mono font-medium text-slate-900">{component.profileName}</p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">Material</p>
            <p className="font-mono font-medium text-slate-900">{component.material}</p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">{isPlate ? 'Thickness' : 'Cut Length'}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900">
              {isPlate
                ? `${component.plateThicknessMm} mm`
                : `${component.cutLengthMm.toFixed(1)} mm`}
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">{isPlate ? 'Dimensions' : 'System Length'}</p>
            <p className="font-mono tabular-nums text-slate-800">
              {isPlate
                ? `${component.plateWidthMm}×${component.plateHeightMm}`
                : `${component.systemLengthMm.toFixed(1)} mm`}
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">Mass</p>
            <p className="font-mono tabular-nums font-medium text-slate-900">
              {component.weightKg.toFixed(2)} kg
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">Surface Area</p>
            <p className="font-mono tabular-nums text-slate-800">
              {component.surfaceAreaM2.toFixed(3)} m²
            </p>
          </div>
          {!isPlate && (
            <div>
              <p className="text-slate-500 text-[11px]">End Cut Angles</p>
              <p className="font-mono tabular-nums text-slate-800">
                {component.cutAngleStartDeg}° / {component.cutAngleEndDeg}°
              </p>
            </div>
          )}
          <div>
            <p className="text-slate-500 text-[11px]">Connected Bolts</p>
            <p className="font-mono tabular-nums text-slate-800">{component.boltCount} pcs</p>
          </div>
        </div>

        {utilPct !== null && utilStatus && (
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-slate-500">Code Utilization</span>
              <span className={`font-mono tabular-nums font-semibold ${utilColorClass}`}>
                {utilPct}% · {utilStatus}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  utilStatus === 'PASS'
                    ? 'bg-emerald-600'
                    : utilStatus === 'WARN'
                      ? 'bg-amber-500'
                      : 'bg-red-600'
                }`}
                style={{ width: `${Math.min(100, utilPct)}%` }}
              />
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100">
          <p className="text-[11px] text-slate-500 mb-1">Fabrication & Trim Notes</p>
          <p className="text-slate-700 leading-relaxed">{component.notes}</p>
        </div>

        {component.connectedTo.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500 mb-1">Connected Members</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {component.connectedTo.map((cid) => (
                <button
                  key={cid}
                  onClick={() => onSelectConnected(cid)}
                  className="font-mono text-[11px] text-[#0f4c81] hover:underline cursor-pointer"
                >
                  {cid}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
