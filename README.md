# Steel Stage / StruFrame

Parametric 3D steel platform/stand designer (React + TypeScript + Vite + Three.js).

Enter envelope dimensions, bays, structural system (box tubes / I-H beams / hybrid),
profiles, bracing, custom cylinders, plates, bolts, loads and design code
(EC3 / AISC 360 / BS 5950). The app generates the full assembly, preliminary
structural checks, a fabrication BOM/cut list, and exports.

## Safety status — read before fabricating

- Structural checks are **preliminary sizing only** (simplified tributary loads,
  assumed C30/37 concrete, no LTB/seismic/weld/anchor verification). A licensed
  structural engineer must verify the final design before fabrication.
- Fabrication exports (DXF/STL/STEP/CSV) are **blocked** when verification FAILs,
  clashes are detected, or input data is invalid. PDF/XLSX reports remain
  available and are labelled preliminary.
- DXF is a bounding-box 3D wireframe in millimetres, not a fabrication drawing.
  STEP contains one rectangular block per part (profiles, cylinders and holes
  are not modelled) and is for reference only.
- Cylinder operating load is excluded from fabrication BOM and total steel weight.

## Develop

```bash
bun install
bun run dev     # local dev server
bun run test    # node:test suites in src/core
bun run lint    # tsc --noEmit
bun run build   # production build
```

Version 0.1.0-beta.1. Licence/ownership: not yet settled by the owner.
