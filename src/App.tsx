/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, SlidersHorizontal, Sun, Moon } from 'lucide-react';
import { BomExportView } from './components/BomExportView';
import { EngineeringView } from './components/EngineeringView';
import { ExportFormat, ExportModal } from './components/ExportModal';
import { HierarchyDrawer } from './components/HierarchyDrawer';
import { InspectorCard } from './components/InspectorCard';
import { ParametersDrawer } from './components/ParametersDrawer';
import { CameraPreset, Viewport3D, Viewport3DHandle, ViewportLighting } from './components/Viewport3D';
import {
  exportBOMCsv,
  exportDXF,
  exportPDF,
  exportSTEP,
  exportSTL,
  exportXLSX,
} from './core/exporters';
import {
  applyStructuralSystem,
  DEFAULT_PLATFORM_CONFIG,
  generatePlatformAssembly,
} from './core/steelEngine';
import { runStructuralVerification } from './core/structuralCalc';
import {
  FABRICATION_FORMATS,
  fabricationExportBlockers,
  isValidPlatformConfig,
} from './core/validation';
import { EngineeringCode, PlatformConfig, SteelFinish, StructuralSystem } from './core/types';

type ActiveTab = 'viewport' | 'engineering' | 'bom';
type LeftDrawer = 'none' | 'params' | 'hierarchy';

const PRESETS_STORAGE_KEY = 'struframe_presets_v1';

const FINISH_SWATCHES: Array<{ id: SteelFinish; label: string; color: string }> = [
  { id: 'graphite', label: 'Graphite Steel', color: '#525c68' },
  { id: 'galvanized', label: 'Galvanized', color: '#a8b2bc' },
  { id: 'primer', label: 'Oxide Primer', color: '#8d4c40' },
  { id: 'navy', label: 'Industrial Navy', color: '#36506c' },
];

