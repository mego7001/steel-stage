import { EngineeringCode, PlatformAssembly, StructuralCalcReport } from '../core/types';

interface EngineeringViewProps {
  assembly: PlatformAssembly;
  report: StructuralCalcReport;
  onChangeCode: (code: EngineeringCode) => void;
  onExportPDF: () => void;
}

export function EngineeringView({
  assembly,
  report,
  onChangeCode,
  onExportPDF,
}: EngineeringViewProps) {
  const statusTextClass = (s: 'PASS' | 'WARN' | 'FAIL') =>
    s === 'PASS' ? 'text-emerald-700' : s === 'WARN' ? 'text-amber-700' : 'text-red-700';
  const barColor = (s: 'PASS' | 'WARN' | 'FAIL') =>
    s === 'PASS' ? 'bg-emerald-600' : s === 'WARN' ? 'bg-amber-500' : 'bg-red-600';

  return (
    <div className="h-full overflow-y-auto cad-scroll bg-[#f4f7fa]">
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Heading Row */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <p className="text-xs text-slate-500">
              Structural Calculation & Connection Verification · Units: mm, kN, MPa
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 mt-1">
              {report.codeLabel}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
              {(['EC3', 'AISC360', 'BS5950'] as EngineeringCode[]).map((c) => (
                <button
                  key={c}
                  onClick={() => onChangeCode(c)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    report.code === c
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c === 'EC3' ? 'Eurocode 3' : c === 'AISC360' ? 'AISC 360-22' : 'BS 5950'}
                </button>
              ))}
            </div>
            <button
              onClick={onExportPDF}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0f4c81] hover:bg-[#0c3d68] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Download PDF Report
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs text-slate-500">Overall Verification</p>
            <p className={`text-xl font-semibold mt-1 tabular-nums ${statusTextClass(report.overallStatus)}`}>
              {report.overallStatus} ({(report.maxUtilization * 100).toFixed(1)}%)
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">{report.governingCheck}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Factored Deck Load (ULS)</p>
            <p className="text-xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
              {report.designDeckLoadKpa.toFixed(2)} kN/m²
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              Total vertical {report.totalVerticalLoadKn.toFixed(1)} kN
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Critical Column Reaction</p>
            <p className="text-xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
              {report.columnReactionKn.toFixed(1)} kN
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              Cylinders {report.cylinderLoadKn.toFixed(1)} kN · Wind {report.totalLateralWindKn.toFixed(1)} kN
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Post-Edit Clash Audit</p>
            <p
              className={`text-xl font-mono font-semibold tabular-nums mt-1 ${
                assembly.clashCheck.unintendedIntersections === 0
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {assembly.clashCheck.unintendedIntersections}{' '}
              {assembly.clashCheck.unintendedIntersections === 1 ? 'Warning' : 'Clashes'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {assembly.clashCheck.totalMembersChecked} parts · {assembly.summary.stiffenerCount} stiffeners
            </p>
          </div>
        </div>

        {/* Detailed Code Checks Table */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Member & Connection Verification</h2>
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Member Group</th>
                    <th className="py-2.5 px-3">Check</th>
                    <th className="py-2.5 px-3">Clause</th>
                    <th className="py-2.5 px-3 text-right">Demand</th>
                    <th className="py-2.5 px-3 text-right">Capacity</th>
                    <th className="py-2.5 px-4 w-48">Utilization</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.checks.map((c) => {
                    const pct = Number((c.ratio * 100).toFixed(1));
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{c.memberGroup}</div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">{c.formula}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">{c.checkName}</td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {c.clause}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {c.demand} {c.unit}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {c.capacity} {c.unit}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${barColor(c.status)}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="font-mono tabular-nums text-[11px] w-11 text-right text-slate-800">
                              {pct}%
                            </span>
                          </div>
                        </td>
                        <td className={`py-3 px-3 font-semibold ${statusTextClass(c.status)}`}>
                          {c.status}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Fabrication & Anti-Clash Notes */}
        <section className="space-y-2 border-t border-slate-200 pt-5">
          <h2 className="text-base font-semibold text-slate-900">Connection Geometry & Clearance Audit</h2>
          <ul className="grid md:grid-cols-2 gap-x-8 gap-y-2 text-xs text-slate-700 pt-1">
            {assembly.clashCheck.notes.map((n, i) => (
              <li key={i} className="leading-relaxed">
                {i + 1}. {n}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-slate-500 pt-3">
            Note: Automated calculations use nominal simply-supported member behavior, C30/37 foundation bearing, and uniform load distribution for preliminary design sizing. Verify final site-specific seismic, foundation, and connection details with a licensed structural engineer before fabrication.
          </p>
        </section>
      </div>
    </div>
  );
}
