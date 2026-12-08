import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

type CameraPresetId = 'overview' | 'booking' | 'triage' | 'clinical' | 'pharmacy';

interface CareStagePreset {
  id: CameraPresetId;
  shortLabel: string;
  title: string;
  caption: string;
  cameraPos: [number, number, number];
  target: [number, number, number];
}

const CARE_PRESETS: CareStagePreset[] = [
  {
    id: 'overview',
    shortLabel: 'Overview',
    title: 'Connected USTED Campus Care Network',
    caption:
      'Every visit flows continuously through one unified clinical backbone linking students, reception, clinicians, and pharmacy.',
    cameraPos: [0, 1.35, 7.6],
    target: [0, 0, 0],
  },
  {
    id: 'booking',
    shortLabel: '01 Booking',
    title: 'Student Self-Service & Slot Scheduling',
    caption:
      'Students reserve 30-minute consultation windows online with instant Ghanaian SMS confirmation and real-time queue tracking.',
    cameraPos: [3.8, 2.3, 4.4],
    target: [1.55, 1.1, 0.2],
  },
  {
    id: 'triage',
    shortLabel: '02 Triage',
    title: 'Reception Check-In & Live Queueing',
    caption:
      'Front desk officers verify Campus IDs, assign live queue numbers, and sync checked-in patients straight to clinicians.',
    cameraPos: [-3.9, 1.9, 4.6],
    target: [-1.55, 0.5, 0.45],
  },
  {
    id: 'clinical',
    shortLabel: '03 Clinical',
    title: 'Vitals, SOAP Notes & ICD-10 Coding',
    caption:
      'Doctors record live clinical vitals, document structured SOAP assessments, and issue electronic prescriptions securely.',
    cameraPos: [3.6, -1.0, 4.7],
    target: [1.4, -0.85, 0.25],
  },
  {
    id: 'pharmacy',
    shortLabel: '04 Pharmacy',
    title: 'Campus Dispensary & Stock Verification',
    caption:
      'Pharmacists receive e-prescriptions instantaneously, verify stock levels atomically, and trigger pickup SMS alerts.',
    cameraPos: [-3.6, -1.1, 4.7],
    target: [-1.4, -0.9, -0.25],
  },
];

// Reusable module-scope math objects (zero GC inside animation loop)
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _pulsePos = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _upVec = new THREE.Vector3(0, 1, 0);
const _dirVec = new THREE.Vector3();
const _midVec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _tempColor = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.04,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(35, 8, 20, 0.44)');
    grad.addColorStop(0.55, 'rgba(35, 8, 20, 0.16)');
    grad.addColorStop(1, 'rgba(35, 8, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBeveledCrossGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const arm = 0.22;
  const len = 0.62;
  shape.moveTo(-arm, len);
  shape.lineTo(arm, len);
  shape.lineTo(arm, arm);
  shape.lineTo(len, arm);
  shape.lineTo(len, -arm);
  shape.lineTo(arm, -arm);
  shape.lineTo(arm, -len);
  shape.lineTo(-arm, -len);
  shape.lineTo(-arm, -arm);
  shape.lineTo(-len, -arm);
  shape.lineTo(-len, arm);
  shape.lineTo(-arm, arm);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.055,
    bevelThickness: 0.055,
  });
  geom.center();
  return geom;
}

function buildCompositeCareNode(
  accentMat: THREE.Material,
  metalMat: THREE.Material,
  ceramicMat: THREE.Material,
  coreMat: THREE.Material
): THREE.Group {
  const node = new THREE.Group();

  // Outer precision bezel collar
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.042, 16, 40), metalMat);
  node.add(outerRing);

  // Secondary tilted shield band
  const crossRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.022, 12, 32), accentMat);
  crossRing.rotation.x = Math.PI / 2;
  node.add(crossRing);

  // Ceramic inner housing
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 24), ceramicMat);
  housing.rotation.x = Math.PI / 2;
  node.add(housing);

  // Glowing core jewel
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 1), coreMat);
  node.add(core);

  return node;
}

