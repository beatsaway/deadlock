/**
 * The DEADLOCK table: a flat walnut board on an oak desk, warm lamp, paneled
 * room and one RGNM actor. The board begins upright in local coordinates and
 * is laid flat on the table as a single transformed group.
 *
 * Three.js r188 is loaded from jsDelivr via the import map in index.html.
 * This module knows how to draw the board and animate pins; all game rules
 * live in mastermind-core.js.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { COLORS } from './mastermind-core.js';

const PIN_X = [-2.00, -1.50, -1.00, -0.50, 0.00];
const FEEDBACK_X = [0.68, 0.89, 1.10, 1.31, 1.52];
const VAULT_X = [-1.32, -0.66, 0.00, 0.66, 1.32];
const ROW_TOP = 2.76;
const ROW_SPACING = 0.64;
const VAULT_Y = 3.83;
const BOARD_CY = 0.45;
const BOARD_FIT_WIDTH = 5.55;
const BOARD_FIT_HEIGHT = 8.55;
const AVATAR_FEET_Y = -6.18;
const AVATAR_TOP_Y = -1.2;
const FLOOR_Y = -6.2;
const TABLE_WIDTH = 19.5;
const TABLE_DEPTH = 9.8;
const TABLE_CENTER_Z = -0.7;
const TABLE_TOP_Y = -3.62;
const TABLE_THICKNESS = 0.66;
// One persistent front-facing game composition: upright white board on the
// left, Vex standing beside it on the right, on the same charcoal stage.
const PLAY_BOARD_Y = -2.72;
const PLAY_BOARD_Z = -5.9;
const PLAY_LOOK_Z = -6.05;
const PLAY_VEX_TOP_Y = -1.25;
const PLAY_VEX_Z = -6.3;
const PLAY_VEX_FACTOR = 1.45;
const PLAY_VEX_FACTOR_NARROW = 1.0;
const PLAY_VEX_CROP = 0.62;
const PLAY_VEX_CROP_NARROW = 0.85;
const AVATAR_BASE_HEIGHT = 5.015;
const AVATAR_BASE_WIDTH = 1.779;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

function makeRowGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const horizontal = ctx.createLinearGradient(0, 0, 512, 0);
  horizontal.addColorStop(0, 'rgba(255,255,255,0)');
  horizontal.addColorStop(0.16, 'rgba(255,255,255,.9)');
  horizontal.addColorStop(0.84, 'rgba(255,255,255,.9)');
  horizontal.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = horizontal;
  ctx.fillRect(0, 0, 512, 64);
  ctx.globalCompositeOperation = 'destination-in';
  const vertical = ctx.createLinearGradient(0, 0, 0, 64);
  vertical.addColorStop(0, 'rgba(0,0,0,0)');
  vertical.addColorStop(0.3, 'rgba(0,0,0,1)');
  vertical.addColorStop(0.7, 'rgba(0,0,0,1)');
  vertical.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, 512, 64);
  ctx.globalCompositeOperation = 'source-over';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Tiny procedural surface textures. They are painted once on a canvas at
 * runtime instead of shipping large image files — all the visual weight is in
 * the lighting, depth and tiny details like seams, rivets and brushed streaks.
 */
function makeSteelPanelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(0xb4ea);
  const base = ctx.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, '#1a2835');
  base.addColorStop(0.48, '#14212c');
  base.addColorStop(1, '#091119');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Soft cloudy patina so the steel isn't a flat colour.
  for (let i = 0; i < 42; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 24 + rand() * 100;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.035 + rand() * 0.06;
    g.addColorStop(0, rand() > 0.46 ? `rgba(110,170,200,${a})` : `rgba(0,0,0,${a * 1.2})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Hair-thin brushed streaks.
  for (let i = 0; i < 520; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const w = 18 + rand() * 170;
    ctx.fillStyle = rand() > 0.52
      ? `rgba(162,206,228,${0.014 + rand() * 0.028})`
      : `rgba(0,0,0,${0.035 + rand() * 0.06})`;
    ctx.fillRect(x, y, w, 1);
  }

  // Horizontal sheet seams and a few staggered upright seams.
  for (const y of [0, 170, 342, 512]) {
    ctx.fillStyle = 'rgba(1,5,9,.78)';
    ctx.fillRect(0, y, 512, 2);
    ctx.fillStyle = 'rgba(166,210,232,.10)';
    ctx.fillRect(0, y + 2, 512, 1);
  }
  for (const [x, y0, y1] of [[170, 0, 170], [342, 0, 170], [256, 170, 342], [86, 170, 342], [426, 170, 342], [170, 342, 512], [342, 342, 512]]) {
    ctx.fillStyle = 'rgba(1,5,9,.72)';
    ctx.fillRect(x, y0, 2, y1 - y0);
    ctx.fillStyle = 'rgba(166,210,232,.08)';
    ctx.fillRect(x + 2, y0, 1, y1 - y0);
  }

  // Small rivet heads along the horizontal seams.
  for (const y of [9, 160, 182, 332, 354, 503]) {
    for (let x = 26; x < 512; x += 84) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,.58)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 0.6, y - 0.6, 0.95, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(178,214,233,.26)';
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeSteelFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(0xf100a);
  const base = ctx.createLinearGradient(0, 0, 512, 512);
  base.addColorStop(0, '#111e29');
  base.addColorStop(0.58, '#0a131b');
  base.addColorStop(1, '#060b11');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Deck plate seams.
  for (const p of [0, 256, 512]) {
    ctx.fillStyle = 'rgba(0,3,6,.86)';
    ctx.fillRect(0, p, 512, 3);
    ctx.fillRect(p, 0, 3, 512);
    ctx.fillStyle = 'rgba(132,182,205,.12)';
    ctx.fillRect(0, p + 3, 512, 1);
    ctx.fillRect(p + 3, 0, 1, 512);
  }
  // Worn diamond tread, very low contrast — only a hint of texture.
  for (let y = 16; y < 512; y += 23) {
    const offset = (Math.floor(y / 23) % 2) ? 12 : 0;
    for (let x = 12 + offset; x < 512; x += 25) {
      ctx.fillStyle = 'rgba(142,190,213,.055)';
      ctx.beginPath();
      ctx.ellipse(x, y, 2.7, 1.0, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.24)';
      ctx.beginPath();
      ctx.ellipse(x + 1.1, y + 1.2, 2.7, 1.0, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Scuff clouds and a couple of warm coolant stains.
  for (let i = 0; i < 22; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 72;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = i % 7 === 0;
    g.addColorStop(0, warm ? 'rgba(255,162,76,.05)' : `rgba(116,176,200,${0.03 + rand() * 0.04})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeRadialGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.34, 'rgba(255,255,255,.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Procedural wood grain, baked once. Keeps the whole scene self-contained. */
function makeWoodTextures({ width, height, seed, base, light, dark, horizontal = false, planks = 0 }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(seed);
  const along = horizontal ? width : height;
  const across = horizontal ? height : width;
  const at = (a, b) => (horizontal ? [a, b] : [b, a]);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  if (planks > 0) {
    for (let i = 0; i < planks; i++) {
      const y = i * (across / planks);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,216,160,.045)' : 'rgba(0,0,0,.06)';
      ctx.fillRect(0, y, width, across / planks);
      ctx.fillStyle = 'rgba(14,7,3,.32)';
      ctx.fillRect(0, y, width, 1.1);
      ctx.fillStyle = 'rgba(255,214,160,.055)';
      ctx.fillRect(0, y + 1.4, width, 0.8);
    }
  }

  // Broad, low-contrast ribbons give the grain depth instead of a flat brown fill.
  for (let i = 0; i < 30; i++) {
    const start = rand() * across - across * 0.2;
    const span = (0.06 + rand() * 0.25) * across;
    const first = at(0, start);
    const last = at(along, start + span);
    const grad = ctx.createLinearGradient(first[0], first[1], last[0], last[1]);
    const useLight = rand() > 0.48;
    grad.addColorStop(0, `rgba(${useLight ? light : dark},0)`);
    grad.addColorStop(0.5, `rgba(${useLight ? light : dark},${(0.035 + rand() * 0.08).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${useLight ? light : dark},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Fine, wandering fibre lines running with the grain.
  ctx.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const offset = rand() * across;
    const drift = (rand() - 0.5) * across * 0.08;
    const frequency = 1.4 + rand() * 4.8;
    const phase = rand() * Math.PI * 2;
    const wobble = 1.2 + rand() * 7 * (across / 512);
    ctx.beginPath();
    for (let step = 0; step <= along; step += Math.max(6, along / 160)) {
      const t = step / along;
      const b = offset + drift * t
        + Math.sin(t * Math.PI * 2 * frequency + phase) * wobble
        + Math.sin(t * Math.PI * 2 * frequency * 2.3 + phase * 1.7) * wobble * 0.3;
      const [x, y] = at(step, b);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const lightLine = rand() > 0.6;
    ctx.strokeStyle = `rgba(${lightLine ? light : dark},${(0.045 + rand() * 0.15).toFixed(3)})`;
    ctx.lineWidth = 0.45 + rand() * 1.55;
    ctx.stroke();
  }

  // A couple of quiet knots.
  for (let i = 0; i < 3; i++) {
    const a = along * (0.12 + rand() * 0.76);
    const b = across * (0.12 + rand() * 0.76);
    const [cx, cy] = at(a, b);
    for (let ring = 1; ring <= 5; ring++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, ring * 8 + rand() * 3, ring * 4.2 + rand() * 2, rand() * 0.3 - 0.15, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${dark},${0.06 + (6 - ring) * 0.022})`;
      ctx.lineWidth = 0.8 + rand();
      ctx.stroke();
    }
  }

  // Tiny pores.
  for (let i = 0; i < 420; i++) {
    const a = rand() * along;
    const b = rand() * across;
    const len = 2 + rand() * 11;
    const [x, y] = at(a, b);
    const [x2, y2] = at(a + len, b + (rand() - 0.5) * 0.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = `rgba(${dark},${0.035 + rand() * 0.08})`;
    ctx.lineWidth = 0.5 + rand() * 0.8;
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(canvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  for (const texture of [map, bumpMap]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return { map, bumpMap };
}

class TweenSet {
  constructor() { this.items = []; }
  add({ delay = 0, duration = 400, update, done, ease = easeOutCubic }) {
    this.items.push({ delay, duration, update, done, ease, elapsed: 0 });
  }
  update(dtMs) {
    const active = [];
    for (const item of this.items) {
      item.elapsed += dtMs;
      if (item.elapsed < item.delay) {
        active.push(item);
        continue;
      }
      const raw = Math.min(1, (item.elapsed - item.delay) / Math.max(1, item.duration));
      item.update(item.ease(raw), raw);
      if (raw >= 1) item.done?.();
      else active.push(item);
    }
    this.items = active;
  }
  clear() { this.items = []; }
}

export class BoardScene {
  constructor(canvas, { onSlotClick, onSlotHover, onFeedbackHover } = {}) {
    this.canvas = canvas;
    this.onSlotClick = onSlotClick;
    this.onSlotHover = onSlotHover;
    this.onFeedbackHover = onFeedbackHover;
    this.hoverTargetFor = (rowIndex, colIndex) => colIndex;
    this.hoverSlot = null;
    this.stage = canvas.parentElement;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x061019);
    this.scene.fog = new THREE.FogExp2(0x07141e, 0.022);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.target = new THREE.Vector3(-0.1, -1.9, 0.0);
    this.cameraTarget = this.target.clone();
    this.defaultPolar = 0.98;
    this.shot = 'play';
    this._shotTween = null;
    this.camera.position.set(this.target.x, this.target.y + 10.5, this.target.z + 14);
    this.fitDistance = 18;
    this.hasFramed = false;
    this.userOrbited = false;
    this.lastFrame = performance.now();
    this.tweens = new TweenSet();
    this.slotHits = [];
    this.feedbackHits = [];
    this.slotEditable = () => false;
    this.rowData = [];
    this.pinColors = Array.from({ length: 10 }, () => new Array(5).fill(-1));
    this.feedbackColors = Array.from({ length: 10 }, () => new Array(5).fill(-1));
    this.vaultColors = new Array(5).fill(-1);
    this.activeRow = -1;
    this.confetti = [];
    this.confettiGroup = new THREE.Group();
    this.scene.add(this.confettiGroup);
    this.time = 0;
    this.pointer = { down: false, dragging: false, id: null, x: 0, y: 0, button: 0 };
    this._disposed = false;

    this._makeMaterials();
    this._makeEnvironment();
    this._makeLights();
    this._buildBoard();
    this._buildTableScene();
    this._buildStageAtmosphere();
    this._buildAmbient();

    // One front-facing composition with Vex always in frame. Orbit is limited
    // to a small turn/tilt around the board-plus-Vex view.
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.45;
    this.controls.zoomSpeed = 0.55;
    this.controls.minPolarAngle = Math.PI / 2 - 0.30;
    this.controls.maxPolarAngle = Math.PI / 2 + 0.18;
    this.controls.minAzimuthAngle = -0.36;
    this.controls.maxAzimuthAngle = 0.36;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 20.0;
    this.controls.enabled = true;
    this.controls.addEventListener('start', () => this.canvas.classList.add('is-dragging'));
    this.controls.addEventListener('end', () => this.canvas.classList.remove('is-dragging'));
    this._wirePointer();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stage);
    this.resize();
    this.setShot('play', { immediate: true });
    this._setupPost();
    this._animate = this._animate.bind(this);
    this._raf = requestAnimationFrame(this._animate);
  }

  // -----------------------------------------------------------------------
  // Materials and environment
  // -----------------------------------------------------------------------

  _makeMaterials() {
    const boardWood = makeWoodTextures({
      width: 512, height: 1024, seed: 4127, horizontal: false,
      base: '#6f452a', light: '214,160,102', dark: '38,20,10',
    });
    const tableWood = makeWoodTextures({
      width: 1024, height: 512, seed: 9203, horizontal: true, planks: 5,
      base: '#2b1a11', light: '168,113,70', dark: '10,5,2',
    });
    for (const texture of [boardWood.map, boardWood.bumpMap, tableWood.map, tableWood.bumpMap]) {
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    boardWood.map.repeat.set(1, 1);
    boardWood.bumpMap.repeat.set(1, 1);
    tableWood.map.repeat.set(1.55, 1.7);
    tableWood.bumpMap.repeat.copy(tableWood.map.repeat);
    const wallSteel = makeSteelPanelTexture();
    wallSteel.repeat.set(2.3, 1.6);
    wallSteel.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const floorSteel = makeSteelFloorTexture();
    floorSteel.repeat.set(4.6, 3.2);
    floorSteel.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.radialGlow = makeRadialGlowTexture();
    this.materials = {
      slab: new THREE.MeshPhysicalMaterial({
        map: boardWood.map, bumpMap: boardWood.bumpMap, bumpScale: 0.028,
        color: 0xffffff, roughness: 0.36, metalness: 0.03,
        clearcoat: 0.38, clearcoatRoughness: 0.32,
        emissive: 0x1a0d05, emissiveIntensity: 0.35,
      }),
      // Clean paper-white acrylic with a little clearcoat so light and the
      // environment catch its bevel, without any wood grain.
      whiteBoard: new THREE.MeshPhysicalMaterial({
        color: 0xeef1ef, roughness: 0.36, metalness: 0.02,
        clearcoat: 0.58, clearcoatRoughness: 0.24,
        emissive: 0x10161a, emissiveIntensity: 0.16,
        envMapIntensity: 0.72,
      }),
      table: new THREE.MeshStandardMaterial({
        map: tableWood.map, bumpMap: tableWood.bumpMap, bumpScale: 0.045,
        color: 0xffffff, roughness: 0.58, metalness: 0.02,
      }),
      tableEdge: new THREE.MeshStandardMaterial({ color: 0x20120b, roughness: 0.62, metalness: 0.03 }),
      socket: new THREE.MeshStandardMaterial({ color: 0x080503, metalness: 0.42, roughness: 0.44 }),
      brass: new THREE.MeshStandardMaterial({ color: 0x9a6c3a, metalness: 0.82, roughness: 0.32 }),
      shade: new THREE.MeshStandardMaterial({
        color: 0x6f4c29, metalness: 0.55, roughness: 0.38,
        emissive: 0xff9a45, emissiveIntensity: 0.55, side: THREE.DoubleSide,
      }),
      bulb: new THREE.MeshBasicMaterial({ color: 0xffdba4, toneMapped: false }),
      mug: new THREE.MeshPhysicalMaterial({ color: 0x8c7d68, roughness: 0.32, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
      coaster: new THREE.MeshStandardMaterial({ color: 0x271d16, roughness: 0.86, metalness: 0 }),
      wall: new THREE.MeshStandardMaterial({
        map: wallSteel, color: 0xffffff, roughness: 0.72, metalness: 0.38,
        envMapIntensity: 0.5,
      }),
      wallTrim: new THREE.MeshStandardMaterial({
        color: 0x1c2b36, roughness: 0.34, metalness: 0.74, envMapIntensity: 0.9,
      }),
      floor: new THREE.MeshStandardMaterial({
        map: floorSteel, color: 0xffffff, roughness: 0.46, metalness: 0.56,
        envMapIntensity: 0.8,
      }),
    };
    this.glowTexture = makeRowGlowTexture();
    this.colorMats = COLORS.map((color) => new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color.hex),
      roughness: 0.25,
      metalness: 0.1,
      clearcoat: 0.92,
      clearcoatRoughness: 0.13,
      emissive: new THREE.Color(color.hex),
      emissiveIntensity: 0.12,
    }));
    this.feedbackMats = {
      black: new THREE.MeshPhysicalMaterial({ color: 0x08090b, roughness: 0.13, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
      white: new THREE.MeshPhysicalMaterial({ color: 0xfff4df, roughness: 0.26, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.16, emissive: 0x4a3720, emissiveIntensity: 0.32 }),
    };
    this.geometry = {
      stem: new THREE.CylinderGeometry(0.155, 0.168, 0.26, 24),
      head: new THREE.SphereGeometry(0.171, 28, 18),
      socket: new THREE.CylinderGeometry(0.165, 0.165, 0.045, 28),
      well: new THREE.CylinderGeometry(0.058, 0.058, 0.022, 20),
      feedback: new THREE.SphereGeometry(0.071, 20, 14),
    };
    this.geometry.stem.rotateX(Math.PI / 2);
    this.geometry.socket.rotateX(Math.PI / 2);
    this.geometry.well.rotateX(Math.PI / 2);
  }

  _makeEnvironment() {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 384;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, 384);
    bg.addColorStop(0, '#071019');
    bg.addColorStop(0.32, '#1c3446');
    bg.addColorStop(0.54, '#0c1a25');
    bg.addColorStop(1, '#03070b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 768, 384);
    const glow = (x, y, radius, color) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    glow(116, 118, 250, 'rgba(255,163,62,.92)');
    glow(552, 142, 240, 'rgba(68,172,210,.57)');
    glow(352, 66, 94, 'rgba(230,247,255,.96)');
    glow(700, 96, 120, 'rgba(146,222,250,.7)');
    glow(718, 290, 230, 'rgba(42,102,133,.32)');
    glow(420, 260, 200, 'rgba(8,19,29,.45)');
    const texture = new THREE.CanvasTexture(c);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromEquirectangular(texture);
    this.scene.environment = this.envRT.texture;
    texture.dispose();
    pmrem.dispose();
  }

  _makeLights() {
    this.scene.add(new THREE.HemisphereLight(0xffd6ad, 0x1f130c, 0.2));
    // Neutral/cool fill that only appears with the white game board, to keep
    // it reading as paper-white instead of amber under the room key.
    this.playLight = new THREE.HemisphereLight(0xedf3ff, 0x191c20, 0.32);
    this.playLight.visible = false;
    this.scene.add(this.playLight);
    this.keyLight = new THREE.DirectionalLight(0xffd5a4, 1.45);
    this.keyLight.position.set(-3.8, 6.1, 8.3);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -6;
    this.keyLight.shadow.camera.right = 7;
    this.keyLight.shadow.camera.top = 6.5;
    this.keyLight.shadow.camera.bottom = -6;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 26;
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    const fill = new THREE.PointLight(0x7fd6ca, 5, 18, 2);
    fill.position.set(5.5, 1.8, 4.8);
    this.scene.add(fill);
    const rim = new THREE.PointLight(0xff9e60, 5, 14, 2);
    rim.position.set(-4.8, -0.6, 1.0);
    this.scene.add(rim);
    const top = new THREE.SpotLight(0xffd2a1, 20, 24, 0.6, 0.7, 1.4);
    top.position.set(0.2, 7.2, 6.0);
    top.target.position.set(0, 0.4, 0);
    this.scene.add(top.target);
    this.scene.add(top);

    // Coloured practicals from the stage: a cold service-side wash and an
    // amber side light, echoing the high-contrast steel bay look.
    this.coolWash = new THREE.PointLight(0x4cb6d9, 3, 18, 2);
    this.coolWash.position.set(-4.9, -1.3, -7.7);
    this.scene.add(this.coolWash);
    this.amberWash = new THREE.PointLight(0xff9844, 3.5, 15, 2);
    this.amberWash.position.set(4.5, -2.2, -7.9);
    this.scene.add(this.amberWash);

    // Cool rim light on Vex's far shoulder; her warm key stays in front.
    this.avatarRim = new THREE.SpotLight(0x70c8e6, 10, 24, 0.56, 0.7, 1.4);
    this.scene.add(this.avatarRim);
    this.scene.add(this.avatarRim.target);
  }

  // -----------------------------------------------------------------------
  // Board construction
  // -----------------------------------------------------------------------

  _rounded(w, h, d, r, material) {
    return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), material);
  }

  _buildPin(x, y, parent, scale = 1) {
    const group = new THREE.Group();
    group.position.set(x, y, 0);
    group.scale.setScalar(scale);
    const stem = new THREE.Mesh(this.geometry.stem, this.colorMats[0]);
    stem.position.z = 0.11;
    stem.castShadow = true;
    const head = new THREE.Mesh(this.geometry.head, this.colorMats[0]);
    head.position.z = 0.22;
    head.scale.z = 0.72;
    head.castShadow = true;
    group.add(stem, head);
    group.visible = false;
    group.userData.stem = stem;
    group.userData.head = head;
    parent.add(group);
    return group;
  }

  _buildBoard() {
    this.world = new THREE.Group();
    this.scene.add(this.world);

    // One quiet rounded slab. No frame, inlays, row boxes or markers.
    const slab = this._rounded(5.12, 8.12, 0.30, 0.14, this.materials.slab);
    this.slab = slab;
    slab.position.set(0, BOARD_CY, -0.06);
    slab.receiveShadow = true;
    slab.castShadow = true;
    this.world.add(slab);

    this.rows = [];
    for (let r = 0; r < 10; r++) {
      const row = this._buildRow(r);
      this.rows.push(row);
    }
    this._buildVault();

    // The board is now an upright, front-facing panel: the same local pin
    // coordinates face the viewer, with Vex standing alongside it.
    this.world.scale.setScalar(0.80);
    this.world.rotation.set(0, 0, 0);
    this.slabCenterY = BOARD_CY;
    this.world.position.set(-1.25, PLAY_BOARD_Y - BOARD_CY * 0.80, PLAY_BOARD_Z);
    this.world.updateMatrixWorld(true);

    // A single warm ring marks the pin under the pointer. It lives in the
    // board's local space so it stays glued to the right socket.
    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.195, 0.255, 40),
      new THREE.MeshBasicMaterial({
        color: 0xd88b24, transparent: true, opacity: 0.95, side: THREE.DoubleSide,
        depthWrite: false, toneMapped: false,
      }),
    );
    this.hoverRing.position.z = 0.11;
    this.hoverRing.renderOrder = 3;
    this.hoverRing.visible = false;
    this.world.add(this.hoverRing);

    // Persistent target marker: one burnt-amber ring plus a soft halo. It
    // stays on the chosen pin until the colour is applied or the target toggles.
    this.selectMarker = new THREE.Group();
    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.19, 0.275, 44),
      new THREE.MeshBasicMaterial({ color: 0xc97918, transparent: true, opacity: 0.98, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    const selectHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.15, 0.33, 44),
      new THREE.MeshBasicMaterial({ color: 0xe8a43e, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    selectHalo.position.z = -0.002;
    this.selectMarker.add(selectRing, selectHalo);
    this.selectMarker.position.z = 0.114;
    this.selectMarker.renderOrder = 2;
    this.selectMarker.visible = false;
    this.world.add(this.selectMarker);
  }

  _buildRow(rowIndex) {
    const rowY = ROW_TOP - rowIndex * ROW_SPACING;
    const group = new THREE.Group();
    group.position.set(0, rowY, 0.13);
    this.world.add(group);

    const glowMat = new THREE.MeshBasicMaterial({
      map: this.glowTexture, color: 0xffbf63, transparent: true, opacity: 0,
      depthWrite: false, toneMapped: false,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.76, 0.58), glowMat);
    glow.position.z = -0.026;
    glow.renderOrder = 1;
    group.add(glow);

    // Invisible whole-row target: clicking anywhere on the active row opens
    // the colour window; individual slot targets sit slightly further forward.
    const rowHit = new THREE.Mesh(
      new THREE.PlaneGeometry(4.58, 0.58),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    rowHit.position.z = 0.004;
    rowHit.userData = { type: 'row', row: rowIndex, col: null };
    group.add(rowHit);
    this.slotHits.push(rowHit);

    const pins = [];
    const hits = [];
    for (let p = 0; p < 5; p++) {
      const x = PIN_X[p];
      const socket = new THREE.Mesh(this.geometry.socket, this.materials.socket);
      socket.position.set(x, 0, -0.006);
      group.add(socket);

      const pin = this._buildPin(x, 0, group);
      pins.push(pin);

      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.5, 0.38),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.position.set(x, 0, 0.13);
      hit.userData = { type: 'slot', row: rowIndex, col: p };
      group.add(hit);
      hits.push(hit);
      this.slotHits.push(hit);
    }

    const feedback = [];
    const feedbackHits = [];
    const feedbackHitGeo = new THREE.BoxGeometry(0.185, 0.30, 0.12);
    const feedbackHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    for (let f = 0; f < 5; f++) {
      const pin = new THREE.Mesh(this.geometry.feedback, this.feedbackMats.black);
      pin.position.set(FEEDBACK_X[f], 0, 0.035);
      pin.scale.set(1, 1, 0.55);
      pin.visible = false;
      group.add(pin);
      feedback.push(pin);
      const hit = new THREE.Mesh(feedbackHitGeo, feedbackHitMat);
      hit.position.set(FEEDBACK_X[f], 0, 0.06);
      hit.visible = false;
      hit.userData = { type: 'feedback', row: rowIndex, index: f, color: -1 };
      group.add(hit);
      feedbackHits.push(hit);
      this.feedbackHits.push(hit);
    }

    return { group, glow, glowMat, glowFlash: 0, glowColor: 0xffc15c, pins, hits, feedback, feedbackHits, rowY };
  }

  _buildTableScene() {
    this.setGroup = new THREE.Group();
    this.scene.add(this.setGroup);
    // The visual-novel backdrop: wall panels + floor only. The table, lamp,
    // mug and loose pins stay in setGroup and are never shown.
    this.cutsceneRoom = new THREE.Group();
    this.scene.add(this.cutsceneRoom);

    // Solid walnut/oak table: the board now lives in a room instead of a void.
    const table = new THREE.Mesh(
      new RoundedBoxGeometry(TABLE_WIDTH, TABLE_THICKNESS, TABLE_DEPTH, 5, 0.22),
      this.materials.table,
    );
    table.position.set(0, TABLE_TOP_Y - TABLE_THICKNESS / 2, TABLE_CENTER_Z);
    table.receiveShadow = true;
    this.setGroup.add(table);

    // The table now ends just behind the board, with Vex standing on the floor
    // beyond its far edge. Legs and a muted floor make that space read correctly.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 30), this.materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, -3.2);
    floor.receiveShadow = true;
    this.cutsceneRoom.add(floor);
    for (const side of [-1, 1]) {
      for (const depth of [-1, 1]) {
        const leg = this._rounded(0.36, 1.92, 0.36, 0.055, this.materials.tableEdge);
        leg.position.set(side * (TABLE_WIDTH / 2 - 0.8), TABLE_TOP_Y - TABLE_THICKNESS - 0.96, TABLE_CENTER_Z + depth * (TABLE_DEPTH / 2 - 0.75));
        leg.castShadow = true;
        this.setGroup.add(leg);
      }
    }

    // A warm, hushed back wall with shallow panel seams.
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(42, 26), this.materials.wall);
    wall.position.set(0, 2.6, -9.4);
    this.cutsceneRoom.add(wall);
    for (let i = -8; i <= 8; i++) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.052, 18, 0.065), this.materials.wallTrim);
      slit.position.set(i * 1.34, 2.7, -9.34);
      this.cutsceneRoom.add(slit);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(30, 0.16, 0.12), this.materials.wallTrim);
    rail.position.set(0, -2.45, -9.27);
    this.cutsceneRoom.add(rail);

    // Brass desk lamp on the far-left corner, spilling amber across the table.
    const lamp = new THREE.Group();
    lamp.position.set(-3.55, TABLE_TOP_Y, -1.85);
    this.setGroup.add(lamp);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.6, 0.12, 40), this.materials.brass);
    base.position.y = 0.06;
    base.castShadow = true;
    base.receiveShadow = true;
    lamp.add(base);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 2.35, 20), this.materials.brass);
    stem.position.y = 1.27;
    stem.castShadow = true;
    lamp.add(stem);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.82, 0.62, 40, 1, true),
      this.materials.shade,
    );
    shade.position.y = 2.68;
    lamp.add(shade);
    const lampRim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.024, 10, 48), this.materials.brass);
    lampRim.rotation.x = Math.PI / 2;
    lampRim.position.y = 2.37;
    lamp.add(lampRim);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 12), this.materials.bulb);
    bulb.position.y = 2.42;
    lamp.add(bulb);
    this.lampLight = new THREE.PointLight(0xffa25a, 34, 9.5, 2);
    this.lampLight.position.set(0, 2.22, 0.15);
    lamp.add(this.lampLight);

    // A matte stoneware mug on a coaster, close to our side of the table.
    const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.045, 40), this.materials.coaster);
    coaster.position.set(2.58, TABLE_TOP_Y + 0.022, 1.72);
    coaster.receiveShadow = true;
    this.setGroup.add(coaster);
    const mug = new THREE.Group();
    mug.position.set(2.58, TABLE_TOP_Y + 0.045, 1.72);
    this.setGroup.add(mug);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.33, 0.62, 36), this.materials.mug);
    cup.position.y = 0.31;
    cup.castShadow = true;
    cup.receiveShadow = true;
    mug.add(cup);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.028, 10, 36), this.materials.mug);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.62;
    mug.add(lip);
    const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.325, 0.018, 32), this.materials.socket);
    coffee.position.y = 0.612;
    mug.add(coffee);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 10, 28, Math.PI * 1.35), this.materials.mug);
    handle.position.set(0.33, 0.34, 0);
    handle.rotation.z = -0.58;
    handle.castShadow = true;
    mug.add(handle);

    // A few loose glossy pins resting on the tabletop.
    const loose = [
      { color: 1, x: 3.2, z: 0.42 },
      { color: 4, x: 3.72, z: 0.93 },
      { color: 6, x: 2.72, z: 0.98 },
    ];
    for (const piece of loose) {
      const bead = new THREE.Mesh(this.geometry.head, this.colorMats[piece.color]);
      bead.position.set(piece.x, TABLE_TOP_Y + 0.15, piece.z);
      bead.scale.set(1.05, 0.64, 1.05);
      bead.rotation.y = piece.x * 2.1;
      bead.castShadow = true;
      this.setGroup.add(bead);
    }
  }

  /** Cheap additive light pools and tiny emissive bars give the room depth
   *  without adding image files: cool steel against small amber practicals. */
  _buildStageAtmosphere() {
    if (!this.cutsceneRoom || !this.radialGlow) return;
    const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({
      map: this.radialGlow, color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const pool = (x, y, z, sx, sy, color, opacity, flat = false) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat(color, opacity));
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, 1);
      if (flat) mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 0;
      this.cutsceneRoom.add(mesh);
      return mesh;
    };

    // Wall washes: cold from the service side, amber from Vex's side.
    pool(-3.9, -2.25, -9.288, 8.0, 5.8, 0x3a91b5, 0.21);
    pool(2.75, -2.65, -9.286, 6.6, 6.8, 0xff9b45, 0.17);
    pool(-0.4, -0.45, -9.284, 7.2, 3.0, 0xb8e1f4, 0.09);
    // Low pools on the steel deck.
    pool(-3.0, FLOOR_Y + 0.022, -3.5, 9.2, 4.6, 0x349bc0, 0.20, true);
    pool(2.9, FLOOR_Y + 0.024, -3.1, 7.0, 4.0, 0xff9844, 0.16, true);

    const cool = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.055, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x4299b2, toneMapped: false }),
    );
    cool.position.set(-4.38, -1.57, -9.23);
    this.cutsceneRoom.add(cool);
    const amber = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.05, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xc4762e, toneMapped: false }),
    );
    amber.position.set(3.72, -1.72, -9.23);
    this.cutsceneRoom.add(amber);
    // Their tiny dark steel housings keep the emitters from looking pasted on.
    for (const [bar, w] of [[cool, 2.43], [amber, 1.78]]) {
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.12, 0.14, 0.08),
        this.materials.wallTrim,
      );
      housing.position.copy(bar.position);
      housing.position.z -= 0.035;
      this.cutsceneRoom.add(housing);
    }
  }

  _buildVault() {
    const group = new THREE.Group();
    group.position.set(0, VAULT_Y, 0.13);
    this.world.add(group);
    this.vaultGroup = group;

    this.vaultPins = [];
    for (let v = 0; v < 5; v++) {
      const socket = new THREE.Mesh(this.geometry.socket, this.materials.socket);
      socket.position.set(VAULT_X[v], -0.04, -0.004);
      socket.scale.setScalar(0.82);
      group.add(socket);
      const pin = this._buildPin(VAULT_X[v], -0.04, group, 0.84);
      this.vaultPins.push(pin);
    }
  }

  _buildAmbient() {
    const count = 84;
    const positions = new Float32Array(count * 3);
    this.dustSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 15;
      positions[i * 3 + 1] = -6.35 + Math.random() * 6.6;
      positions[i * 3 + 2] = -9.15 + Math.random() * 6.0;
      this.dustSpeeds[i] = 0.015 + Math.random() * 0.05;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xb7d8eb, size: 0.02, sizeAttenuation: true, transparent: true, opacity: 0.22,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  // -----------------------------------------------------------------------
  // State -> visible board
  // -----------------------------------------------------------------------

  /**
   * @param {object} state
   *   rows: array of submitted/displayed guesses {guess, score|null}
   *   draft: array of 5 (color index | null) for the editable row
   *   draftRow: integer row index for the draft row, or -1
   *   activeRow: integer row to highlight, or -1
   *   vaultColors: array of 5 color indices, or null when sealed
   */
  applyState(state) {
    this.activeRow = Number.isInteger(state.activeRow) ? state.activeRow : -1;
    this.rowData = state.rows || [];
    for (let r = 0; r < 10; r++) {
      const row = this.rows[r];
      const data = this.rowData[r];
      const colors = data ? data.guess : (state.draftRow === r ? state.draft : null);
      for (let p = 0; p < 5; p++) {
        const color = colors && colors[p] !== null && colors[p] !== undefined ? colors[p] : -1;
        this._setRowPin(r, p, color);
      }
      const feedback = data?.score || null;
      for (let f = 0; f < 5; f++) {
        let color = -1;
        if (feedback) {
          if (f < feedback.black) color = 0; // black
          else if (f < feedback.black + feedback.white) color = 1; // white
        }
        this._setFeedback(r, f, color);
      }
    }

    const vaultColors = state.vaultColors || null;
    for (let v = 0; v < 5; v++) {
      const color = vaultColors && vaultColors[v] !== null && vaultColors[v] !== undefined ? vaultColors[v] : -1;
      this._setVaultPin(v, color);
    }
    const showVault = Boolean(state.vaultColors);
    if (this.vaultGroup) this.vaultGroup.visible = showVault;

    // Progressive board: reveal only the active row and the rows already
    // completed/scored. Future rows stay hidden until the current one is scored.
    const visibleRows = this.activeRow >= 0 ? this.activeRow + 1 : this.rowData.length;
    for (let r = 0; r < this.rows.length; r++) {
      this.rows[r].group.visible = r < visibleRows;
    }
    const boardChanged = this.visibleRows !== visibleRows || this.showVault !== showVault;
    this.visibleRows = visibleRows;
    this.showVault = showVault;
    if (visibleRows >= 1) this._fitPlayBoard(visibleRows, showVault);
    if (boardChanged && this.controls) this.setShot('play', { immediate: true });
  }

  /** Fit the white game board to the rows unlocked so far: vault + row 1 at
   *  first, growing one row at a time as each scored row is completed. */
  _fitPlayBoard(visibleRows, showVault = false) {
    if (!this.slab) return;
    const top = showVault ? 4.45 : ROW_TOP + 0.95;
    const lowestRow = ROW_TOP - (visibleRows - 1) * ROW_SPACING;
    const bottom = lowestRow - 0.85;
    const height = top - bottom;
    const centerY = (top + bottom) / 2;
    if (!this.slabHeight || Math.abs(this.slabHeight - height) > 0.001) {
      this.slab.geometry.dispose();
      this.slab.geometry = new RoundedBoxGeometry(5.12, height, 0.30, 4, 0.14);
      this.slab.position.set(0, centerY, -0.06);
      this.slabHeight = height;
    }
    this.slabCenterY = centerY;
  }

  /**
   * One persistent composition: upright white board left, Vex right, both on
   * the charcoal stage. Repositions them and frames the pair as close as fits.
   */
  _layoutPlayScene() {
    if (!this.world || !this.camera) return;
    const aspect = Math.max(0.3, this.camera.aspect || 1);
    const narrow = aspect < 0.95;
    const boardScale = narrow ? 0.72 : 0.80;
    const boardX = narrow ? -0.55 : -1.25;
    this.world.scale.setScalar(boardScale);
    this.world.rotation.set(0, 0, 0);
    const slabCenter = this.slabCenterY ?? BOARD_CY;
    this.world.position.set(boardX, PLAY_BOARD_Y - slabCenter * boardScale, PLAY_BOARD_Z);
    this._placeAvatar();

    const slabHeight = this.slabHeight || 1.8;
    const boardHalfWidth = 2.56 * boardScale;
    let minX = boardX - boardHalfWidth;
    let maxX = boardX + boardHalfWidth;
    let minY = PLAY_BOARD_Y - slabHeight * boardScale * 0.5;
    let maxY = PLAY_BOARD_Y + slabHeight * boardScale * 0.5;
    if (this.avatar?.group) {
      const vex = this.avatar.group;
      const vexFactor = this.avatarPlayFactor || (narrow ? PLAY_VEX_FACTOR_NARROW : PLAY_VEX_FACTOR);
      const vexHeight = AVATAR_BASE_HEIGHT * vexFactor;
      const vexTop = vex.position.y + vexHeight;
      // Frame Vex from her head to roughly her knees: her lower legs fall
      // below the view instead of shrinking her whole body into the shot.
      const crop = narrow ? PLAY_VEX_CROP_NARROW : PLAY_VEX_CROP;
      minX = Math.min(minX, vex.position.x - (AVATAR_BASE_WIDTH * vexFactor) / 2);
      maxX = Math.max(maxX, vex.position.x + (AVATAR_BASE_WIDTH * vexFactor) / 2);
      minY = Math.min(minY, vexTop - vexHeight * crop);
      maxY = Math.max(maxY, vexTop);
    }
    const spanWidth = maxX - minX;
    const spanHeight = maxY - minY;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const widthFit = narrow ? 0.90 : 0.82;
    const heightFit = 0.80;
    const distance = Math.max(
      spanWidth / widthFit / (2 * tanHalf * aspect),
      spanHeight / heightFit / (2 * tanHalf),
    );
    if (!this._playCenter) this._playCenter = new THREE.Vector3();
    this._playCenter.set(centerX, centerY, PLAY_LOOK_Z);
    const polar = Math.PI / 2 - 0.06;
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(
      centerX,
      centerY + Math.cos(polar) * distance,
      PLAY_LOOK_Z + Math.sin(polar) * distance,
    );
    this.camera.lookAt(this._playCenter);
    this.camera.updateMatrixWorld(true);
    if (this.controls) {
      this.controls.target.copy(this._playCenter);
      this.controls.minDistance = Math.max(4.2, distance * 0.84);
      this.controls.maxDistance = distance * 1.10;
      this.controls.enabled = true;
      this.controls.update();
    }
    this._playDistance = distance;
    this._playSpan = { spanWidth, spanHeight, centerX, centerY, boardX, boardScale };
  }

  _setRowPin(row, slot, color) {
    const previous = this.pinColors[row][slot];
    if (previous === color) return;
    this.pinColors[row][slot] = color;
    const pin = this.rows[row].pins[slot];
    if (color < 0) {
      pin.visible = false;
      pin.scale.setScalar(1);
      return;
    }
    pin.userData.stem.material = this.colorMats[color];
    pin.userData.head.material = this.colorMats[color];
    pin.visible = true;
    pin.scale.setScalar(0.01);
    this.tweens.add({
      delay: slot * 46 + (previous < 0 ? 20 : 0),
      duration: 330,
      ease: easeOutBack,
      update: (t) => pin.scale.setScalar(Math.max(0.01, t)),
    });
  }

  _setFeedback(row, index, color) {
    const previous = this.feedbackColors[row][index];
    if (previous === color) return;
    this.feedbackColors[row][index] = color;
    const pin = this.rows[row].feedback[index];
    const hit = this.rows[row].feedbackHits?.[index];
    if (hit) {
      hit.visible = color >= 0;
      hit.userData.color = color;
    }
    if (color < 0) {
      pin.visible = false;
      pin.scale.set(1, 1, 0.55);
      return;
    }
    pin.material = color === 0 ? this.feedbackMats.black : this.feedbackMats.white;
    pin.visible = true;
    pin.scale.set(0.01, 0.01, 0.01);
    this.tweens.add({
      delay: index * 52 + 80,
      duration: 300,
      ease: easeOutBack,
      update: (t) => pin.scale.set(Math.max(0.01, t), Math.max(0.01, t), Math.max(0.01, t) * 0.55),
    });
  }

  _setVaultPin(index, color) {
    const previous = this.vaultColors[index];
    if (previous === color) return;
    this.vaultColors[index] = color;
    const pin = this.vaultPins[index];
    if (color < 0) {
      pin.visible = false;
      pin.scale.setScalar(0.84);
      return;
    }
    pin.userData.stem.material = this.colorMats[color];
    pin.userData.head.material = this.colorMats[color];
    pin.visible = true;
    pin.scale.setScalar(0.01);
    this.tweens.add({
      delay: index * 70,
      duration: 420,
      ease: easeOutBack,
      update: (t) => pin.scale.setScalar(Math.max(0.01, t * 0.84)),
    });
  }

  flashRow(rowIndex, color = 0xffc15c) {
    const row = this.rows[rowIndex];
    if (!row) return;
    row.glowColor = color;
    row.glowFlash = 0.46;
    this.tweens.add({
      duration: 620,
      ease: easeOutCubic,
      update: (t) => { row.glowFlash = 0.46 * (1 - t); },
      done: () => { row.glowFlash = 0; },
    });
  }

  shakeRow(rowIndex) {
    const row = this.rows[rowIndex];
    if (!row) return;
    const baseX = row.group.position.x;
    this.tweens.add({
      duration: 360,
      ease: (t) => t,
      update: (t) => {
        const decay = (1 - t);
        row.group.position.x = baseX + Math.sin(t * Math.PI * 5) * 0.085 * decay;
      },
      done: () => { row.group.position.x = baseX; },
    });
  }

  // -----------------------------------------------------------------------
  // Celebration
  // -----------------------------------------------------------------------

  clearConfetti() {
    for (const piece of this.confetti) {
      this.confettiGroup.remove(piece.mesh);
      piece.mesh.material.dispose();
    }
    this.confetti = [];
  }

  celebrate(winner) {
    this.clearConfetti();
    const palette = winner === 'player'
      ? [0xffc15c, 0x4de3c0, 0xffe4ad, 0xff8f62]
      : [0xffc15c, 0xff7b64, 0x9d89ff, 0xffd9a0];
    const box = new THREE.BoxGeometry(0.072, 0.072, 0.018);
    for (let i = 0; i < 130; i++) {
      const material = new THREE.MeshBasicMaterial({ color: palette[i % palette.length], side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(box, material);
      mesh.position.set((Math.random() - 0.5) * 2.6, 4.25 + Math.random() * 0.5, 0.4 + Math.random() * 0.3);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.confettiGroup.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.0 + Math.random() * 2.9;
      this.confetti.push({
        mesh,
        age: 0,
        life: 1.7 + Math.random() * 1.25,
        vx: Math.cos(angle) * speed * 0.85,
        vy: 1.0 + Math.random() * 3.2,
        vz: 0.4 + Math.random() * 1.4,
        spinX: (Math.random() - 0.5) * 8,
        spinY: (Math.random() - 0.5) * 8,
        spinZ: (Math.random() - 0.5) * 8,
      });
    }
  }

  // -----------------------------------------------------------------------
  // Camera, pointer and drag
  // -----------------------------------------------------------------------

  resetView() {
    this.setShot('play', { immediate: true });
    this.userOrbited = false;
  }

  /**
   * One persistent gameplay composition: the upright white board and Vex
   * always share the same front-facing camera. There are no cutscene camera
   * cuts; speaking simply animates Vex in place while the board stays usable.
   */
  setShot(_name = 'play', _options = {}) {
    if (!this.controls || !this.world) return;
    this.shot = 'play';
    this._clearHover();
    this.onFeedbackHover?.(null);
    this.pointer.down = false;
    this.pointer.dragging = false;
    if (this.hoverRing) this.hoverRing.visible = false;
    if (this.setGroup) this.setGroup.visible = false;
    // Simple paneled studio backdrop + floor: a real scene, never an empty void.
    if (this.cutsceneRoom) this.cutsceneRoom.visible = true;
    this.world.visible = true;
    if (this.slab) this.slab.material = this.materials.whiteBoard;
    if (this.avatar?.group) this.avatar.group.visible = true;
    if (this.avatarKey) this.avatarKey.visible = true;
    if (this.dust) this.dust.visible = true;
    if (this.playLight) this.playLight.visible = true;
    this.scene.background.setHex(0x061019);
    this.scene.fog.color.setHex(0x07141e);
    this._shotTween = null;
    this._layoutPlayScene();
  }

  /** Add the one fixed RGNM character from the AI_WORDIMPOSTER-style actor adapter. */
  attachAvatar(actor) {
    if (!actor?.group) return;
    if (this.avatar === actor) return;
    if (this.avatar) this.scene.remove(this.avatar.group);
    this.avatar = actor;
    const height = Number(actor.height) || 1.72;
    const scale = (AVATAR_TOP_Y - AVATAR_FEET_Y) / height;
    this.avatarBaseScale = scale;
    actor.group.scale.setScalar(scale);
    actor.group.position.set(1.98, PLAY_VEX_TOP_Y - AVATAR_BASE_HEIGHT * PLAY_VEX_FACTOR, PLAY_VEX_Z);
    actor.group.rotation.y = 0;
    this.scene.add(actor.group);
    actor.group.visible = true;
    // A gentle camera-side portrait light keeps Vex's face and coat readable
    // beside the much brighter white board.
    this.avatarKey = new THREE.SpotLight(0xffe1bd, 55, 30, 0.5, 0.7, 1.4);
    this.scene.add(this.avatarKey);
    this.scene.add(this.avatarKey.target);
    this._placeAvatar();
    this.setShot('play', { immediate: true });
  }

  _placeAvatar() {
    if (!this.avatar) return;
    const aspect = this.camera.aspect || 1;
    const narrow = aspect < 0.95;
    const factor = narrow ? PLAY_VEX_FACTOR_NARROW : PLAY_VEX_FACTOR;
    this.avatarPlayFactor = factor;
    this.avatar.group.scale.setScalar((this.avatarBaseScale || 1) * factor);
    this.avatar.group.position.set(
      narrow ? 1.95 : 1.98,
      PLAY_VEX_TOP_Y - AVATAR_BASE_HEIGHT * factor,
      PLAY_VEX_Z,
    );
    this.avatar.group.rotation.y = 0;
    if (this.avatarKey) {
      const x = this.avatar.group.position.x;
      this.avatarKey.position.set(x + 2.0, -0.5, 0.2);
      this.avatarKey.target.position.set(x, -2.3, PLAY_VEX_Z);
      this.avatarKey.target.updateMatrixWorld(true);
    }
    if (this.avatarRim) {
      const x = this.avatar.group.position.x;
      this.avatarRim.position.set(x - 2.6, -1.0, -4.35);
      this.avatarRim.target.position.set(x - 0.1, -2.3, PLAY_VEX_Z);
      this.avatarRim.target.updateMatrixWorld(true);
    }
  }

  /** Screen-space centre of a pin slot (used by the browser tests). */
  getSlotScreenPoint(rowIndex, colIndex) {
    const pin = this.rows[rowIndex]?.pins[colIndex];
    if (!pin) return null;
    this.world.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const point = new THREE.Vector3(0, 0, 0.24);
    pin.localToWorld(point);
    point.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (point.x + 1) * 0.5 * rect.width,
      y: rect.top + (1 - point.y) * 0.5 * rect.height,
    };
  }

  /** Screen-space point in the empty middle of an active row (used by tests). */
  getRowScreenPoint(rowIndex, localX = 1.0) {
    const row = this.rows[rowIndex];
    if (!row) return null;
    this.world.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const point = row.group.localToWorld(new THREE.Vector3(localX, 0, 0.03));
    point.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (point.x + 1) * 0.5 * rect.width,
      y: rect.top + (1 - point.y) * 0.5 * rect.height,
    };
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) this.composer.setSize(width, height);
    if (this.setGroup && this.slab) {
      this._shotTween = null;
      this.setShot('play', { immediate: true });
    }
  }

  _pointerNdc(event) {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  _slotAtPointer(event) {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(this._pointerNdc(event), this.camera);
    const hits = raycaster.intersectObjects(this.slotHits, false);
    return hits.length ? hits[0].object : null;
  }

  _feedbackAtPointer(event) {
    const visible = this.feedbackHits.filter((hit) => hit.visible);
    if (!visible.length) return null;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(this._pointerNdc(event), this.camera);
    const hits = raycaster.intersectObjects(visible, false);
    return hits.length ? hits[0].object : null;
  }

  /** Board-side raycast for a DOM palette pin being dragged over the canvas. */
  pickSlotAtClient(clientX, clientY) {
    if (this.shot !== 'play') return null;
    const hit = this._slotAtPointer({ clientX, clientY });
    if (!hit) return null;
    const row = hit.userData.row;
    const col = hit.userData.col;
    if (!Number.isInteger(col)) return null;
    const target = this.hoverTargetFor(row, col);
    if (!Number.isInteger(target) || target < 0) return null;
    return { row, col: target };
  }

  showHoverTarget(row, col) {
    this._showHover(row, col);
  }

  clearHoverTarget() {
    this._clearHover();
  }

  _wirePointer() {
    const canvas = this.canvas;
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointerdown', (event) => {
      if (this.shot !== 'play') return;
      if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;
      this.onFeedbackHover?.(null);
      this.pointer.down = true;
      this.pointer.id = event.pointerId;
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.pointer.dragging = false;
      this.pointer.button = event.button;
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.pointer.down || event.pointerId !== this.pointer.id) {
        if (this.shot === 'play' && (event.pointerType === 'mouse' || event.pointerType === 'pen')) this._updateHover(event);
        else if (this.shot !== 'play') canvas.style.cursor = 'grab';
        return;
      }
      const dx = event.clientX - this.pointer.x;
      const dy = event.clientY - this.pointer.y;
      if (!this.pointer.dragging && Math.hypot(dx, dy) > 6) {
        this.pointer.dragging = true;
        this._clearHover();
        this.onFeedbackHover?.(null);
        this.onSlotHover?.(null, { clientX: event.clientX, clientY: event.clientY, pointerType: event.pointerType });
      }
    });
    const endPointer = (event) => {
      if (!this.pointer.down || event.pointerId !== this.pointer.id) return;
      const wasDrag = this.pointer.dragging;
      this.pointer.down = false;
      this.pointer.dragging = false;
      if (!wasDrag && event.type === 'pointerup' && this.shot === 'play') {
        const hit = this._slotAtPointer(event);
        if (hit) {
          this.onSlotClick?.(hit.userData.row, hit.userData.col ?? null, {
            clear: event.button === 2 || this.pointer.button === 2,
            clientX: event.clientX,
            clientY: event.clientY,
          });
        }
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('pointerleave', (event) => {
      if (this.pointer.down) return;
      canvas.style.cursor = 'grab';
      this._clearHover();
      this.onFeedbackHover?.(null);
      this.onSlotHover?.(null, { clientX: event.clientX, clientY: event.clientY, pointerType: event.pointerType });
    });
  }

  _showHover(rowIndex, colIndex) {
    if (!this.hoverRing) return;
    this.hoverSlot = { row: rowIndex, col: colIndex };
    this.hoverRing.position.set(PIN_X[colIndex], ROW_TOP - rowIndex * ROW_SPACING, 0.11);
    this.hoverRing.visible = true;
  }

  /** Show the single selected target pin (or hide it with negative indices). */
  setSelectedTarget(rowIndex, colIndex) {
    if (!this.selectMarker) return;
    if (!Number.isInteger(rowIndex) || !Number.isInteger(colIndex) || rowIndex < 0 || rowIndex >= 10 || colIndex < 0 || colIndex >= 5) {
      this.selectMarker.visible = false;
      return;
    }
    this.selectMarker.position.set(PIN_X[colIndex], ROW_TOP - rowIndex * ROW_SPACING, 0.114);
    this.selectMarker.visible = true;
  }

  _clearHover() {
    this.hoverSlot = null;
    if (this.hoverRing) this.hoverRing.visible = false;
  }

  _updateHover(event) {
    const canvas = this.canvas;
    const pointer = { clientX: event.clientX, clientY: event.clientY, pointerType: event.pointerType };
    const hit = this._slotAtPointer(event);
    if (hit && this.slotEditable(hit.userData.row)) {
      const row = hit.userData.row;
      const col = hit.userData.col;
      const target = this.hoverTargetFor(row, col);
      if (Number.isInteger(target) && target >= 0) {
        canvas.style.cursor = 'pointer';
        this._showHover(row, target);
        this.onFeedbackHover?.(null);
        this.onSlotHover?.({ row, col: target }, pointer);
        return;
      }
    }
    const feedback = this._feedbackAtPointer(event);
    if (feedback) {
      canvas.style.cursor = 'help';
      this._clearHover();
      this.onSlotHover?.(null, pointer);
      this.onFeedbackHover?.({
        row: feedback.userData.row,
        index: feedback.userData.index,
        color: feedback.userData.color,
        clientX: event.clientX,
        clientY: event.clientY,
      });
      return;
    }
    canvas.style.cursor = 'grab';
    this._clearHover();
    this.onFeedbackHover?.(null);
    this.onSlotHover?.(null, pointer);
  }

  // -----------------------------------------------------------------------
  // Render loop
  // -----------------------------------------------------------------------

  _setupPost() {
    const width = Math.max(1, this.canvas.clientWidth || 1280);
    const height = Math.max(1, this.canvas.clientHeight || 720);
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // A restrained bloom lets the brass shade, pin highlights and warm lamp
    // breathe without turning the board into a neon sign.
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.065, 0.4, 1.32);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _animate() {
    if (this._disposed) return;
    this._raf = requestAnimationFrame(this._animate);
    const now = performance.now();
    const delta = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    const dtMs = delta * 1000;
    this.time += delta;

    this.tweens.update(dtMs);
    if (this.controls?.enabled) this.controls.update();

    // A soft amber breath marks the one editable row. Completed/scored rows
    // only borrow the glow for a brief flash; nothing is boxed or bordered.
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.4);
    for (let r = 0; r < this.rows.length; r++) {
      const row = this.rows[r];
      if (r === this.activeRow) {
        row.glowMat.color.setHex(0xffc15c);
        row.glowMat.opacity = 0.22 + pulse * 0.07 + (row.glowFlash || 0);
      } else {
        row.glowMat.color.setHex(row.glowColor ?? 0xffc15c);
        row.glowMat.opacity = row.glowFlash || 0;
      }
    }
    if (this.hoverRing?.visible) {
      this.hoverRing.material.opacity = 0.62 + 0.24 * Math.sin(this.time * 6.2);
    }
    if (this.dust) {
      const pos = this.dust.geometry.attributes.position;
      for (let i = 0; i < this.dustSpeeds.length; i++) {
        let y = pos.getY(i) + this.dustSpeeds[i] * delta;
        if (y > 0.35) y = -6.35;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }

    for (const piece of this.confetti) {
      piece.age += delta;
      piece.vy -= 5.2 * delta;
      piece.mesh.position.x += piece.vx * delta;
      piece.mesh.position.y += piece.vy * delta;
      piece.mesh.position.z += piece.vz * delta;
      piece.vx *= (1 - Math.min(1, delta * 0.7));
      piece.mesh.rotation.x += piece.spinX * delta;
      piece.mesh.rotation.y += piece.spinY * delta;
      piece.mesh.rotation.z += piece.spinZ * delta;
      const fade = Math.min(1, Math.max(0, (piece.life - piece.age) / 0.6));
      piece.mesh.scale.setScalar(Math.max(0.001, fade));
    }
    if (this.confetti.some((piece) => piece.age > piece.life)) {
      this.confetti = this.confetti.filter((piece) => piece.age <= piece.life);
      // Remove expired meshes without touching the rest.
      for (const child of [...this.confettiGroup.children]) {
        if (!this.confetti.some((piece) => piece.mesh === child)) {
          this.confettiGroup.remove(child);
          child.material.dispose();
        }
      }
    }

    if (this.avatar) this.avatar.update(now / 1000);
    this.onFrame?.();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._disposed = true;
    cancelAnimationFrame(this._raf);
    this.resizeObserver.disconnect();
    this.avatar?.dispose?.();
  }
}

export { PIN_X, FEEDBACK_X, VAULT_X };
