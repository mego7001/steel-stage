import { X, RotateCcw, Bookmark } from 'lucide-react';
import { NumericInput } from './NumericInput';
import {
  BEAM_PROFILE_OPTIONS,
  BRACE_PROFILE_OPTIONS,
  COLUMN_PROFILE_OPTIONS,
  GIRT_PROFILE_OPTIONS,
  STEEL_GRADES,
  SUB_BEAM_PROFILE_OPTIONS,
} from '../core/profiles';
import {
  BracingArrangement,
  CylinderOrientation,
  EngineeringCode,
  PlatformConfig,
  SteelGradeId,
  StructuralSystem,
} from '../core/types';

interface ParametersDrawerProps {
  config: PlatformConfig;
  onChange: (patch: Partial<PlatformConfig>) => void;
  onSwitchSystem: (system: StructuralSystem) => void;
  onReset: () => void;
  onClose: () => void;
  onSavePreset: (name: string) => void;
  presets: Array<{ name: string; config: PlatformConfig }>;
  onLoadPreset: (config: PlatformConfig) => void;
}

const BRACING_OPTIONS: Array<{ value: BracingArrangement; label: string }> = [
  { value: 'X', label: 'X-Brace (Center Splice)' },
  { value: 'X_OFFSET', label: 'X-Brace (Offset Planes)' },
  { value: 'SINGLE_DIAG', label: 'Single Diagonal' },
  { value: 'K_BRACE', label: 'Chevron / K-Brace' },
  { value: 'NONE', label: 'None' },
];