export default function App() {
  const [config, setConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [activeTab, setActiveTab] = useState<ActiveTab>('viewport');
  const [leftDrawer, setLeftDrawer] = useState<LeftDrawer>('none');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [showDimensions, setShowDimensions] = useState(true);
  const [colorByUtilization, setColorByUtilization] = useState(false);
  const [lightingMode, setLightingMode] = useState<ViewportLighting>('drafting');
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [presets, setPresets] = useState<Array<{ name: string; config: PlatformConfig }>>(() => {
    try {
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      // Corrupt/old presets are dropped explicitly, never loaded into the engine.
      return Array.isArray(parsed)
        ? parsed.filter((p) => p && typeof p.name === 'string' && isValidPlatformConfig(p.config))
        : [];
    } catch {
      return [];
    }
  });

  const viewportRef = useRef<Viewport3DHandle | null>(null);

  // Recompute full parametric steel assembly and structural verification whenever config changes
  const { assembly, report } = useMemo(() => {
    const asm = generatePlatformAssembly(config);
    const calc = runStructuralVerification(asm);
    return { assembly: asm, report: calc };
  }, [config]);

  const selectedComponent = useMemo(
    () => assembly.components.find((c) => c.id === selectedComponentId) ?? null,
    [assembly.components, selectedComponentId]
  );

  // Keyboard shortcut: H collapses/expands bottom dock; Esc closes selection/modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSelectedComponentId(null);
        setExportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateConfig = (patch: Partial<PlatformConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleSwitchSystem = (system: StructuralSystem) => {
    setConfig((prev) => applyStructuralSystem(prev, system));
  };

  const handleSavePreset = (name: string) => {
    const next = [{ name, config: { ...config } }, ...presets.filter((p) => p.name !== name)].slice(0, 8);
    setPresets(next);
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const flashNotice = (msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => setExportNotice(null), 2600);
  };

  const exportBlockers = fabricationExportBlockers(assembly, report);

  const handleExport = (format: ExportFormat) => {
    if (FABRICATION_FORMATS.includes(format) && exportBlockers.length > 0) {
      flashNotice(`Fabrication export blocked: ${exportBlockers[0]}`);
      return;
    }
    try {
    if (format === 'csv') {
      exportBOMCsv(assembly);
      flashNotice('Exported BOM CSV cut list');
    } else if (format === 'xlsx') {
      exportXLSX(assembly, report);
      flashNotice('Exported multi-sheet Excel workbook');
    } else if (format === 'dxf') {
      exportDXF(assembly);
      flashNotice('Exported DXF 3D wireframe (bounding boxes, mm)');
    } else if (format === 'stl') {
      exportSTL(viewportRef.current?.getAssemblyGroup() ?? null, assembly);
      flashNotice('Exported binary STL solid mesh (mm)');
    } else if (format === 'step') {
      exportSTEP(assembly);
      flashNotice('Exported STEP block assembly (rectangular blocks)');
    } else if (format === 'pdf') {
      const snap = viewportRef.current?.captureSnapshot() ?? null;
      exportPDF(assembly, report, snap);
      flashNotice('Exported PDF engineering report (preliminary)');
    }
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleCameraPreset = (preset: CameraPreset) => {
    viewportRef.current?.setCameraPreset(preset);
  };

  const isStudio = lightingMode === 'studio';

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[#e9eef3]">
      {/* Minimal 3-Zone Top Navigation Bar */}
      <header className="h-13 px-3 sm:px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 sm:gap-8 shrink-0 z-30">
        {/* Zone 1: Single-line Brand Wordmark */}
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          StruFrame
        </span>

        {/* Zone 2: Clean View Navigation Tabs */}
        <nav className="flex items-center gap-3 sm:gap-6 min-w-0 overflow-x-auto">
          {[
            { id: 'viewport' as ActiveTab, label: '3D Assembly' },
            { id: 'engineering' as ActiveTab, label: 'Engineering' },
            { id: 'bom' as ActiveTab, label: 'BOM & Exports' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#0f4c81] text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <button
          onClick={() => setExportModalOpen(true)}
          className="px-2.5 sm:px-4 py-1.5 text-xs font-medium text-white bg-[#0f4c81] hover:bg-[#0c3d68] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Export Package
        </button>
      </header>

      {/* Main Workspace Container */}
      <main className="relative flex-1 min-h-0 w-full overflow-hidden">
        {/* Persistent 3D Viewport (kept mounted so STL/PDF snapshot always works cleanly) */}
        <div className={activeTab === 'viewport' ? 'w-full h-full relative' : 'hidden'}>
          <Viewport3D
            ref={viewportRef}
            assembly={assembly}
            explodeFactor={explodeFactor}
            showDimensions={showDimensions}
            colorByUtilization={colorByUtilization}
            lightingMode={lightingMode}
            selectedComponentId={selectedComponentId}
            onSelectComponent={setSelectedComponentId}
            onUpdateDimension={(key, value) => updateConfig({ [key]: value })}
          />

          {/* Unobtrusive Top-Left Spec Readout (no pills, no dots) */}
          <div
            className={`pointer-events-none absolute top-4 left-4 z-10 select-none ${
              isStudio ? 'text-slate-200' : 'text-slate-800'
            }`}
          >
            <div className="font-mono tabular-nums text-xs font-semibold">
              {config.lengthMm} × {config.widthMm} × {config.heightMm} mm
            </div>
            <div
              className={`text-[11px] tabular-nums mt-0.5 ${
                isStudio ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              {assembly.summary.columnCount} columns · {assembly.summary.boltCount} bolts ·{' '}
              {assembly.summary.totalWeightKg.toFixed(0)} kg · {config.steelGrade} ·{' '}
              {report.overallStatus} ({(report.maxUtilization * 100).toFixed(0)}%) · preliminary
            </div>
          </div>

          {exportBlockers.length > 0 && (
            <div className="absolute top-16 left-4 z-10 max-w-sm px-3 py-2 bg-red-50 border border-red-300 text-red-800 text-[11px] rounded-md shadow-sm">
              Fabrication export blocked: {exportBlockers.join('; ')}
            </div>
          )}

          {/* Left Collapsible Drawers (Parameters OR Assembly Hierarchy) */}
          {leftDrawer === 'params' && (
            <ParametersDrawer
              config={config}
              onChange={updateConfig}
              onSwitchSystem={handleSwitchSystem}
              onReset={() => setConfig(DEFAULT_PLATFORM_CONFIG)}
              onClose={() => setLeftDrawer('none')}
              onSavePreset={handleSavePreset}
              presets={presets}
              onLoadPreset={(cfg) => setConfig(cfg)}
            />
          )}

          {leftDrawer === 'hierarchy' && (
            <HierarchyDrawer
              root={assembly.hierarchy}
              selectedComponentId={selectedComponentId}
              onSelectComponent={(id) => setSelectedComponentId(id)}
              onClose={() => setLeftDrawer('none')}
            />
          )}

          {/* Right Component Inspector Card (only when a member/plate is selected) */}
          {selectedComponent && (
            <InspectorCard
              component={selectedComponent}
              onClose={() => setSelectedComponentId(null)}
              onSelectConnected={(id) => setSelectedComponentId(id)}
            />
          )}

          {/* Unified Collapsible Bottom Control Dock */}
          <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[96vw]">
            <button
              onClick={() => setDockCollapsed((c) => !c)}
              className="pointer-events-auto mb-1 px-3 py-0.5 text-[11px] font-medium bg-white/95 border border-slate-300/90 text-slate-600 hover:text-slate-900 rounded-t-md shadow-sm flex items-center gap-1 cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3 h-3" />
                  Show Controls
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" />
                  Hide Controls
                </>
              )}
            </button>

            <div
              className={`pointer-events-auto transition-all duration-200 origin-bottom ${
                dockCollapsed
                  ? 'opacity-0 translate-y-6 pointer-events-none h-0 overflow-hidden'
                  : 'opacity-100 translate-y-0'
              }`}
            >
              <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 bg-white/95 border border-slate-300/90 rounded-lg shadow-lg max-h-[42vh] overflow-y-auto">
                {/* Drawer Toggles */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setLeftDrawer((d) => (d === 'params' ? 'none' : 'params'))}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      leftDrawer === 'params'
                        ? 'bg-[#0f4c81] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Parameters
                  </button>
                  <button
                    onClick={() => setLeftDrawer((d) => (d === 'hierarchy' ? 'none' : 'hierarchy'))}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      leftDrawer === 'hierarchy'
                        ? 'bg-[#0f4c81] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Hierarchy
                  </button>
                </div>

                <div className="h-5 w-px bg-slate-200 hidden sm:block" />

                {/* Quick Chassis System Switcher (Box Tubes <-> I/H-Beams w/ Stand <-> Hybrid) */}
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md" title="Chassis System">
                  {(
                    [
                      { id: 'box', label: 'Box' },
                      { id: 'beam', label: 'H-Beam' },
                      { id: 'hybrid', label: 'Hybrid' },
                    ] as Array<{ id: StructuralSystem; label: string }>
                  ).map((sys) => (
                    <button
                      key={sys.id}
                      onClick={() => handleSwitchSystem(sys.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        config.structuralSystem === sys.id
                          ? 'bg-white text-[#0f4c81] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {sys.label}
                    </button>
                  ))}
                </div>

                <div className="h-5 w-px bg-slate-200 hidden sm:block" />

                {/* Exploded View Slider */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                    Explode
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={explodeFactor}
                    onChange={(e) => setExplodeFactor(Number(e.target.value))}
                    className="cad-slider w-24"
                    aria-label="Exploded view amount"
                  />
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 w-8">
                    {Math.round(explodeFactor * 100)}%
                  </span>
                </div>

                <div className="h-5 w-px bg-slate-200 hidden sm:block" />

                {/* Dimension & Stress Map Toggles */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setShowDimensions((v) => !v)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showDimensions
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Dims
                  </button>
                  <button
                    onClick={() => setColorByUtilization((v) => !v)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      colorByUtilization
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Stress
                  </button>
                </div>

                <div className="h-5 w-px bg-slate-200 hidden md:block" />

                {/* Finish Swatches */}
                <div className="flex items-center gap-1.5" title="Steel Finish">
                  {FINISH_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      onClick={() => updateConfig({ finish: sw.id })}
                      title={sw.label}
                      aria-label={sw.label}
                      className={`w-4.5 h-4.5 rounded-full border-2 transition-transform cursor-pointer ${
                        config.finish === sw.id
                          ? 'border-[#0f4c81] scale-115'
                          : 'border-white shadow-sm hover:scale-110'
                      }`}
                      style={{ backgroundColor: sw.color }}
                    />
                  ))}
                </div>

                <div className="h-5 w-px bg-slate-200 hidden md:block" />

                {/* Camera Preset Views */}
                <div className="flex items-center gap-0.5">
                  {(
                    [
                      { id: 'iso', label: 'Iso' },
                      { id: 'front', label: 'Front' },
                      { id: 'side', label: 'Side' },
                      { id: 'top', label: 'Top' },
                      { id: 'detail', label: 'Joint' },
                    ] as Array<{ id: CameraPreset; label: string }>
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      onClick={() => handleCameraPreset(cam.id)}
                      className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>

                {/* Lighting Mode Toggle */}
                <button
                  onClick={() => setLightingMode((m) => (m === 'drafting' ? 'studio' : 'drafting'))}
                  title={lightingMode === 'drafting' ? 'Switch to Studio Dark' : 'Switch to Drafting Light'}
                  aria-label="Toggle viewport lighting"
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                >
                  {lightingMode === 'drafting' ? (
                    <Moon className="w-3.5 h-3.5" />
                  ) : (
                    <Sun className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Engineering Calculations View */}
        {activeTab === 'engineering' && (
          <EngineeringView
            assembly={assembly}
            report={report}
            onChangeCode={(designCode: EngineeringCode) => updateConfig({ designCode })}
            onExportPDF={() => handleExport('pdf')}
          />
        )}

        {/* BOM & Exports View */}
        {activeTab === 'bom' && (
          <BomExportView assembly={assembly} onExport={handleExport} exportBlockers={exportBlockers} />
        )}
      </main>

      {/* Export Modal */}
      {exportModalOpen && (
        <ExportModal
          exportBlockers={exportBlockers}
          projectTitle={config.projectTitle}
          onClose={() => setExportModalOpen(false)}
          onExport={handleExport}
        />
      )}

      {/* Subtle Transient Export Confirmation Toast */}
      {exportNotice && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-md shadow-lg">
          {exportNotice}
        </div>
      )}
    </div>
  );
}