export function ClinicCare3DScene() {
  const { theme } = useTheme();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [activePreset, setActivePreset] = useState<CameraPresetId>('overview');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isExploded, setIsExploded] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Mutable refs so React UI updates never re-initialize the WebGLRenderer
  const stateRef = useRef({
    preset: 'overview' as CameraPresetId,
    playing: true,
    exploded: false,
    theme,
    transitionActive: false,
  });

  useEffect(() => {
    stateRef.current.playing = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    stateRef.current.exploded = isExploded;
  }, [isExploded]);

  useEffect(() => {
    stateRef.current.theme = theme;
  }, [theme]);

  const selectPreset = (presetId: CameraPresetId) => {
    setActivePreset(presetId);
    stateRef.current.preset = presetId;
    stateRef.current.transitionActive = true;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setIsPlaying(false);
      stateRef.current.playing = false;
    }

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialBgHex = stateRef.current.theme === 'dark' ? 0x161213 : 0xf4f1ee;
    const bgColor = new THREE.Color(initialBgHex);
    scene.background = bgColor;
    const fog = new THREE.FogExp2(initialBgHex, 0.042);
    scene.fog = fog;

    // Procedural Studio Environment Map (RoomEnvironment + PMREMGenerator)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(0, 1.35, 7.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 11.5;
    controls.maxPolarAngle = Math.PI * 0.72;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0, 0);

    const onControlsStart = () => {
      stateRef.current.transitionActive = false;
    };
    controls.addEventListener('start', onControlsStart);

    // Balanced 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b1a24, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(5.5, 7.5, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      const d = 4.8;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffd27d, 1.05);
    rimLight.position.set(-6.0, 3.2, -5.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xf3d1dc, 0.55);
    fillLight.position.set(-4.5, -2.5, 4.0);
    scene.add(fillLight);

    // PBR Materials with Clear Roughness & Metalness Separation
    const maroonLacquerMat = new THREE.MeshPhysicalMaterial({
      color: 0x8c003b,
      roughness: 0.18,
      metalness: 0.14,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
    });

    const brushedGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xdd9933,
      roughness: 0.24,
      metalness: 0.92,
      anisotropy: 0.75,
      clearcoat: 0.35,
    });

    const satinTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3d1,
      roughness: 0.42,
      metalness: 0.78,
    });

    const matteCeramicMat = new THREE.MeshStandardMaterial({
      color: 0xf7f5f2,
      roughness: 0.72,
      metalness: 0.05,
    });

    const opticalCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff8eb,
      roughness: 0.08,
      metalness: 0.04,
      transmission: isSoftwareGl ? 0 : 0.78,
      transparent: true,
      opacity: isSoftwareGl ? 0.58 : 1.0,
      ior: 1.56,
      thickness: 0.9,
      attenuationColor: new THREE.Color(0x8c003b),
      attenuationDistance: 2.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      depthWrite: !isSoftwareGl,
    });

    const pulseGoldMat = new THREE.MeshStandardMaterial({
      color: 0xffc712,
      emissive: 0xdd9933,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.7,
    });

    // Root Assembly Group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Primary Silhouette: Procedural 3D Clinical Double-Helix
    const helixGroup = new THREE.Group();
    rootGroup.add(helixGroup);

    const strandPointsA: THREE.Vector3[] = [];
    const strandPointsB: THREE.Vector3[] = [];
    const turns = 1.65;
    const helixHeight = 3.9;
    const helixRadius = 0.88;
    const samples = 56;

    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const angle = t * Math.PI * 2 * turns;
      const y = (t - 0.5) * helixHeight;
      strandPointsA.push(
        new THREE.Vector3(Math.cos(angle) * helixRadius, y, Math.sin(angle) * helixRadius)
      );
      strandPointsB.push(
        new THREE.Vector3(
          Math.cos(angle + Math.PI) * helixRadius,
          y,
          Math.sin(angle + Math.PI) * helixRadius
        )
      );
    }

    const curveA = new THREE.CatmullRomCurve3(strandPointsA);
    const curveB = new THREE.CatmullRomCurve3(strandPointsB);

    const strandAMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curveA, 96, 0.082, 16, false),
      maroonLacquerMat
    );
    strandAMesh.castShadow = !isSoftwareGl;
    helixGroup.add(strandAMesh);

    const strandBMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curveB, 96, 0.072, 16, false),
      brushedGoldMat
    );
    strandBMesh.castShadow = !isSoftwareGl;
    helixGroup.add(strandBMesh);

    // Instanced Base-Pair Bridge Rungs & End Connectors
    const rungCount = 16;
    const rungGeom = new THREE.CylinderGeometry(0.028, 0.028, 1, 12);
    const rungInstanced = new THREE.InstancedMesh(rungGeom, satinTitaniumMat, rungCount);
    rungInstanced.frustumCulled = false;

    const capGeom = new THREE.SphereGeometry(0.068, 14, 14);
    const capInstanced = new THREE.InstancedMesh(capGeom, matteCeramicMat, rungCount * 2);
    capInstanced.frustumCulled = false;

    const rungBasePairs: Array<{ a: THREE.Vector3; b: THREE.Vector3 }> = [];
    for (let i = 0; i < rungCount; i++) {
      const t = (i + 0.5) / rungCount;
      const pA = curveA.getPoint(t);
      const pB = curveB.getPoint(t);
      rungBasePairs.push({ a: pA, b: pB });

      _midVec.addVectors(pA, pB).multiplyScalar(0.5);
      _dirVec.subVectors(pB, pA);
      const dist = _dirVec.length();
      _quat.setFromUnitVectors(_upVec, _dirVec.clone().normalize());

      _dummy.position.copy(_midVec);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.set(1, dist * 0.92, 1);
      _dummy.updateMatrix();
      rungInstanced.setMatrixAt(i, _dummy.matrix);
      _tempColor.setHex(i % 2 === 0 ? 0xe7e5e4 : 0xf5d799);
      rungInstanced.setColorAt(i, _tempColor);

      // End caps on strand A and strand B
      _dummy.quaternion.identity();
      const capScale = 0.92 + (i % 3) * 0.08;
      _dummy.scale.setScalar(capScale);
      _dummy.position.copy(pA);
      _dummy.updateMatrix();
      capInstanced.setMatrixAt(i * 2, _dummy.matrix);
      _tempColor.setHex(0xffffff);
      capInstanced.setColorAt(i * 2, _tempColor);

      _dummy.position.copy(pB);
      _dummy.updateMatrix();
      capInstanced.setMatrixAt(i * 2 + 1, _dummy.matrix);
      _tempColor.setHex(0xffefc2);
      capInstanced.setColorAt(i * 2 + 1, _tempColor);
    }
    rungInstanced.instanceMatrix.needsUpdate = true;
    if (rungInstanced.instanceColor) rungInstanced.instanceColor.needsUpdate = true;
    capInstanced.instanceMatrix.needsUpdate = true;
    if (capInstanced.instanceColor) capInstanced.instanceColor.needsUpdate = true;
    helixGroup.add(rungInstanced);
    helixGroup.add(capInstanced);

    // 2. Central Accent Emblem: Sculpted Beveled Medical Cross Core
    const crossGroup = new THREE.Group();
    const crossMesh = new THREE.Mesh(createBeveledCrossGeometry(), opticalCrystalMat);
    crossMesh.renderOrder = 2;
    crossGroup.add(crossMesh);

    const crossRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.74, 0.022, 14, 48),
      brushedGoldMat
    );
    crossGroup.add(crossRim);
    rootGroup.add(crossGroup);

    // 3. Secondary Read: 3 Precision Concentric Gyroscopic Care Orbitals
    const orbitalsGroup = new THREE.Group();
    rootGroup.add(orbitalsGroup);

    const ringSpecs = [
      { radius: 2.15, tube: 0.026, rot: [0.42, 0.25, 0.18], mat: satinTitaniumMat },
      { radius: 2.52, tube: 0.022, rot: [-0.55, 0.65, -0.22], mat: brushedGoldMat },
      { radius: 2.86, tube: 0.018, rot: [1.05, -0.35, 0.4], mat: maroonLacquerMat },
    ] as const;

    const orbitalRings: THREE.Mesh[] = [];
    for (const spec of ringSpecs) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius, spec.tube, 18, 96),
        spec.mat
      );
      ring.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
      orbitalsGroup.add(ring);
      orbitalRings.push(ring);
    }

    // 4. Composite 4-Stage Campus Care Station Nodes
    const nodeBasePositions = [
      new THREE.Vector3(1.92, 1.05, 0.22), // 01 Student Booking
      new THREE.Vector3(-1.92, 0.58, 0.52), // 02 Reception & Triage
      new THREE.Vector3(1.78, -0.92, 0.3), // 03 Clinical Consultation
      new THREE.Vector3(-1.78, -0.96, -0.3), // 04 Campus Pharmacy
    ];

    const stationNodes: THREE.Group[] = nodeBasePositions.map((pos, idx) => {
      const node = buildCompositeCareNode(
        idx % 2 === 0 ? maroonLacquerMat : brushedGoldMat,
        satinTitaniumMat,
        matteCeramicMat,
        pulseGoldMat
      );
      node.position.copy(pos);
      rootGroup.add(node);
      return node;
    });

    // 5. Instanced Gold Sync Pulses Orbiting Along the 3 Care Rings (real-time data sync metaphor)
    const pulseCount = 24;
    const pulseMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.048, 12, 12),
      pulseGoldMat,
      pulseCount
    );
    pulseMesh.frustumCulled = false;
    orbitalsGroup.add(pulseMesh);

    // 6. Soft Procedural Ground Contact Shadow & Subtle Pedestal Ring
    const contactShadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 5.8),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.45,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.42;
    scene.add(shadowPlane);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 1.79, 72),
      new THREE.MeshBasicMaterial({
        color: 0xdd9933,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -2.39;
    scene.add(floorRing);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax tracking (subtle, damped)
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const onPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
    };
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // ResizeObserver for crisp responsive sizing
    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 280);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // WebGL context loss/restore guards
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // Animation Loop with Viewport/Tab Visibility Pause & Software-WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    let inViewport = true;
    let tabVisible = typeof document === 'undefined' ? true : !document.hidden;
    let loopRunning = false;
    let simTime = 0;
    let explodeProgress = 0;
    let parallaxX = 0;
    let parallaxY = 0;
    let lastPerf = performance.now();

    const shouldRender = () => !disposed && inViewport && tabVisible;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!shouldRender()) {
          if (sync) gl.deleteSync(sync);
          loopRunning = false;
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (!shouldRender()) {
        loopRunning = false;
        return;
      }

      const now = performance.now();
      const dt = Math.min((now - lastPerf) / 1000, 0.1);
      lastPerf = now;

      // Sync studio background & fog smoothly with Light / Dark theme
      const desiredBg = stateRef.current.theme === 'dark' ? 0x161213 : 0xf4f1ee;
      _tempColor.setHex(desiredBg);
      bgColor.lerp(_tempColor, 1 - Math.exp(-8 * dt));
      fog.color.copy(bgColor);

      if (stateRef.current.playing) {
        simTime += dt;
      }

      // Smooth damped exploded-view state
      const targetExplode = stateRef.current.exploded ? 1 : 0;
      explodeProgress = THREE.MathUtils.damp(explodeProgress, targetExplode, 5.5, dt);

      // Gentle pointer parallax on root sculpture
      parallaxX = THREE.MathUtils.damp(parallaxX, pointerX * 0.14, 4.5, dt);
      parallaxY = THREE.MathUtils.damp(parallaxY, pointerY * 0.08, 4.5, dt);
      rootGroup.rotation.y = simTime * 0.22 + parallaxX;
      rootGroup.rotation.x = parallaxY * 0.5;
      rootGroup.position.y = Math.sin(simTime * 1.1) * 0.08;

      // Double-helix counter rotation + exploded breathing
      helixGroup.rotation.y = simTime * 0.34;
      strandAMesh.position.x = -explodeProgress * 0.34;
      strandBMesh.position.x = explodeProgress * 0.34;

      // Central optical medical cross smooth floating spin
      crossGroup.rotation.y = -simTime * 0.45;
      crossGroup.rotation.z = Math.sin(simTime * 0.7) * 0.12;
      crossGroup.scale.setScalar(1 + explodeProgress * 0.18);

      // Concentric gyroscopic orbital rings
      orbitalRings[0].rotation.z = 0.18 + simTime * 0.28;
      orbitalRings[1].rotation.x = -0.55 + simTime * 0.21;
      orbitalRings[2].rotation.y = -0.35 - simTime * 0.17;
      for (let i = 0; i < orbitalRings.length; i++) {
        orbitalRings[i].scale.setScalar(1 + explodeProgress * (0.14 + i * 0.06));
      }

      // 4 Composite Station Nodes gentle float & outward explode separation
      for (let i = 0; i < stationNodes.length; i++) {
        const base = nodeBasePositions[i];
        const explodeScale = 1 + explodeProgress * 0.35;
        stationNodes[i].position.set(
          base.x * explodeScale,
          base.y * explodeScale + Math.sin(simTime * 1.4 + i * 1.57) * 0.08,
          base.z * explodeScale
        );
        stationNodes[i].rotation.y = simTime * 0.55 + i;
        stationNodes[i].rotation.x = Math.sin(simTime * 0.8 + i) * 0.25;
      }

      // Update orbiting gold data-sync pulses along the 3 rings
      for (let i = 0; i < pulseCount; i++) {
        const ringIdx = i % ringSpecs.length;
        const ring = orbitalRings[ringIdx];
        const r = ringSpecs[ringIdx].radius * (1 + explodeProgress * (0.14 + ringIdx * 0.06));
        const angle = (i / (pulseCount / ringSpecs.length)) * Math.PI * 2 + simTime * (0.65 + ringIdx * 0.18);
        _pulsePos.set(Math.cos(angle) * r, Math.sin(angle) * r, 0);
        _pulsePos.applyEuler(ring.rotation);
        _dummy.position.copy(_pulsePos);
        _dummy.quaternion.identity();
        const pulseScale = 0.78 + 0.28 * Math.sin(simTime * 3.0 + i);
        _dummy.scale.setScalar(pulseScale);
        _dummy.updateMatrix();
        pulseMesh.setMatrixAt(i, _dummy.matrix);
      }
      pulseMesh.instanceMatrix.needsUpdate = true;

      // Damped camera preset transitions
      if (stateRef.current.transitionActive) {
        const preset =
          CARE_PRESETS.find((p) => p.id === stateRef.current.preset) || CARE_PRESETS[0];
        _camGoal.set(preset.cameraPos[0], preset.cameraPos[1], preset.cameraPos[2]);
        _targetGoal.set(preset.target[0], preset.target[1], preset.target[2]);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 4.5, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetGoal.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetGoal.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetGoal.z, 4.5, dt);

        if (
          camera.position.distanceToSquared(_camGoal) < 0.002 &&
          controls.target.distanceToSquared(_targetGoal) < 0.002
        ) {
          stateRef.current.transitionActive = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const resumeLoopIfVisible = () => {
      if (shouldRender() && !loopRunning) {
        loopRunning = true;
        lastPerf = performance.now();
        tick();
      }
    };

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              inViewport = entries[0]?.isIntersecting ?? true;
              if (inViewport) {
                resumeLoopIfVisible();
              } else {
                window.cancelAnimationFrame(frameId);
                window.clearTimeout(frameId);
                loopRunning = false;
              }
            },
            { threshold: 0.02 }
          )
        : null;
    intersectionObserver?.observe(container);

    const onVisibilityChange = () => {
      tabVisible = !document.hidden;
      if (tabVisible) {
        resumeLoopIfVisible();
      } else {
        window.cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        loopRunning = false;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    resumeLoopIfVisible();

    return () => {
      disposed = true;
      loopRunning = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      contactShadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const currentStage = CARE_PRESETS.find((p) => p.id === activePreset) || CARE_PRESETS[0];

  if (webglUnavailable) {
    return (
      <div className="relative rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-gradient-to-br from-[#8c003b] via-[#6e002e] to-[#3f001a] text-white p-8 sm:p-12 min-h-[420px] flex flex-col justify-between">
        <div>
          <p className="text-xs font-semibold text-[#ffc712]">USTED Connected Care Architecture</p>
          <h3 className="font-display mt-2 text-2xl sm:text-3xl font-bold">
            One synchronized digital clinical spine across every department.
          </h3>
          <p className="mt-3 text-sm text-white/80 max-w-xl leading-relaxed">
            Student scheduling, reception triage queueing, physician consultations, and campus
            pharmacy dispensing operate in real time on one unified USTED platform.
          </p>
        </div>
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          {CARE_PRESETS.slice(1).map((stage) => (
            <div key={stage.id} className="rounded-lg border border-white/15 bg-white/5 p-4">
              <p className="font-mono font-semibold text-[#ffc712]">{stage.shortLabel}</p>
              <p className="mt-1 font-semibold text-white">{stage.title}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[460px] sm:h-[540px] lg:h-[580px] rounded-xl overflow-hidden border border-[#191919]/12 dark:border-stone-800 bg-[#f4f1ee] dark:bg-[#161213] shadow-[0_14px_40px_-22px_rgba(25,25,25,0.28)] select-none">
      {/* Dedicated Isolated WebGL Mount Container */}
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D visualization of USTED Health Services connected clinical care architecture"
      />

      {/* Minimal Top-Left Contextual Stage Title (No Backdrop-Filter over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 sm:right-auto sm:max-w-md z-10">
        <div className="inline-block rounded-lg border border-[#191919]/10 dark:border-white/12 bg-white/92 dark:bg-[#1d1819]/92 px-4 py-3 shadow-sm">
          <p className="text-[11px] font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
            Interactive 3D Care Model · Drag to Rotate
          </p>
          <p className="mt-0.5 text-sm sm:text-base font-bold text-[#191919] dark:text-stone-100 leading-snug">
            {currentStage.title}
          </p>
          <p className="mt-1 text-xs text-[#191919]/70 dark:text-stone-300 leading-relaxed">
            {currentStage.caption}
          </p>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion, Solid Translucent Surface) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(780px,calc(100%-24px))] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setControlsCollapsed((prev) => !prev)}
          aria-expanded={!controlsCollapsed}
          className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-[#191919]/12 dark:border-white/15 bg-white/95 dark:bg-[#1f1a1b]/95 text-[11px] font-semibold text-[#191919]/80 dark:text-stone-200 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors shadow-xs whitespace-nowrap"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Show 3D Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="w-full rounded-xl border border-[#191919]/12 dark:border-white/12 bg-white/95 dark:bg-[#1d1819]/95 px-3 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-2">
            {/* Stage Camera Presets */}
            <div className="flex flex-wrap items-center gap-1">
              {CARE_PRESETS.map((preset) => {
                const active = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => selectPreset(preset.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#8c003b] text-white'
                        : 'text-[#191919]/75 dark:text-stone-300 hover:bg-[#191919]/5 dark:hover:bg-white/10'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Motion & Exploded View Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsExploded((prev) => !prev)}
                aria-pressed={isExploded}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  isExploded
                    ? 'border-[#8c003b] bg-[#8c003b]/10 text-[#8c003b] dark:border-[#ffc712] dark:bg-[#ffc712]/15 dark:text-[#ffc712]'
                    : 'border-[#191919]/15 dark:border-stone-700 text-[#191919]/80 dark:text-stone-200 hover:border-[#8c003b] dark:hover:border-[#ffc712]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isExploded ? 'Assemble' : 'Explode View'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                aria-label={isPlaying ? 'Pause 3D rotation' : 'Play 3D rotation'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-[#191919]/15 dark:border-stone-700 text-[#191919]/80 dark:text-stone-200 hover:border-[#8c003b] dark:hover:border-[#ffc712] transition-colors whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsExploded(false);
                  selectPreset('overview');
                }}
                aria-label="Reset 3D camera"
                className="p-1.5 rounded-md border border-[#191919]/15 dark:border-stone-700 text-[#191919]/75 dark:text-stone-300 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors shrink-0"
                title="Reset camera view"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
