import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SaungStringSpec } from './saungConfig';

export type CameraPreset = 'player' | 'profile' | 'strings' | 'tassels';

interface StringVisual {
  index: number;
  start: THREE.Vector3; // On central string bar
  end: THREE.Vector3; // On lower-right neck crimson cord binding
  dir: THREE.Vector3;
  length: number;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  tasselGroup: THREE.Group;
  tasselAngle: number;
  tasselVel: number;
  tasselBaseTilt: number;
  // Vibration state
  amplitude: number;
  phase: number;
  visualFreq: number;
  decayRate: number;
  // Left-hand stop/bend visual state on this string
  stopRatio: number;
  bendAmount: number;
  stopFlash: number;
  hitMesh: THREE.Mesh;
}

interface SoundRipple {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface PluckSpark {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

const STRING_SEGMENTS = 28;
const RADIAL_SEGMENTS = 6;

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  player: {
    pos: new THREE.Vector3(-0.7, 2.55, 8.75),
    target: new THREE.Vector3(-0.55, 1.95, 0.0),
  },
  profile: {
    pos: new THREE.Vector3(-0.2, 2.05, 9.2),
    target: new THREE.Vector3(-0.15, 1.9, 0.0),
  },
  strings: {
    pos: new THREE.Vector3(0.05, 1.85, 5.15),
    target: new THREE.Vector3(0.0, 1.45, 0.0),
  },
  tassels: {
    pos: new THREE.Vector3(3.35, 2.55, 5.2),
    target: new THREE.Vector3(1.45, 1.75, 0.0),
  },
};

const MOBILE_CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  player: {
    pos: new THREE.Vector3(0.28, 2.45, 10.6),
    target: new THREE.Vector3(0.22, 1.92, 0.0),
  },
  profile: {
    pos: new THREE.Vector3(0.25, 2.05, 11.2),
    target: new THREE.Vector3(0.22, 1.9, 0.0),
  },
  strings: {
    pos: new THREE.Vector3(0.15, 1.85, 6.4),
    target: new THREE.Vector3(0.12, 1.5, 0.0),
  },
  tassels: {
    pos: new THREE.Vector3(3.2, 2.45, 6.6),
    target: new THREE.Vector3(1.25, 1.75, 0.0),
  },
};

