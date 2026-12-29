import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { AssemblyNode } from '../core/types';

interface HierarchyDrawerProps {
  root: AssemblyNode;
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
  onClose: () => void;
}

export function HierarchyDrawer({
  root,
  selectedComponentId,
  onSelectComponent,
  onClose,
}: HierarchyDrawerProps) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(['ROOT', 'GRP-columns', 'GRP-longBeams', 'GRP-bracing'])
  );

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="absolute top-16 left-4 bottom-24 w-[288px] bg-white/95 border border-slate-300/90 rounded-lg shadow-lg z-20 flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Assembly Hierarchy</h2>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {root.count} parts · {root.totalWeightKg.toFixed(1)} kg
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close hierarchy"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto cad-scroll py-2 px-2">
        <div className="text-xs font-semibold text-slate-900 px-2 py-1.5 truncate">
          {root.label}
        </div>
        <div className="space-y-0.5 pl-1">
          {root.children?.map((grp) => {
            const isOpen = expanded.has(grp.id);
            const hasChildren = (grp.children?.length ?? 0) > 0;
            return (
              <div key={grp.id}>
                <button
                  onClick={() => (hasChildren ? toggle(grp.id) : undefined)}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-slate-100 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {hasChildren ? (
                      isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )
                    ) : (
                      <span className="w-3.5 shrink-0" />
                    )}
                    <span className="text-xs font-medium text-slate-800 truncate">{grp.label}</span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0 ml-2">
                    {grp.count} · {grp.totalWeightKg.toFixed(0)} kg
                  </span>
                </button>

                {hasChildren && isOpen && (
                  <div className="pl-5 pr-1 py-0.5 space-y-0.5">
                    {grp.children?.map((item) => {
                      const isSel = item.componentId === selectedComponentId;
                      return (
                        <button
                          key={item.id}
                          onClick={() => onSelectComponent(item.componentId ?? null)}
                          className={`w-full flex items-center justify-between px-2 py-1 rounded text-left text-[11px] transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-[#0f4c81] text-white font-medium'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span
                            className={`font-mono tabular-nums shrink-0 ml-2 ${
                              isSel ? 'text-blue-100' : 'text-slate-400'
                            }`}
                          >
                            {item.totalWeightKg.toFixed(1)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