export function ParametersDrawer({
  config,
  onChange,
  onSwitchSystem,
  onReset,
  onClose,
  onSavePreset,
  presets,
  onLoadPreset,
}: ParametersDrawerProps) {
  const numInput = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onVal: (v: number) => void,
    unit = 'mm'
  ) => (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-[11px] text-slate-400">{unit}</span>
      </div>
      <NumericInput
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={onVal}
        ariaLabel={`${label} ${unit}`}
        className="h-8 px-2.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0f4c81] focus:ring-1 focus:ring-[#0f4c81]/30"
      />
    </label>
  );

  const selectInput = (
    label: string,
    value: string,
    options: Array<{ value: string; label: string }>,
    onVal: (v: string) => void
  ) => (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-slate-600">{label}</span>
      <select
        value={value}
        onChange={(e) => onVal(e.target.value)}
        className="h-8 px-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0f4c81] focus:ring-1 focus:ring-[#0f4c81]/30"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <aside className="absolute top-16 left-4 bottom-24 w-[288px] bg-white/95 border border-slate-300/90 rounded-lg shadow-lg z-20 flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Parameters</h2>
          <p className="text-[11px] text-slate-500">All geometry in millimeters</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onReset}
            title="Reset to default 5300×2250×5880 mm"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            aria-label="Close parameters"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto cad-scroll px-4 py-3 space-y-5">
        {/* Chassis System Switch (Box Tubes vs I/H-Beams w/ Stand vs Hybrid) */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1">
            Structural Chassis
          </h3>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'box', label: 'Box Tubes' },
                { id: 'beam', label: 'I/H-Beams' },
                { id: 'hybrid', label: 'Hybrid' },
              ] as Array<{ id: StructuralSystem; label: string }>
            ).map((sys) => (
              <button
                key={sys.id}
                onClick={() => onSwitchSystem(sys.id)}
                className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  config.structuralSystem === sys.id
                    ? 'bg-[#0f4c81] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sys.label}
              </button>
            ))}
          </div>
          <div className="space-y-1 pt-0.5">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeBaseStiffeners}
                onChange={(e) => onChange({ includeBaseStiffeners: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              Base plate stand stiffener ribs
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeWebStiffeners}
                onChange={(e) => onChange({ includeWebStiffeners: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              H/I-column web continuity stiffeners
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeCapPlates}
                onChange={(e) => onChange({ includeCapPlates: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              Column top closure cap plates
            </label>
          </div>
        </section>

        {/* Custom Cylinders & Complete Closures */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1">
            <h3 className="text-xs font-semibold text-slate-800">Cylinders & Closures</h3>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeCylinders}
                onChange={(e) => onChange({ includeCylinders: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              Enable
            </label>
          </div>
          {config.includeCylinders && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['horizontal', 'vertical'] as CylinderOrientation[]).map((ori) => (
                  <button
                    key={ori}
                    onClick={() => onChange({ cylinderOrientation: ori })}
                    className={`py-1 text-[11px] font-medium rounded-md capitalize transition-colors cursor-pointer ${
                      config.cylinderOrientation === ori
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ori === 'horizontal' ? 'Horizontal Cradle' : 'Vertical Collar'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {numInput('Count', config.cylinderCount, 1, 4, 1, (v) => onChange({ cylinderCount: v }), 'qty')}
                {numInput('Outer Dia.', config.cylinderDiameterMm, 200, 1800, 10, (v) => onChange({ cylinderDiameterMm: v }))}
                {numInput('Length / H', config.cylinderLengthMm, 400, 3200, 50, (v) => onChange({ cylinderLengthMm: v }))}
                {numInput('Stand Ht.', config.cylinderStandHeightMm, 60, 800, 10, (v) => onChange({ cylinderStandHeightMm: v }))}
                {numInput('Shell t', config.cylinderWallMm, 4, 40, 1, (v) => onChange({ cylinderWallMm: v }))}
                {numInput('Op. Mass', config.cylinderWeightKg, 50, 5000, 25, (v) => onChange({ cylinderWeightKg: v }), 'kg')}
              </div>
              <div className="space-y-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.cylinderIncludeStraps}
                    onChange={(e) => onChange({ cylinderIncludeStraps: e.target.checked })}
                    className="accent-[#0f4c81]"
                  />
                  {config.cylinderOrientation === 'horizontal'
                    ? 'Bolted hold-down clamp straps'
                    : 'Upper clamp collar ring'}
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.cylinderIncludeClosureDeck}
                    onChange={(e) => onChange({ cylinderIncludeClosureDeck: e.target.checked })}
                    className="accent-[#0f4c81]"
                  />
                  Full deck closure plate (CNC cutout)
                </label>
              </div>
            </div>
          )}
        </section>

        {/* Dimensions */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1">
            Overall Envelope
          </h3>
          <div className="grid grid-cols-1 gap-2.5">
            {numInput('Length (X)', config.lengthMm, 1800, 18000, 50, (v) => onChange({ lengthMm: v }))}
            <div className="grid grid-cols-2 gap-2">
              {numInput('Width (Z)', config.widthMm, 1200, 10000, 50, (v) => onChange({ widthMm: v }))}
              {numInput('Height (Y)', config.heightMm, 1800, 12000, 50, (v) => onChange({ heightMm: v }))}
            </div>
          </div>
        </section>

        {/* Bay Distribution */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1">
            <h3 className="text-xs font-semibold text-slate-800">Bay Distribution</h3>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoBays}
                onChange={(e) => onChange({ autoBays: e.target.checked })}
                className="accent-[#0f4c81] rounded"
              />
              Auto bays
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {numInput('X Bays', config.baysX, 1, 6, 1, (v) => onChange({ baysX: v, autoBays: false }), 'qty')}
            {numInput('Z Bays', config.baysZ, 1, 4, 1, (v) => onChange({ baysZ: v, autoBays: false }), 'qty')}
            {numInput('Tiers', config.tiersY, 1, 4, 1, (v) => onChange({ tiersY: v, autoBays: false }), 'qty')}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {numInput('Deck Stringers', config.deckStringers, 0, 6, 1, (v) => onChange({ deckStringers: v }), 'qty')}
            {numInput('End Girt Rows', config.endGirtRows, 0, 8, 1, (v) => onChange({ endGirtRows: v }), 'qty')}
          </div>
        </section>

        {/* Structural Profiles */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1">
            Structural Profiles
          </h3>
          {selectInput(
            'Columns',
            config.columnProfileId,
            COLUMN_PROFILE_OPTIONS.map((p) => ({ value: p.id, label: `${p.name} (${p.massPerM} kg/m)` })),
            (v) => onChange({ columnProfileId: v })
          )}
          {selectInput(
            'Main Deck Beams',
            config.mainBeamProfileId,
            BEAM_PROFILE_OPTIONS.map((p) => ({ value: p.id, label: `${p.name} (${p.massPerM} kg/m)` })),
            (v) => onChange({ mainBeamProfileId: v })
          )}
          {selectInput(
            'Deck Stringers',
            config.subBeamProfileId,
            SUB_BEAM_PROFILE_OPTIONS.map((p) => ({ value: p.id, label: `${p.name} (${p.massPerM} kg/m)` })),
            (v) => onChange({ subBeamProfileId: v })
          )}
          {selectInput(
            'Diagonal Bracing',
            config.braceProfileId,
            BRACE_PROFILE_OPTIONS.map((p) => ({ value: p.id, label: `${p.name} (${p.massPerM} kg/m)` })),
            (v) => onChange({ braceProfileId: v })
          )}
          {selectInput(
            'End Frame Girts',
            config.girtProfileId,
            GIRT_PROFILE_OPTIONS.map((p) => ({ value: p.id, label: `${p.name} (${p.massPerM} kg/m)` })),
            (v) => onChange({ girtProfileId: v })
          )}
        </section>

        {/* Bracing & Accessories */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1">
            Bracing & Framing
          </h3>
          {selectInput('Longitudinal Bracing', config.longBracing, BRACING_OPTIONS, (v) =>
            onChange({ longBracing: v as BracingArrangement })
          )}
          {selectInput('Transverse Bracing', config.transBracing, BRACING_OPTIONS, (v) =>
            onChange({ transBracing: v as BracingArrangement })
          )}
          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeEndGirts}
                onChange={(e) => onChange({ includeEndGirts: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              Include end-frame horizontal girts
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeLadder}
                onChange={(e) => onChange({ includeLadder: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              Include side access ladder
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeDeckPlate}
                onChange={(e) => onChange({ includeDeckPlate: e.target.checked })}
                className="accent-[#0f4c81]"
              />
              Show translucent deck plate preview
            </label>
          </div>
        </section>

        {/* Connections & Fasteners */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1">
            Plates & Bolted Joints
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {numInput('Base PL', config.basePlateThicknessMm, 8, 40, 2, (v) =>
              onChange({ basePlateThicknessMm: v })
            )}
            {numInput('Gusset', config.gussetThicknessMm, 6, 25, 2, (v) =>
              onChange({ gussetThicknessMm: v })
            )}
            {numInput('End PL', config.endPlateThicknessMm, 8, 30, 2, (v) =>
              onChange({ endPlateThicknessMm: v })
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {selectInput(
              'Bolt Size',
              String(config.boltDiameterMm),
              [
                { value: '16', label: 'M16' },
                { value: '20', label: 'M20' },
                { value: '24', label: 'M24' },
              ],
              (v) => onChange({ boltDiameterMm: Number(v) as 16 | 20 | 24 })
            )}
            {selectInput(
              'Bolt Class',
              config.boltGrade,
              [
                { value: '8.8', label: 'ISO 8.8' },
                { value: '10.9', label: 'ISO 10.9' },
                { value: 'A325', label: 'ASTM A325' },
              ],
              (v) => onChange({ boltGrade: v as PlatformConfig['boltGrade'] })
            )}
          </div>
        </section>

        {/* Design Code & Loads */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1">
            Engineering Basis
          </h3>
          {selectInput(
            'Design Code',
            config.designCode,
            [
              { value: 'EC3', label: 'EN 1993-1-1 / 1-8 (Eurocode 3)' },
              { value: 'AISC360', label: 'AISC 360-22 (LRFD)' },
              { value: 'BS5950', label: 'BS 5950-1:2000' },
            ],
            (v) => onChange({ designCode: v as EngineeringCode })
          )}
          {selectInput(
            'Steel Grade',
            config.steelGrade,
            Object.values(STEEL_GRADES).map((g) => ({
              value: g.id,
              label: `${g.name} (fy=${g.fy} MPa)`,
            })),
            (v) => onChange({ steelGrade: v as SteelGradeId })
          )}
          <div className="grid grid-cols-3 gap-2">
            {numInput('Live', config.liveLoadKpa, 1, 25, 0.5, (v) => onChange({ liveLoadKpa: v }), 'kPa')}
            {numInput('Dead', config.deadLoadKpa, 0.1, 10, 0.25, (v) => onChange({ deadLoadKpa: v }), 'kPa')}
            {numInput('Wind', config.windPressureKpa, 0, 3.0, 0.1, (v) => onChange({ windPressureKpa: v }), 'kPa')}
          </div>
        </section>

        {/* Saved Local Presets */}
        <section className="space-y-2 pt-1">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1">
            <h3 className="text-xs font-semibold text-slate-800">Saved Configurations</h3>
            <button
              onClick={() => onSavePreset(`${config.lengthMm}×${config.widthMm}×${config.heightMm}`)}
              className="flex items-center gap-1 text-[11px] font-medium text-[#0f4c81] hover:underline cursor-pointer"
            >
              <Bookmark className="w-3 h-3" />
              Save
            </button>
          </div>
          {presets.length > 0 && (
            <div className="space-y-1">
              {presets.map((p, idx) => (
                <button
                  key={`${p.name}-${idx}`}
                  onClick={() => onLoadPreset(p.config)}
                  className="w-full text-left px-2.5 py-1.5 text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md flex items-center justify-between cursor-pointer"
                >
                  <span className="font-mono tabular-nums text-slate-800 truncate">{p.name}</span>
                  <span className="text-[11px] text-slate-500 ml-2">{p.config.steelGrade}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