export class SaungScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock = new THREE.Clock();

  private harpGroup = new THREE.Group();
  private strings: StringVisual[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private ripples: SoundRipple[] = [];
  private sparks: PluckSpark[] = [];

  // Animated Right-Hand Pluck Indicator & Left-Hand Stopping Indicator
  private rightHandGroup = new THREE.Group();
  private rightHandRing!: THREE.Mesh;
  private rightHandGlow!: THREE.PointLight;
  private rightHandTarget = new THREE.Vector3(0.2, 1.2, 0.25);
  private rightHandCurrent = new THREE.Vector3(0.2, 1.2, 0.25);
  private rightHandActive = 0;

  private leftHandGroup = new THREE.Group();
  private leftHandPinch!: THREE.Mesh;
  private leftHandHalo!: THREE.Mesh;
  private leftHandTarget = new THREE.Vector3(1.1, 1.8, 0.0);
  private leftHandCurrent = new THREE.Vector3(1.1, 1.8, 0.0);
  private leftHandActive = 0;

  // Camera lerp transition
  private currentPreset: CameraPreset = 'player';
  private isCompactLayout = false;
  private camLerpActive = false;
  private camGoalPos = CAMERA_PRESETS.player.pos.clone();
  private camGoalTarget = CAMERA_PRESETS.player.target.clone();

  // Pointer strumming on 3D strings
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private isStrumming = false;
  private lastStrummedIdx = -1;
  private onStringPointerPluck?: (stringIndex: number) => void;

  // Live bend/vibrato state for visual animation
  private globalBendActive = false;
  private globalVibratoActive = false;

  // Reusable vectors
  private tmpPos = new THREE.Vector3();
  private tmpNormal = new THREE.Vector3();
  private tmpBinormal = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();
  private upVec = new THREE.Vector3(0, 1, 0);

  private animFrameId = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialStrings: SaungStringSpec[],
    onStringPointerPluck?: (stringIndex: number) => void
  ) {
    this.container = container;
    this.onStringPointerPluck = onStringPointerPluck;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x090706, 0.032);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    container.prepend(this.renderer.domElement);

    const { width, height } = this.measureCanvasSize();
    this.isCompactLayout = width < 760;

    const initialCam = this.getPresetConfig('player', width, height);
    this.camera = new THREE.PerspectiveCamera(this.isCompactLayout ? 39 : 36, width / height, 0.1, 60);
    this.camera.position.copy(initialCam.pos);
    this.renderer.setSize(width, height, false);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.copy(initialCam.target);
    this.controls.minDistance = 3.0;
    this.controls.maxDistance = 13.0;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.minPolarAngle = Math.PI * 0.14;
    this.controls.addEventListener('start', () => {
      this.camLerpActive = false;
    });

    this.setupLighting();
    this.buildStage();
    this.buildRealSaungModel(initialStrings);
    this.buildHandIndicators();
    this.bindPointerEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.resizeObserver.observe(this.renderer.domElement);

    this.animate();
  }

  private setupLighting(): void {
    // Dramatic museum lighting like the royal gold-leaf photograph
    const hemi = new THREE.HemisphereLight(0xffe9be, 0x1a0e08, 0.65);
    this.scene.add(hemi);

    // Warm museum overhead-front key light to make burnished antique gold gleam
    const key = new THREE.DirectionalLight(0xfff0cc, 2.6);
    key.position.set(2.8, 7.8, 6.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 22;
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -2;
    key.shadow.bias = -0.0004;
    this.scene.add(key);

    // Focused golden spotlight illuminating the upper swan-neck arch & Bo-leaf finial
    const archSpot = new THREE.SpotLight(0xffd27a, 24, 18, Math.PI * 0.32, 0.72, 1.3);
    archSpot.position.set(3.8, 6.6, 3.6);
    archSpot.target.position.set(0.9, 2.8, 0);
    this.scene.add(archSpot);
    this.scene.add(archSpot.target);

    // Subtle warm back-left rim light separating the boat hull and tassels from the dark backdrop
    const rim = new THREE.DirectionalLight(0xffb85c, 0.95);
    rim.position.set(-5.0, 4.2, -3.5);
    this.scene.add(rim);

    // Soft cool fill from front-left so the shwe-za-wa filigree & silk strings stay legible
    const fill = new THREE.DirectionalLight(0xdce6ff, 0.45);
    fill.position.set(-4.0, 2.2, 5.5);
    this.scene.add(fill);
  }

  private buildStage(): void {
    // Sleek obsidian-black museum floor with subtle warm reflection under the wooden stand
    const floorGeo = new THREE.PlaneGeometry(44, 44);
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0x090706,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.78;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  /**
   * Procedurally paints an authentic Burmese Shwe-za-wa (gold leaf & etched black lacquer
   * floral scrollwork) diffuse + bump map for the boat resonator hull.
   */
  private createShweZaWaTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const w = 1024;
    const h = 512;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = w;
    colorCanvas.height = h;
    const ctx = colorCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bctx = bumpCanvas.getContext('2d')!;

    // Antique burnished gold-leaf base with subtle mottled warm patina
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#d7ac4a');
    grad.addColorStop(0.28, '#c69738');
    grad.addColorStop(0.65, '#aa7c29');
    grad.addColorStop(1.0, '#6c4916');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    bctx.fillStyle = '#a0a0a0';
    bctx.fillRect(0, 0, w, h);

    // Subtle hammered gold-leaf foil variation
    for (let i = 0; i < 600; i++) {
      const gx = Math.random() * w;
      const gy = Math.random() * h;
      const gr = 14 + Math.random() * 44;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 224, 130, 0.08)' : 'rgba(65, 40, 10, 0.08)';
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Upper & lower gilded beaded borders (classic Burmese royal lacquer framing)
    const drawBorder = (yPos: number) => {
      ctx.strokeStyle = '#251709';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, yPos);
      ctx.lineTo(w, yPos);
      ctx.stroke();

      ctx.strokeStyle = '#f2cc6c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, yPos + 7);
      ctx.lineTo(w, yPos + 7);
      ctx.stroke();

      // Tiny gold-on-black beads
      for (let x = 8; x < w; x += 18) {
        ctx.fillStyle = '#2b1b0b';
        ctx.beginPath();
        ctx.arc(x, yPos + 17, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e7bd58';
        ctx.beginPath();
        ctx.arc(x, yPos + 17, 2.4, 0, Math.PI * 2);
        ctx.fill();

        bctx.fillStyle = '#ffffff';
        bctx.beginPath();
        bctx.arc(x, yPos + 17, 3.5, 0, Math.PI * 2);
        bctx.fill();
      }
    };
    drawBorder(28);
    drawBorder(h - 68);

    // Intricate Shwe-za-wa black-lacquer floral vines (Kanote / Burmese flame-scrollwork)
    ctx.strokeStyle = 'rgba(26, 16, 8, 0.82)';
    bctx.strokeStyle = '#383838';
    for (let row = 0; row < 3; row++) {
      const baseY = 95 + row * 110;
      for (let x = 24; x < w - 16; x += 56) {
        const flip = row % 2 === 0 ? 1 : -1;
        // S-scroll lotus vine
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x - 24, baseY);
        ctx.bezierCurveTo(x - 10, baseY - 38 * flip, x + 12, baseY + 38 * flip, x + 28, baseY);
        ctx.stroke();

        bctx.lineWidth = 3;
        bctx.beginPath();
        bctx.moveTo(x - 24, baseY);
        bctx.bezierCurveTo(x - 10, baseY - 38 * flip, x + 12, baseY + 38 * flip, x + 28, baseY);
        bctx.stroke();

        // Curled Kanote petal spirals
        for (const s of [-1, 1]) {
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(x + s * 10, baseY - 16 * s * flip, 9, 0, Math.PI * 1.65);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x + s * 16, baseY + 12 * s * flip, 5.5, 0, Math.PI * 1.75);
          ctx.stroke();

          // Fine cross-hatched gold-leaf etching dots
          ctx.fillStyle = 'rgba(24, 14, 7, 0.65)';
          ctx.beginPath();
          ctx.arc(x + s * 4, baseY + 24 * flip, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.ClampToEdgeWrapping;
    bumpMap.anisotropy = 8;

    return { map, bumpMap };
  }

  /**
   * Procedurally creates an aged burnished ochre-gold deerskin (thayay) soundboard texture
   * matching the warm golden-tan rawhide sheen of the real museum saung.
   */
  private createDeerskinTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(256, 128, 20, 256, 128, 260);
    grad.addColorStop(0.0, '#9c7834');
    grad.addColorStop(0.55, '#866227');
    grad.addColorStop(0.88, '#6c4b1c');
    grad.addColorStop(1.0, '#4a3111');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Fine organic rawhide leather grain & gilded patina streaks
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 256;
      const r = 6 + Math.random() * 24;
      ctx.fillStyle = Math.random() > 0.45 ? 'rgba(225, 185, 92, 0.06)' : 'rgba(38, 22, 8, 0.08)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildRealSaungModel(specs: SaungStringSpec[]): void {
    const { map: shweMap, bumpMap: shweBump } = this.createShweZaWaTextures();
    const deerskinTex = this.createDeerskinTexture();

    // Burnished Antique Gold Leaf (for the arched neck, Bo-leaf finial, rims & string bar)
    const antiqueGold = new THREE.MeshStandardMaterial({
      color: 0xdcb04c,
      roughness: 0.28,
      metalness: 0.84,
      emissive: 0x2b1904,
      emissiveIntensity: 0.16,
    });

    // Shwe-za-wa patterned gold-leaf & black-lacquer hull material
    const shweHullMat = new THREE.MeshPhysicalMaterial({
      map: shweMap,
      bumpMap: shweBump,
      bumpScale: 0.018,
      roughness: 0.3,
      metalness: 0.68,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
    });

    // Aged golden-ochre stretched deerskin soundboard (Thayay)
    const deerskinMat = new THREE.MeshPhysicalMaterial({
      map: deerskinTex,
      roughness: 0.42,
      metalness: 0.26,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
    });

    // Carved wooden stand (aged vermilion lacquer + distressed antique gold + mirror inlays)
    const standLacquerRed = new THREE.MeshStandardMaterial({
      color: 0x6f261b,
      roughness: 0.52,
      metalness: 0.22,
    });
    const standGoldTrim = new THREE.MeshStandardMaterial({
      color: 0xb68a39,
      roughness: 0.38,
      metalness: 0.65,
    });
    const mirrorInlayMat = new THREE.MeshStandardMaterial({
      color: 0xdbe6dc,
      roughness: 0.12,
      metalness: 0.92,
    });

    // 1. Authentic Carved Four-Legged Burmese Twin-Cradle Wooden Stand (Saung-kye)
    this.buildCarvedStand(standLacquerRed, standGoldTrim, mirrorInlayMat);

    // 2. Sleek Royal Barge Boat-Shaped Resonator Body (Byat)
    const boatGeo = this.createRealBoatHullGeometry();
    const boatMesh = new THREE.Mesh(boatGeo, shweHullMat);
    boatMesh.castShadow = true;
    boatMesh.receiveShadow = true;
    this.harpGroup.add(boatMesh);

    // Sculpted gilded gunwale rim tracing the elongated barge silhouette
    const rimPoints: THREE.Vector3[] = [];
    const rimSamples = 72;
    for (let i = 0; i <= rimSamples; i++) {
      const a = (i / rimSamples) * Math.PI * 2;
      const t = Math.cos(a); // -1 (left stern) .. +1 (right bow)
      const x = t * 2.15;
      const halfW = 0.56 * Math.pow(Math.max(0.001, 1 - t * t), 0.55);
      const z = Math.sin(a) * halfW;
      const y = this.boatDeckY(t);
      rimPoints.push(new THREE.Vector3(x, y, z));
    }
    const rimCurve = new THREE.CatmullRomCurve3(rimPoints, true);
    const rimMesh = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 96, 0.028, 10, true), antiqueGold);
    rimMesh.castShadow = true;
    this.harpGroup.add(rimMesh);

    // Ornate raised gilded lotus crest at the left stern tip
    const sternCrestGeo = new THREE.ConeGeometry(0.11, 0.32, 12);
    sternCrestGeo.scale(1.6, 0.5, 0.85);
    const sternCrest = new THREE.Mesh(sternCrestGeo, antiqueGold);
    sternCrest.position.set(-1.78, this.boatDeckY(-0.83) + 0.04, 0);
    sternCrest.rotation.z = 1.25;
    this.harpGroup.add(sternCrest);

    // Graceful curved under-bow gilded handle loop (visible under right curve in photo!)
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.58, 0.35, 0),
      new THREE.Vector3(2.05, 0.54, 0),
      new THREE.Vector3(2.14, 0.92, 0),
      new THREE.Vector3(1.94, 1.12, 0),
    ]);
    const handleMesh = new THREE.Mesh(
      new THREE.TubeGeometry(handleCurve, 24, 0.026, 8, false),
      antiqueGold
    );
    this.harpGroup.add(handleMesh);

    // 3. Stretched Aged-Gold Deerskin Soundboard (Thayay)
    const soundboardGeo = this.createRealSoundboardGeometry();
    const soundboard = new THREE.Mesh(soundboardGeo, deerskinMat);
    soundboard.receiveShadow = true;
    this.harpGroup.add(soundboard);

    // 4 Small Dark Circular Soundholes (two near left stern, two near right bow as in photo)
    const holeMat = new THREE.MeshBasicMaterial({ color: 0x090503 });
    const holePositions: Array<[number, number]> = [
      [-1.12, 0.25],
      [-1.12, -0.25],
      [1.06, 0.24],
      [1.06, -0.24],
    ];
    for (const [hx, hz] of holePositions) {
      const t = hx / 2.12;
      const hy = this.boatDeckY(t) + 0.01;
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.02, 20), holeMat);
      hole.position.set(hx, hy, hz);
      this.harpGroup.add(hole);

      const holeRim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 8, 24), antiqueGold);
      holeRim.rotation.x = Math.PI / 2;
      holeRim.position.set(hx, hy + 0.008, hz);
      this.harpGroup.add(holeRim);
    }

    // 4. Raised Gilded Central String Bar (Kyo-taing) along left-center of soundboard
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.62, this.boatDeckY(-0.75) + 0.045, 0),
      new THREE.Vector3(-1.02, this.boatDeckY(-0.47) + 0.045, 0),
      new THREE.Vector3(-0.35, this.boatDeckY(-0.16) + 0.045, 0),
      new THREE.Vector3(0.32, this.boatDeckY(0.15) + 0.048, 0),
      new THREE.Vector3(0.72, this.boatDeckY(0.34) + 0.052, 0),
    ]);
    const barGeo = new THREE.TubeGeometry(barCurve, 36, 0.042, 10, false);
    barGeo.scale(1, 0.8, 1.15);
    const stringBar = new THREE.Mesh(barGeo, antiqueGold);
    stringBar.castShadow = true;
    this.harpGroup.add(stringBar);

    // 5. Iconic Golden Swan-Neck Arch (Let-yone) — Matches the Reference Photo's Exact Sweep!
    // Emerges upward-right from the bow, curves outward to +X, rises steeply,
    // arches high and curls tightly back LEFT into the horizontal Bo-leaf finial!
    const neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.82, 0.92, 0),   // Bow socket emerging from boat
      new THREE.Vector3(2.14, 1.38, 0),   // Lower rising neck (treble bindings)
      new THREE.Vector3(2.42, 2.02, 0),   // Mid rising neck (middle bindings)
      new THREE.Vector3(2.62, 2.78, 0),   // Upper cord wrap zone (bass bindings)
      new THREE.Vector3(2.68, 3.62, 0),   // Bare golden rising sweep
      new THREE.Vector3(2.42, 4.38, 0),   // High right crest
      new THREE.Vector3(1.8, 4.72, 0),    // Top arch apex
      new THREE.Vector3(1.25, 4.5, 0),    // Tight inward hook pointing left
      new THREE.Vector3(0.96, 4.34, 0),   // Neck tip entering horizontal Bo-leaf finial
    ]);

    const neckGeo = this.createTaperedTubeGeometry(neckCurve, 112, 18, (u) => {
      // Taper smoothly from sturdy golden root (0.145) to slender upper arch (0.064)
      return 0.148 * Math.pow(1 - u, 0.62) + 0.052;
    });
    const neckMesh = new THREE.Mesh(neckGeo, antiqueGold);
    neckMesh.castShadow = true;
    neckMesh.receiveShadow = true;
    this.harpGroup.add(neckMesh);

    // Embossed gilded decorative collar rings right behind the Bo-leaf finial (like the photo!)
    for (const collarU of [0.91, 0.935, 0.96, 0.985]) {
      const pt = neckCurve.getPoint(collarU);
      const tan = neckCurve.getTangent(collarU);
      const r = 0.148 * Math.pow(1 - collarU, 0.62) + 0.058;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.015, 10, 22), antiqueGold);
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      this.harpGroup.add(ring);
    }

    // Sculpted Horizontal Gilded Bo-Leaf Finial (Nyaung-ywet) pointing gracefully LEFT
    const boLeaf = this.createRealBoLeafFinial(antiqueGold);
    const tipPos = neckCurve.getPoint(1.0);
    boLeaf.position.copy(tipPos);
    boLeaf.rotation.z = 1.72; // Points left & slightly upturned just like the photo!
    this.harpGroup.add(boLeaf);

    // 6. Deep Crimson Braided Cotton-Silk Tuning Cords & Cascading Tassel Curtain (Bwe-gyo)
    const crimsonCordMat = new THREE.MeshStandardMaterial({
      color: 0x8e1f1c,
      roughness: 0.78,
      metalness: 0.05,
    });
    const crimsonDarkMat = new THREE.MeshStandardMaterial({
      color: 0x6b1513,
      roughness: 0.84,
      metalness: 0.04,
    });
    const filigreeBellMat = new THREE.MeshStandardMaterial({
      color: 0x8f826a,
      roughness: 0.42,
      metalness: 0.72,
    });

    // Delicate red accent cords at the left stern end of the string bar (visible in photo!)
    for (let k = 0; k < 2; k++) {
      const tailCord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.005, 0.55 + k * 0.18, 6),
        crimsonCordMat
      );
      tailCord.position.set(-1.55 + k * 0.28, 0.34 - k * 0.06, 0.22 + k * 0.06);
      tailCord.rotation.z = 0.12 - k * 0.08;
      this.harpGroup.add(tailCord);
    }

    // 7. Build the 16 Diagonal Silk Strings + Lower-Right Neck Bindings + Dense Tassel Cluster!
    //    REAL SAUNG GEOMETRY:
    //    - i = 0 (String 16, Bass, LONGEST): left end of string bar -> HIGHEST binding (neckU = 0.40)
    //    - i = 15 (String 1, Treble, SHORTEST): right end of string bar -> LOWEST binding (neckU = 0.07)
    for (let i = 0; i < 16; i++) {
      const spec = specs[i];
      const frac = i / 15; // 0 = Bass (String 16), 1 = Treble (String 1)

      // Bottom anchor along central string bar (left -> right)
      const barU = 0.04 + frac * 0.92;
      const start = barCurve.getPoint(barU);
      start.y += 0.032;

      // Top binding clustered tightly along the LOWER HALF of the rising curved neck!
      const neckU = 0.405 - frac * 0.335;
      const neckPt = neckCurve.getPoint(neckU);
      const neckTan = neckCurve.getTangent(neckU);
      const neckRadius = 0.148 * Math.pow(1 - neckU, 0.62) + 0.052;

      // String binds on the inner-left face of the rising neck
      const stringDir = new THREE.Vector3().subVectors(neckPt, start).normalize();
      const bindPoint = neckPt.clone().addScaledVector(stringDir, -neckRadius * 0.85);

      // Tiny diagonal cord lace wrap on string bar
      const barLace = new THREE.Mesh(
        new THREE.TorusGeometry(0.046, 0.008, 6, 14),
        crimsonDarkMat
      );
      barLace.position.set(start.x, start.y - 0.025, 0);
      barLace.rotation.y = Math.PI / 2;
      barLace.rotation.x = 0.35;
      this.harpGroup.add(barLace);

      // Thick braided crimson silk cord collar wrapped multiple turns around the rising neck
      for (let turn = -1; turn <= 1; turn += 2) {
        const cordRing = new THREE.Mesh(
          new THREE.TorusGeometry(neckRadius + 0.02, 0.019, 8, 20),
          turn < 0 ? crimsonCordMat : crimsonDarkMat
        );
        cordRing.position.copy(neckPt).addScaledVector(neckTan, turn * 0.016);
        cordRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), neckTan);
        this.harpGroup.add(cordRing);
      }

      // Cascading crimson cord & antique silver-gold filigree pom-pom tassel hanging down
      // along the right side of the neck and past the bow (just like the photo!)
      const tasselGroup = new THREE.Group();
      const zLayer = ((i % 4) - 1.5) * 0.045;
      const xOut = neckRadius * 0.82 + (i % 3) * 0.025;
      tasselGroup.position.set(neckPt.x + xOut, neckPt.y - 0.03, zLayer);

      // Longer drop from higher bindings so all tassel pom-poms form a natural cascading arc
      // hanging gracefully near and below the bow!
      const dropLen = 1.15 + (1 - frac) * 1.48 + ((i * 7) % 5) * 0.07;

      // Gently curved hanging tassel cord
      const cordCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.04 - frac * 0.06, -dropLen * 0.45, zLayer * 0.35),
        new THREE.Vector3(-0.06 - frac * 0.14, -dropLen, zLayer * 0.5),
      ]);
      const cordMesh = new THREE.Mesh(
        new THREE.TubeGeometry(cordCurve, 14, 0.012, 6, false),
        i % 2 === 0 ? crimsonCordMat : crimsonDarkMat
      );
      cordMesh.castShadow = true;
      tasselGroup.add(cordMesh);

      const cordBottom = cordCurve.getPoint(1.0);

      // Small crimson silk collar knot above the metallic filigree pom-pom
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), crimsonCordMat);
      knot.position.copy(cordBottom).add(new THREE.Vector3(0, 0.035, 0));
      tasselGroup.add(knot);

      // Ornate antique silver/gold filigree bell / pom-pom tip (matching the photo!)
      const pom = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.062, 1),
        filigreeBellMat
      );
      pom.scale.set(0.95, 1.12, 0.95);
      pom.position.copy(cordBottom).add(new THREE.Vector3(0, -0.04, 0));
      pom.castShadow = true;
      tasselGroup.add(pom);

      // Subtle base outward tilt so cords drape cleanly over the right bow
      const baseTilt = -0.06 + (1 - frac) * 0.04;
      tasselGroup.rotation.z = baseTilt;
      this.harpGroup.add(tasselGroup);

      // Build deformable multi-segment silk string mesh
      const radius = 0.0115 - frac * 0.0046;
      const baseColor = spec.isTonic
        ? new THREE.Color(0xf6cf74) // Warm golden highlight on tonic strings
        : spec.register === 'bass'
          ? new THREE.Color(0xdcb878)
          : new THREE.Color(0xe9d2a2);

      const stringGeo = this.createDeformableStringGeometry(start, bindPoint, radius);
      const stringMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        emissive: baseColor.clone(),
        emissiveIntensity: spec.isTonic ? 0.16 : 0.06,
        roughness: 0.34,
        metalness: 0.35,
      });
      const stringMesh = new THREE.Mesh(stringGeo, stringMat);
      stringMesh.castShadow = true;
      this.harpGroup.add(stringMesh);

      // Generous raycast hit cylinder for clicking/strumming directly on the 3D harp
      const length = start.distanceTo(bindPoint);
      const hitGeo = new THREE.CylinderGeometry(0.068, 0.068, length, 8);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.copy(start).lerp(bindPoint, 0.5);
      hitMesh.quaternion.setFromUnitVectors(this.upVec, stringDir);
      hitMesh.userData = { stringIndex: i };
      this.harpGroup.add(hitMesh);
      this.hitMeshes.push(hitMesh);

      this.strings.push({
        index: i,
        start,
        end: bindPoint,
        dir: stringDir,
        length,
        mesh: stringMesh,
        geometry: stringGeo,
        material: stringMat,
        baseColor,
        tasselGroup,
        tasselAngle: 0,
        tasselVel: 0,
        tasselBaseTilt: baseTilt,
        amplitude: 0,
        phase: 0,
        visualFreq: 38 + frac * 54,
        decayRate: 1.45 + frac * 1.35,
        stopRatio: 0,
        bendAmount: 0,
        stopFlash: 0,
        hitMesh,
      });
    }

    // Center the harp gracefully on the stage
    this.harpGroup.position.set(-0.22, 0.0, 0);
    this.scene.add(this.harpGroup);
  }

  /**
   * Builds the authentic carved four-legged Burmese wooden twin-cradle stand (Saung-kye)
   * with scrolled carved legs, antique vermilion-gold patina, mirror inlays, and stretcher bar.
   */
  private buildCarvedStand(
    redMat: THREE.Material,
    goldMat: THREE.Material,
    mirrorMat: THREE.Material
  ): void {
    const standGroup = new THREE.Group();

    const buildCradleFrame = (xPos: number, cradleHeight: number) => {
      const frame = new THREE.Group();
      frame.position.set(xPos, -0.78, 0);

      // Sculpted U-cradle + flared scrolled feet extruded from an authentic Burmese silhouette
      const shape = new THREE.Shape();
      // Left foot outer contour -> up to left cradle horn
      shape.moveTo(-0.56, 0.0);
      shape.lineTo(-0.4, 0.0);
      shape.bezierCurveTo(-0.34, 0.16, -0.32, 0.34, -0.26, 0.44);
      // Inner arch between the two legs
      shape.bezierCurveTo(-0.12, 0.52, 0.12, 0.52, 0.26, 0.44);
      // Right leg inner -> right foot
      shape.bezierCurveTo(0.32, 0.34, 0.34, 0.16, 0.4, 0.0);
      shape.lineTo(0.56, 0.0);
      // Right leg outer scalloped carving up to right cradle horn
      shape.bezierCurveTo(0.52, 0.22, 0.58, 0.36, 0.48, 0.56);
      shape.bezierCurveTo(0.56, 0.72, 0.56, cradleHeight - 0.12, 0.52, cradleHeight);
      shape.lineTo(0.38, cradleHeight);
      // Curved cradle saddle holding the boat hull belly
      shape.bezierCurveTo(0.28, cradleHeight - 0.26, -0.28, cradleHeight - 0.26, -0.38, cradleHeight);
      shape.lineTo(-0.52, cradleHeight);
      // Left leg outer scalloped carving back down to foot
      shape.bezierCurveTo(-0.56, cradleHeight - 0.12, -0.56, 0.72, -0.48, 0.56);
      shape.bezierCurveTo(-0.58, 0.36, -0.52, 0.22, -0.56, 0.0);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 3,
      });
      geo.translate(0, 0, -0.06);
      // Rotate so the cradle spans along Z (front-to-back under the boat belly!)
      geo.rotateY(Math.PI / 2);

      const mesh = new THREE.Mesh(geo, redMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      frame.add(mesh);

      // Decorative gilded carvings & mirrored mosaic dots (hman-zi-shwe-cha) on both sides
      for (const side of [-1, 1]) {
        const trimBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.72), goldMat);
        trimBar.position.set(0, 0.56, 0);
        frame.add(trimBar);

        for (const zDot of [-0.36, -0.18, 0, 0.18, 0.36]) {
          const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), mirrorMat);
          jewel.position.set(side * 0.085, 0.56, zDot);
          frame.add(jewel);
        }
      }

      return frame;
    };

    // Left (stern-side) cradle & Right (bow-side) cradle supporting the boat
    standGroup.add(buildCradleFrame(-0.82, 1.06));
    standGroup.add(buildCradleFrame(0.76, 1.12));

    // Turned red-and-gold central wooden stretcher bar connecting both cradles
    const stretcherGeo = new THREE.CylinderGeometry(0.062, 0.062, 1.56, 16);
    stretcherGeo.rotateZ(Math.PI / 2);
    const stretcher = new THREE.Mesh(stretcherGeo, redMat);
    stretcher.position.set(-0.03, -0.34, 0);
    stretcher.castShadow = true;
    standGroup.add(stretcher);

    // Ornate central gilded & mirrored boss ring on the stretcher bar
    const boss = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.028, 10, 24), goldMat);
    boss.rotation.y = Math.PI / 2;
    boss.position.set(-0.03, -0.34, 0);
    standGroup.add(boss);

    for (const xBand of [-0.42, 0.36]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.018, 8, 20), mirrorMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(xBand, -0.34, 0);
      standGroup.add(band);
    }

    this.harpGroup.add(standGroup);
  }

  /** Asymmetric barge deck height curve matching the real upturned bow & gentle stern */
  private boatDeckY(t: number): number {
    // t in [-1 (left stern) .. +1 (right bow)]
    const sternLift = t < 0 ? 0.16 * Math.pow(-t, 2.1) : 0;
    const bowSweep = t > 0 ? 0.54 * Math.pow(t, 2.2) : 0;
    return 0.58 + sternLift + bowSweep;
  }

  private createRealBoatHullGeometry(): THREE.BufferGeometry {
    const lengthSegs = 64;
    const radialSegs = 30;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= lengthSegs; i++) {
      const u = i / lengthSegs;
      const t = u * 2 - 1; // -1 (left stern) .. +1 (right bow)
      const x = t * 2.18;
      // Sleek elongated royal barge width profile
      const profile = Math.pow(Math.max(0.0001, 1 - t * t), 0.54);
      const halfW = 0.58 * profile;
      // Deep rounded belly under the center, tapering smoothly into the upturned bow/stern
      const depth = 0.56 * Math.pow(Math.max(0.0001, 1 - t * t), 0.44);
      const topY = this.boatDeckY(t);

      for (let j = 0; j <= radialSegs; j++) {
        const v = j / radialSegs;
        const theta = v * Math.PI;
        const z = Math.cos(theta) * halfW;
        const y = topY - Math.sin(theta) * depth;
        positions.push(x, y, z);
        uvs.push(u * 2.2, v);
      }
    }

    const row = radialSegs + 1;
    for (let i = 0; i < lengthSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createRealSoundboardGeometry(): THREE.BufferGeometry {
    const lengthSegs = 48;
    const widthSegs = 14;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= lengthSegs; i++) {
      const u = i / lengthSegs;
      const t = u * 2 - 1;
      const x = t * 2.12;
      const halfW = 0.54 * Math.pow(Math.max(0.0001, 1 - t * t), 0.55);
      const baseY = this.boatDeckY(t) - 0.005;

      for (let j = 0; j <= widthSegs; j++) {
        const v = j / widthSegs;
        const vn = v * 2 - 1;
        const z = vn * halfW;
        const crown = (1 - vn * vn) * 0.022 * Math.sqrt(Math.max(0, 1 - t * t));
        positions.push(x, baseY + crown, z);
        uvs.push(u, v);
      }
    }

    const row = widthSegs + 1;
    for (let i = 0; i < lengthSegs; i++) {
      for (let j = 0; j < widthSegs; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createTaperedTubeGeometry(
    curve: THREE.Curve<THREE.Vector3>,
    tubularSegments: number,
    radialSegments: number,
    radiusFn: (u: number) => number
  ): THREE.BufferGeometry {
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= tubularSegments; i++) {
      const u = i / tubularSegments;
      const P = curve.getPointAt(u);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const r = radiusFn(u);

      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const sin = Math.sin(v);
        const cos = -Math.cos(v);
        positions.push(
          P.x + r * (cos * N.x + sin * B.x),
          P.y + r * (cos * N.y + sin * B.y),
          P.z + r * (cos * N.z + sin * B.z)
        );
      }
    }

    const row = radialSegments + 1;
    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Sculpted horizontal Bo-leaf finial (Nyaung-ywet) matching the gilded curved leaf
   * at the tip of the reference saung's swan neck.
   */
  private createRealBoLeafFinial(goldMat: THREE.Material): THREE.Group {
    const group = new THREE.Group();

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.bezierCurveTo(0.16, 0.04, 0.22, 0.22, 0.11, 0.42);
    leafShape.bezierCurveTo(0.05, 0.52, 0.01, 0.62, -0.05, 0.72);
    leafShape.bezierCurveTo(-0.04, 0.58, -0.08, 0.44, -0.15, 0.32);
    leafShape.bezierCurveTo(-0.2, 0.18, -0.15, 0.04, 0, 0);

    const extrudeGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 4,
    });
    extrudeGeo.translate(0, 0, -0.0275);

    const leafMesh = new THREE.Mesh(extrudeGeo, goldMat);
    leafMesh.castShadow = true;
    group.add(leafMesh);

    return group;
  }

  private createDeformableStringGeometry(
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number
  ): THREE.BufferGeometry {
    const vertexCount = (STRING_SEGMENTS + 1) * (RADIAL_SEGMENTS + 1);
    const positions = new Float32Array(vertexCount * 3);
    const indices: number[] = [];

    const row = RADIAL_SEGMENTS + 1;
    for (let i = 0; i < STRING_SEGMENTS; i++) {
      for (let j = 0; j < RADIAL_SEGMENTS; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.userData = { radius };

    this.updateStringVertices(geo, start, end, radius, 0, 0, 0, 0);
    return geo;
  }

  private updateStringVertices(
    geo: THREE.BufferGeometry,
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    amplitude: number,
    phase: number,
    stopRatio: number,
    bendAmount: number
  ): void {
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;

    this.tmpNormal.subVectors(end, start).normalize();
    this.tmpBinormal.crossVectors(this.tmpNormal, new THREE.Vector3(0, 0, 1));
    if (this.tmpBinormal.lengthSq() < 0.001) {
      this.tmpBinormal.set(1, 0, 0);
    } else {
      this.tmpBinormal.normalize();
    }
    this.tmpSide.crossVectors(this.tmpBinormal, this.tmpNormal).normalize();

    let ptr = 0;
    for (let i = 0; i <= STRING_SEGMENTS; i++) {
      const u = i / STRING_SEGMENTS;
      this.tmpPos.lerpVectors(start, end, u);

      let vib = 0;
      if (amplitude > 0.0004) {
        if (stopRatio > 0.1) {
          if (u <= stopRatio) {
            const su = u / stopRatio;
            vib =
              amplitude *
              (Math.sin(Math.PI * su) * Math.cos(phase) +
                0.32 * Math.sin(2 * Math.PI * su) * Math.cos(phase * 2.02));
          } else {
            vib =
              amplitude *
              0.08 *
              Math.sin(Math.PI * ((u - stopRatio) / (1 - stopRatio))) *
              Math.cos(phase * 3);
          }
        } else {
          vib =
            amplitude *
            (Math.sin(Math.PI * u) * Math.cos(phase) +
              0.35 * Math.sin(2 * Math.PI * u) * Math.cos(phase * 2.01));
        }
      }

      let bendOffset = 0;
      if (bendAmount > 0.001) {
        const apex = stopRatio > 0.1 ? stopRatio : 0.78;
        const tri = u <= apex ? u / apex : (1 - u) / (1 - apex);
        bendOffset = bendAmount * tri;
      }

      const cx = this.tmpPos.x + this.tmpBinormal.x * (vib * 0.55 + bendOffset * 0.72);
      const cy = this.tmpPos.y + this.tmpBinormal.y * (vib * 0.55 + bendOffset * 0.72);
      const cz = this.tmpPos.z + this.tmpSide.z * vib + bendOffset * 0.5;

      for (let j = 0; j <= RADIAL_SEGMENTS; j++) {
        const angle = (j / RADIAL_SEGMENTS) * Math.PI * 2;
        const cosA = Math.cos(angle) * radius;
        const sinA = Math.sin(angle) * radius;
        arr[ptr++] = cx + this.tmpBinormal.x * cosA + this.tmpSide.x * sinA;
        arr[ptr++] = cy + this.tmpBinormal.y * cosA + this.tmpSide.y * sinA;
        arr[ptr++] = cz + this.tmpBinormal.z * cosA + this.tmpSide.z * sinA;
      }
    }

    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
  }

  private buildHandIndicators(): void {
    const ringGeo = new THREE.TorusGeometry(0.11, 0.018, 12, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd275,
      transparent: true,
      opacity: 0,
    });
    this.rightHandRing = new THREE.Mesh(ringGeo, ringMat);
    this.rightHandGroup.add(this.rightHandRing);

    this.rightHandGlow = new THREE.PointLight(0xffbe55, 0, 2.2);
    this.rightHandGroup.add(this.rightHandGlow);
    this.harpGroup.add(this.rightHandGroup);

    const pinchGeo = new THREE.SphereGeometry(0.065, 16, 16);
    const pinchMat = new THREE.MeshBasicMaterial({
      color: 0xff5a5f,
      transparent: true,
      opacity: 0,
    });
    this.leftHandPinch = new THREE.Mesh(pinchGeo, pinchMat);
    this.leftHandGroup.add(this.leftHandPinch);

    const haloGeo = new THREE.TorusGeometry(0.125, 0.014, 10, 32);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xff8a80,
      transparent: true,
      opacity: 0,
    });
    this.leftHandHalo = new THREE.Mesh(haloGeo, haloMat);
    this.leftHandGroup.add(this.leftHandHalo);
    this.harpGroup.add(this.leftHandGroup);
  }

  private bindPointerEvents(): void {
    const dom = this.renderer.domElement;

    const hitTestString = (clientX: number, clientY: number): number => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
      if (hits.length > 0) {
        return hits[0].object.userData.stringIndex as number;
      }
      return -1;
    };

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const idx = hitTestString(e.clientX, e.clientY);
      if (idx !== -1) {
        this.isStrumming = true;
        this.lastStrummedIdx = idx;
        this.controls.enabled = false;
        this.onStringPointerPluck?.(idx);
      }
    });

    dom.addEventListener('pointermove', (e) => {
      const idx = hitTestString(e.clientX, e.clientY);
      dom.style.cursor = idx !== -1 ? 'pointer' : 'grab';
      if (this.isStrumming && idx !== -1 && idx !== this.lastStrummedIdx) {
        this.lastStrummedIdx = idx;
        this.onStringPointerPluck?.(idx);
      }
    });

    window.addEventListener('pointerup', () => {
      if (this.isStrumming) {
        this.isStrumming = false;
        this.lastStrummedIdx = -1;
        this.controls.enabled = true;
      }
    });
  }

  public updateModeColors(specs: SaungStringSpec[], retunedIndices: number[] = []): void {
    for (let i = 0; i < this.strings.length; i++) {
      const s = this.strings[i];
      const spec = specs[i];
      s.baseColor.set(
        spec.isTonic ? 0xf6cf74 : spec.register === 'bass' ? 0xdcb878 : 0xe9d2a2
      );
      s.material.color.copy(s.baseColor);
      s.material.emissive.copy(s.baseColor);
      s.material.emissiveIntensity = spec.isTonic ? 0.16 : 0.06;

      if (retunedIndices.includes(i)) {
        s.tasselVel += (Math.random() > 0.5 ? 1 : -1) * 0.42;
        s.amplitude = Math.max(s.amplitude, 0.024);
      }
    }
  }

  public triggerPluck(params: {
    stringIndex: number;
    stopSemitones: number;
    isBend: boolean;
    finger: 'Thumb' | 'Index';
  }): void {
    const s = this.strings[params.stringIndex];
    if (!s) return;

    const bassScale = 1.0 - (params.stringIndex / 16) * 0.42;
    s.amplitude = 0.068 * bassScale;
    s.phase = 0;
    s.tasselVel = Math.max(
      -0.65,
      Math.min(0.65, s.tasselVel + (params.finger === 'Thumb' ? 1 : -1) * (0.18 + bassScale * 0.14))
    );

    if (params.stopSemitones > 0 || params.isBend) {
      s.stopRatio = params.stopSemitones >= 2 ? 0.72 : 0.8;
      s.bendAmount = params.isBend ? 0.13 : params.stopSemitones >= 2 ? 0.095 : 0.06;
      s.stopFlash = 1.0;

      this.leftHandTarget.lerpVectors(s.start, s.end, s.stopRatio);
      this.leftHandActive = 1.0;
    } else {
      s.stopRatio = 0;
      s.bendAmount = this.globalBendActive ? 0.1 : 0;
    }

    const pluckU = params.finger === 'Thumb' ? 0.28 : 0.36;
    this.rightHandTarget.lerpVectors(s.start, s.end, pluckU);
    this.rightHandTarget.z += 0.07;
    this.rightHandActive = 1.0;
    (this.rightHandRing.material as THREE.MeshBasicMaterial).color.set(
      params.finger === 'Thumb' ? 0xffb347 : 0xfff0b3
    );

    this.spawnSoundRipple(s.start, params.stopSemitones > 0 ? 0xff7066 : 0xf4ca64);
    this.spawnPluckSparks(this.rightHandTarget, params.stopSemitones > 0 ? 0xff7a70 : 0xffdc80);
  }

  public setGlobalBend(active: boolean): void {
    this.globalBendActive = active;
    if (active) {
      let loudest: StringVisual | null = null;
      for (const s of this.strings) {
        if (s.amplitude > 0.008) {
          s.bendAmount = Math.max(s.bendAmount, 0.11);
          if (!loudest || s.amplitude > loudest.amplitude) loudest = s;
        }
      }
      if (loudest) {
        this.leftHandTarget.lerpVectors(loudest.start, loudest.end, 0.78);
        this.leftHandActive = 1.0;
      }
    }
  }

  public setGlobalVibrato(active: boolean): void {
    this.globalVibratoActive = active;
  }

  public dampAll(): void {
    for (const s of this.strings) {
      s.amplitude *= 0.12;
      s.bendAmount = 0;
      s.stopRatio = 0;
    }
    this.leftHandActive = 0.45;
  }

  private getPresetConfig(
    preset: CameraPreset,
    width: number,
    height: number
  ): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const compact = width < 760;
    const base = (compact ? MOBILE_CAMERA_PRESETS : CAMERA_PRESETS)[preset];
    const aspect = width / Math.max(height, 1);
    const pos = base.pos.clone();
    // On narrow portrait screens, gently pull back Z so the full harp stays framed edge-to-edge
    if (compact && aspect < 1.25) {
      const pull = Math.min(1.38, 1.25 / Math.max(aspect, 0.72));
      pos.z *= pull;
    }
    return { pos, target: base.target.clone() };
  }

  private measureCanvasSize(): { width: number; height: number } {
    const el = this.renderer.domElement;
    const width = Math.max(el.clientWidth || this.container.clientWidth, 280);
    const height = Math.max(el.clientHeight || this.container.clientHeight, 240);
    return { width, height };
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.currentPreset = preset;
    const { width, height } = this.measureCanvasSize();
    const cfg = this.getPresetConfig(preset, width, height);
    this.camGoalPos.copy(cfg.pos);
    this.camGoalTarget.copy(cfg.target);
    this.camLerpActive = true;
  }

  private spawnSoundRipple(origin: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.RingGeometry(0.03, 0.055, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(origin.x, origin.y + 0.012, origin.z);
    this.harpGroup.add(mesh);
    this.ripples.push({ mesh, material: mat, age: 0, maxAge: 0.85 });
  }

  private spawnPluckSparks(origin: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.SphereGeometry(0.015, 6, 6);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      this.harpGroup.add(mesh);
      this.sparks.push({
        mesh,
        material: mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.85,
          0.32 + Math.random() * 0.55,
          (Math.random() - 0.3) * 0.75
        ),
        age: 0,
        maxAge: 0.36 + Math.random() * 0.18,
      });
    }
  }

  private handleResize(): void {
    const { width, height } = this.measureCanvasSize();
    const wasCompact = this.isCompactLayout;
    this.isCompactLayout = width < 760;

    this.camera.fov = this.isCompactLayout ? 39 : 36;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);

    if (wasCompact !== this.isCompactLayout) {
      const cfg = this.getPresetConfig(this.currentPreset, width, height);
      this.camera.position.copy(cfg.pos);
      this.controls.target.copy(cfg.target);
      this.controls.update();
    }
  }

  private animate = (): void => {
    this.animFrameId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (this.camLerpActive) {
      const alpha = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(this.camGoalPos, alpha);
      this.controls.target.lerp(this.camGoalTarget, alpha);
      if (this.camera.position.distanceTo(this.camGoalPos) < 0.015) {
        this.camLerpActive = false;
      }
    }

    this.controls.update();

    for (const s of this.strings) {
      const radius = s.geometry.userData.radius as number;

      // Subtle, restrained pendulum sway on cascading crimson cords & filigree bells
      const spring = -10.5 * s.tasselAngle;
      const damp = -5.4 * s.tasselVel;
      const ambientBreeze = Math.sin(elapsed * 0.95 + s.index * 0.45) * 0.018;
      s.tasselVel += (spring + damp + ambientBreeze) * dt;
      s.tasselAngle = Math.max(-0.08, Math.min(0.08, s.tasselAngle + s.tasselVel * dt));
      s.tasselGroup.rotation.z = s.tasselBaseTilt + s.tasselAngle * 0.28;
      s.tasselGroup.rotation.x = Math.sin(elapsed * 0.8 + s.index) * 0.007;

      let effectiveBend = s.bendAmount;
      if (this.globalVibratoActive && s.amplitude > 0.005) {
        effectiveBend += Math.sin(elapsed * 34) * 0.032;
      }
      if (!this.globalBendActive && s.stopFlash <= 0.05 && s.bendAmount > 0) {
        s.bendAmount = Math.max(0, s.bendAmount - dt * 0.35);
      }
      if (s.stopFlash > 0) {
        s.stopFlash = Math.max(0, s.stopFlash - dt * 1.25);
        if (s.stopFlash === 0 && !this.globalBendActive) {
          s.stopRatio = 0;
        }
      }

      if (s.amplitude > 0.0004 || effectiveBend > 0.0005) {
        s.phase += s.visualFreq * dt;
        s.amplitude *= Math.exp(-s.decayRate * dt);
        if (s.amplitude < 0.0004) s.amplitude = 0;

        this.updateStringVertices(
          s.geometry,
          s.start,
          s.end,
          radius,
          s.amplitude,
          s.phase,
          s.stopRatio,
          effectiveBend
        );

        const energy = Math.min(1, s.amplitude / 0.052);
        const activeTint = s.stopRatio > 0 || effectiveBend > 0.04 ? 0xff7866 : 0xffe48c;
        s.material.emissive.setHex(activeTint);
        s.material.emissiveIntensity = 0.14 + energy * 1.4;
      } else {
        s.material.emissive.copy(s.baseColor);
        s.material.emissiveIntensity = s.baseColor.getHex() === 0xf6cf74 ? 0.16 : 0.06;
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      const p = r.age / r.maxAge;
      if (p >= 1) {
        this.harpGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.material.dispose();
        this.ripples.splice(i, 1);
      } else {
        const scale = 1 + p * 6.8;
        r.mesh.scale.set(scale, scale, 1);
        r.material.opacity = 0.65 * Math.pow(1 - p, 1.8);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      const p = sp.age / sp.maxAge;
      if (p >= 1) {
        this.harpGroup.remove(sp.mesh);
        sp.material.dispose();
        this.sparks.splice(i, 1);
      } else {
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.vel.y -= 1.4 * dt;
        sp.material.opacity = (1 - p) * 0.9;
        sp.mesh.scale.setScalar(1 - p * 0.6);
      }
    }

    this.rightHandCurrent.lerp(this.rightHandTarget, 1 - Math.exp(-16 * dt));
    this.rightHandGroup.position.copy(this.rightHandCurrent);
    if (this.rightHandActive > 0) {
      this.rightHandActive = Math.max(0, this.rightHandActive - dt * 2.2);
      const scale = 0.75 + (1 - this.rightHandActive) * 0.8;
      this.rightHandRing.scale.setScalar(scale);
      (this.rightHandRing.material as THREE.MeshBasicMaterial).opacity = this.rightHandActive * 0.85;
      this.rightHandGlow.intensity = this.rightHandActive * 2.2;
    }

    this.leftHandCurrent.lerp(this.leftHandTarget, 1 - Math.exp(-18 * dt));
    this.leftHandGroup.position.copy(this.leftHandCurrent);
    if (this.leftHandActive > 0 || this.globalBendActive) {
      if (!this.globalBendActive) {
        this.leftHandActive = Math.max(0, this.leftHandActive - dt * 1.4);
      }
      const vis = Math.max(this.leftHandActive, this.globalBendActive ? 0.85 : 0);
      (this.leftHandPinch.material as THREE.MeshBasicMaterial).opacity = vis * 0.92;
      (this.leftHandHalo.material as THREE.MeshBasicMaterial).opacity = vis * 0.65;
      this.leftHandHalo.scale.setScalar(0.85 + Math.sin(elapsed * 12) * 0.12);
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
