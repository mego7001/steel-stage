import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DimensionCallout, PlatformAssembly } from '../core/types';
import { createContactShadowTexture } from '../scene/profileGeometries';
import { buildSteelPlatformScene, BuiltPlatformScene } from '../scene/steelPlatformBuilder';
import { NumericInput } from './NumericInput';

export type CameraPreset = 'iso' | 'front' | 'side' | 'top' | 'detail';
export type ViewportLighting = 'drafting' | 'studio';

export interface Viewport3DHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  captureSnapshot: () => string | null;
  getAssemblyGroup: () => THREE.Object3D | null;
}

interface Viewport3DProps {
  assembly: PlatformAssembly;
  explodeFactor: number; // 0..1
  showDimensions: boolean;
  colorByUtilization: boolean;
  lightingMode: ViewportLighting;
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
  onUpdateDimension?: (key: 'lengthMm' | 'widthMm' | 'heightMm', value: number) => void;
}

// Reusable scratch vectors (zero GC in animation/render loop)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    assembly,
    explodeFactor,
    showDimensions,
    colorByUtilization,
    lightingMode,
    selectedComponentId,
    onSelectComponent,
    onUpdateDimension,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const dimOverlayRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [contextLost, setContextLost] = useState(false);
  const [editingDim, setEditingDim] = useState<{ dim: DimensionCallout; x: number; y: number } | null>(null);

  // Refs holding mutable Three.js state so React re-renders never recreate the WebGL context
  const onSelectRef = useRef(onSelectComponent);
  onSelectRef.current = onSelectComponent;
  const showDimsRef = useRef(showDimensions);
  showDimsRef.current = showDimensions;

  const explodeTargetRef = useRef(explodeFactor);
  explodeTargetRef.current = explodeFactor;

  const explodeCurrentRef = useRef(explodeFactor);
  const selectedIdRef = useRef(selectedComponentId);
  selectedIdRef.current = selectedComponentId;

  const hoveredIdRef = useRef<string | null>(null);
  const builtRef = useRef<BuiltPlatformScene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const floorRef = useRef<THREE.Mesh | null>(null);
  const shadowPlaneRef = useRef<THREE.Mesh | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const isSoftwareRef = useRef(false);
  const camTransitionActiveRef = useRef(false);
  const assemblyRef = useRef(assembly);
  assemblyRef.current = assembly;

  const applyCameraPresetInternal = (preset: CameraPreset, instant = false) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const { lengthMm, widthMm, heightMm, includeCylinders, cylinderDiameterMm, cylinderStandHeightMm } =
      assemblyRef.current.config;
    const topExtra = includeCylinders ? cylinderStandHeightMm + cylinderDiameterMm + 750 : 650;
    const span = Math.max(lengthMm, widthMm * 1.45, heightMm + topExtra * 0.55);
    const midY = heightMm * 0.48;

    _camGoalTarget.set(0, midY, 0);
    if (preset === 'iso') {
      _camGoalTarget.set(-220, heightMm * 0.55 + (includeCylinders ? 220 : 0), 0);
      _camGoalPos.set(
        lengthMm * 0.95 + span * 0.55,
        heightMm * 0.95 + (includeCylinders ? 900 : 400),
        widthMm * 2.15 + span * 0.85
      );
    } else if (preset === 'front') {
      _camGoalPos.set(0, midY, span * 2.15);
    } else if (preset === 'side') {
      _camGoalPos.set(span * 2.05, midY, 0);
    } else if (preset === 'top') {
      _camGoalTarget.set(0, heightMm * 0.85, 0);
      _camGoalPos.set(0, heightMm + span * 1.75, 220);
    } else if (preset === 'detail') {
      _camGoalTarget.set(lengthMm * 0.39, heightMm - 180, widthMm * 0.34);
      _camGoalPos.set(lengthMm * 0.92, heightMm + 560, widthMm * 1.48);
    }

    // Portrait/narrow viewports need a farther camera or the model crops out.
    const aspect = camera.aspect || 1;
    if (aspect < 1) {
      const scale = Math.min(2.4, Math.pow(1 / aspect, 0.75));
      _camGoalPos.sub(_camGoalTarget).multiplyScalar(scale).add(_camGoalTarget);
    }

    if (instant) {
      camera.position.copy(_camGoalPos);
      controls.target.copy(_camGoalTarget);
      controls.update();
      camTransitionActiveRef.current = false;
    } else {
      camTransitionActiveRef.current = true;
    }
    requestRenderRef.current();
  };

  useImperativeHandle(ref, () => ({
    setCameraPreset: (preset: CameraPreset) => applyCameraPresetInternal(preset, false),
    captureSnapshot: () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const built = builtRef.current;
      if (!renderer || !scene || !camera) return null;
      const prevSpritesVis = built?.dimensionSpritesGroup.visible ?? false;
      try {
        // Temporarily show WebGL dimension sprites so exported PDF captures all mm labels
        if (built && showDimsRef.current) {
          built.dimensionSpritesGroup.visible = true;
        }
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      } catch {
        return null;
      } finally {
        if (built) {
          built.dimensionSpritesGroup.visible = prevSpritesVis;
          renderer.render(scene, camera);
        }
      }
    },
    getAssemblyGroup: () => builtRef.current?.assemblyGroup ?? null,
  }));

  // 1. One-time WebGL setup
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    isSoftwareRef.current = isSoftwareGl;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRenderRef.current();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe9eef3);
    scene.fog = new THREE.Fog(0xe9eef3, 22000, 62000);
    sceneRef.current = scene;

    // Mandatory Studio Environment Reflection (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    const camera = new THREE.PerspectiveCamera(36, width / height, 80, 120000);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 + 0.04;
    controls.minDistance = 800;
    controls.maxDistance = 36000;
    controls.screenSpacePanning = true;
    controlsRef.current = controls;

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0xf1f6fb, 0x9aa5b1, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(9500, 14000, 11000);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2000;
    keyLight.shadow.camera.far = 42000;
    const sd = 8500;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcbe1ff, 0.75);
    fillLight.position.set(-10000, 7000, -7000);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.55);
    rimLight.position.set(0, 8000, -14000);
    scene.add(rimLight);

    // Drafting ground plane & subtle mm grid
    const floorGeo = new THREE.PlaneGeometry(80000, 80000);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe3e9ef,
      roughness: 0.94,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4;
    floor.receiveShadow = !isSoftwareGl;
    floor.userData.isHelper = true;
    scene.add(floor);
    floorRef.current = floor;

    const grid = new THREE.GridHelper(28000, 28, 0xb6c2cf, 0xcfd9e3);
    grid.position.y = -1;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.55;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -1;
    });
    scene.add(grid);
    gridRef.current = grid;

    // Soft radial contact shadow directly beneath platform footprint
    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(10000, 6200);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.5;
    shadowPlane.userData.isHelper = true;
    scene.add(shadowPlane);
    shadowPlaneRef.current = shadowPlane;

    // Shared highlight materials for selection & hover
    const selectedMat = new THREE.MeshStandardMaterial({
      color: 0x0f62fe,
      emissive: 0x072d78,
      emissiveIntensity: 0.35,
      metalness: 0.45,
      roughness: 0.32,
    });
    const hoveredMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x0f2e66,
      emissiveIntensity: 0.18,
      metalness: 0.5,
      roughness: 0.36,
    });

    // Apply initial isometric framing matched to reference image angle
    applyCameraPresetInternal('iso', true);

    // On-demand coalesced render loop with software-WebGL fence pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function updateAnimatedState(deltaSec: number): boolean {
      let needsMore = false;

      // Exploded view exponential damping
      const curExp = explodeCurrentRef.current;
      const tgtExp = explodeTargetRef.current;
      const nextExp = isSoftwareGl
        ? tgtExp
        : THREE.MathUtils.damp(curExp, tgtExp, 7.5, Math.min(0.05, deltaSec));
      if (Math.abs(nextExp - tgtExp) > 0.002) {
        explodeCurrentRef.current = nextExp;
        needsMore = true;
      } else {
        explodeCurrentRef.current = tgtExp;
      }

      const built = builtRef.current;
      if (built) {
        built.updateExplode(explodeCurrentRef.current);
        // Highlight selected / hovered meshes without allocating
        const selId = selectedIdRef.current;
        const hovId = hoveredIdRef.current;
        for (const mesh of built.pickables) {
          const id = mesh.userData.componentId as string;
          const desired =
            id === selId
              ? selectedMat
              : id === hovId
                ? hoveredMat
                : (mesh.userData.baseMaterial as THREE.Material);
          if (mesh.material !== desired) mesh.material = desired;
        }
      }

      // Smooth camera preset transition
      if (camTransitionActiveRef.current) {
        if (isSoftwareGl) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          camTransitionActiveRef.current = false;
        } else {
          const dt = Math.min(0.05, deltaSec);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 6.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 6.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 6.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 6.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 6.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 6.5, dt);

          const dist =
            camera.position.distanceTo(_camGoalPos) + controls.target.distanceTo(_camGoalTarget);
          if (dist < 18) {
            camTransitionActiveRef.current = false;
          } else {
            needsMore = true;
          }
        }
      }

      return needsMore;
    }

    function syncDimensionOverlays() {
      const built = builtRef.current;
      if (!built || !container) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const visible = showDimsRef.current;

      for (const anchor of built.dimensionAnchors) {
        const el = dimOverlayRefs.current[anchor.dim.id];
        if (!el) continue;
        if (!visible) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        _projVec.copy(anchor.worldPos).project(camera);
        if (_projVec.z < -1 || _projVec.z > 1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        const deltaSec = Math.max(0.001, (now - lastTime) / 1000);
        lastTime = now;
        renderDirty = false;

        const keepGoing = updateAnimatedState(deltaSec);
        controls.update();
        camera.updateMatrixWorld();
        renderer.render(scene, camera);
        syncDimensionOverlays();

        const done = () => {
          renderBusy = false;
          if (renderDirty || keepGoing) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }
    requestRenderRef.current = requestRender;

    controls.addEventListener('start', () => {
      camTransitionActiveRef.current = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Raycasting for hover & click-to-inspect
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHoverTs = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 5) return;
      const built = builtRef.current;
      if (!built) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.pickables, false);
      if (hits.length > 0) {
        const compId = hits[0].object.userData.componentId as string;
        onSelectRef.current(compId);
      } else {
        onSelectRef.current(null);
      }
      requestRender();
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTs < 60) return;
      lastHoverTs = now;
      const built = builtRef.current;
      if (!built) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.pickables, false);
      const newHover = hits.length > 0 ? (hits[0].object.userData.componentId as string) : null;
      if (newHover !== hoveredIdRef.current) {
        hoveredIdRef.current = newHover;
        renderer.domElement.style.cursor = newHover ? 'pointer' : 'grab';
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Build initial steel assembly immediately
    const initialBuilt = buildSteelPlatformScene(assemblyRef.current, {
      showDimensions,
      colorByUtilization,
      isDarkTheme: lightingMode === 'studio',
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
      castShadows: !isSoftwareGl,
    });
    scene.add(initialBuilt.root);
    builtRef.current = initialBuilt;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      builtRef.current?.dispose();
      envTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      shadowTex.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      selectedMat.dispose();
      hoveredMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Rebuild 3D steel assembly when geometry/finish/utilization mode/theme changes
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;

    const isDark = lightingMode === 'studio';
    const bgHex = isDark ? 0x111824 : 0xe9eef3;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 22000, 62000);

    if (floorRef.current) {
      const mat = floorRef.current.material as THREE.MeshStandardMaterial;
      mat.color.setHex(isDark ? 0x17202e : 0xe3e9ef);
    }
    if (gridRef.current) {
      const old = gridRef.current;
      scene.remove(old);
      old.geometry.dispose();
      const mats = Array.isArray(old.material) ? old.material : [old.material];
      mats.forEach((m) => m.dispose());
      const newGrid = new THREE.GridHelper(
        28000,
        28,
        isDark ? 0x334155 : 0xb6c2cf,
        isDark ? 0x1f2937 : 0xcfd9e3
      );
      newGrid.position.y = -1;
      const gMats = Array.isArray(newGrid.material) ? newGrid.material : [newGrid.material];
      gMats.forEach((m) => {
        m.transparent = true;
        m.opacity = isDark ? 0.55 : 0.55;
        m.polygonOffset = true;
        m.polygonOffsetFactor = -1;
        m.polygonOffsetUnits = -1;
      });
      scene.add(newGrid);
      gridRef.current = newGrid;
    }

    if (shadowPlaneRef.current) {
      shadowPlaneRef.current.scale.set(
        Math.max(0.6, assembly.config.lengthMm / 5300),
        Math.max(0.6, assembly.config.widthMm / 2250),
        1
      );
      const sm = shadowPlaneRef.current.material as THREE.MeshBasicMaterial;
      sm.opacity = isDark ? 0.45 : 0.6;
    }

    if (builtRef.current) {
      scene.remove(builtRef.current.root);
      builtRef.current.dispose();
    }

    const built = buildSteelPlatformScene(assembly, {
      showDimensions,
      colorByUtilization,
      isDarkTheme: isDark,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
      castShadows: !isSoftwareRef.current,
    });
    scene.add(built.root);
    builtRef.current = built;
    requestRenderRef.current();
  }, [assembly, showDimensions, colorByUtilization, lightingMode]);

  // 3. Trigger smooth exploded view or selection highlight update
  useEffect(() => {
    requestRenderRef.current();
  }, [explodeFactor, selectedComponentId]);

  const handleOpenDimensionEditor = (dim: DimensionCallout, ev: React.MouseEvent<HTMLButtonElement>) => {
    ev.stopPropagation();
    const containerRect = mountRef.current?.getBoundingClientRect();
    const btnRect = ev.currentTarget.getBoundingClientRect();
    if (!containerRect) return;
    const rawX = btnRect.left + btnRect.width * 0.5 - containerRect.left;
    const rawY = btnRect.top + btnRect.height * 0.5 - containerRect.top;
    // Clamp editor comfortably inside viewport bounds
    const x = Math.max(125, Math.min(containerRect.width - 125, rawX));
    const y = Math.max(68, Math.min(containerRect.height - 130, rawY));
    setEditingDim({ dim, x, y });
  };

  const isDark = lightingMode === 'studio';

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      onPointerDown={() => {
        if (editingDim) setEditingDim(null);
      }}
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Interactive Projected 3D CAD Dimension Labels (click to edit directly!) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {assembly.dimensions.map((dim) => {
          const isEditable = Boolean(dim.editable && dim.configKey && onUpdateDimension);
          return (
            <button
              key={dim.id}
              ref={(el) => {
                dimOverlayRefs.current[dim.id] = el;
              }}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => handleOpenDimensionEditor(dim, e)}
              aria-label={
                isEditable
                  ? `Edit ${dim.title ?? dim.id}: ${dim.label}`
                  : `${dim.title ?? dim.id}: ${dim.label} (auto-calculated)`
              }
              title={
                isEditable
                  ? `Click to edit ${dim.title ?? dim.id}`
                  : 'Derived diagonal cut length (driven by envelope & bays)'
              }
              style={{ opacity: 0, pointerEvents: 'none', top: 0, left: 0 }}
              className={`absolute px-2 py-0.5 rounded font-mono tabular-nums text-[11px] font-semibold shadow-sm border transition-colors whitespace-nowrap cursor-pointer ${
                isDark
                  ? isEditable
                    ? 'bg-slate-900/95 text-slate-100 border-sky-400/70 hover:border-sky-300 hover:bg-slate-800'
                    : 'bg-slate-900/90 text-slate-300 border-slate-600/80 hover:border-slate-400'
                  : isEditable
                    ? 'bg-white/95 text-slate-900 border-[#0f4c81]/50 hover:border-[#0f4c81] hover:bg-blue-50'
                    : 'bg-slate-50/95 text-slate-700 border-slate-300 hover:border-slate-500'
              }`}
            >
              {dim.label}
            </button>
          );
        })}

        {/* Inline Floating Dimension Editor Popover */}
        {editingDim && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              left: `${editingDim.x}px`,
              top: `${editingDim.y}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="pointer-events-auto absolute z-30 w-60 bg-white border border-[#0f4c81] rounded-lg shadow-xl p-2.5 text-slate-900"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-slate-800">
                {editingDim.dim.title ?? editingDim.dim.id}
              </span>
              <span className="font-mono text-[10px] text-slate-400">mm</span>
            </div>

            {editingDim.dim.editable && editingDim.dim.configKey && onUpdateDimension ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    value={editingDim.dim.valueMm}
                    min={editingDim.dim.minMm ?? 100}
                    max={editingDim.dim.maxMm ?? 20000}
                    step={editingDim.dim.stepMm ?? 50}
                    autoFocus
                    selectOnFocus
                    ariaLabel={`New value for ${editingDim.dim.title ?? editingDim.dim.id} in mm`}
                    onChange={() => {
                      // Commit on Enter or Apply so the 3D label doesn't jump away while typing
                    }}
                    onCommit={(val) => {
                      if (editingDim.dim.configKey) {
                        onUpdateDimension(editingDim.dim.configKey, val);
                      }
                      setEditingDim(null);
                    }}
                    onCancel={() => setEditingDim(null)}
                    className="flex-1 min-w-0 h-8 px-2 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0f4c81] focus:ring-1 focus:ring-[#0f4c81]/30"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      const inp = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      inp?.dispatchEvent(
                        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
                      );
                    }}
                    className="h-8 px-2.5 text-[11px] font-medium bg-[#0f4c81] hover:bg-[#0c3d68] text-white rounded-md cursor-pointer shrink-0"
                  >
                    Set
                  </button>
                </div>
                <p className="text-[10px] text-slate-500">
                  Range {editingDim.dim.minMm}–{editingDim.dim.maxMm} mm · Enter to apply
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                  {editingDim.dim.label}
                </p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Auto-calculated brace cut length driven by Length, Height, and Bay count.
                </p>
                <button
                  type="button"
                  onClick={() => setEditingDim(null)}
                  className="text-[11px] font-medium text-[#0f4c81] hover:underline cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100/95 text-slate-800 z-20">
          <div className="text-center p-6">
            <p className="text-base font-semibold">WebGL Context Interrupted</p>
            <p className="text-sm text-slate-600 mt-1">
              Graphics context paused. Reload the viewport to resume 3D rendering.
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
