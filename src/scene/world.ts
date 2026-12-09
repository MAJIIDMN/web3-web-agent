// The background scene. It follows the section in view: a glass registry crystal on a circuit
// board with bronze agent coins trading payments, the attack ladder as bars linked to the table,
// agent #11147 ringed by its review receipts (drag to turn it), a magnifier that sweeps while a
// live check runs, and the five-step pipeline.
// Models: coin, crystal and receipt are Forma meshes; the magnifier, circuit board and studio HDRI
// are CC0 from Poly Haven (credited in the footer).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const INK = 0x111111;
const STEEL = new THREE.Color(0x8b97a6);
const BRONZE = new THREE.Color(0xc08a5a);
const GOLD = new THREE.Color(0xffd29a);
const CORAL = new THREE.Color(0xe5624f);
const DUST = new THREE.Color(0x6e6a66);

type Stage = "top" | "ladder" | "live" | "check" | "how";
const STAGES: Stage[] = ["top", "ladder", "live", "check", "how"];
const LAYERS = ["network", "core", "bars", "agent", "lens", "pipeline"] as const;
type Layer = (typeof LAYERS)[number];

const WEIGHTS: Record<Stage, Partial<Record<Layer, number>>> = {
  top: { network: 1, core: 1 },
  ladder: { bars: 1 },
  live: { agent: 1 },
  check: { agent: 0.85, lens: 1 },
  how: { pipeline: 1 },
};

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const POSES: Record<Stage, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  top: { pos: v(0, 2.2, 10.5), look: v(0, -0.3, 0) },
  ladder: { pos: v(6.0, 7.6, 12.0), look: v(-1.4, 0.7, 1.4) },
  live: { pos: v(0, 1.4, 8.4), look: v(0, 0, 0) },
  check: { pos: v(-0.8, 3.4, 8.6), look: v(0, -0.1, 0) },
  how: { pos: v(0, 2.2, 10.5), look: v(0, 0, 0) },
};

interface SceneData {
  methods: string[];
  attacks: string[];
  shares: number[];
  receipts: boolean[];
}

/** Only the numbers and names the scene needs, read defensively: the snapshot is data, not code. */
async function loadData(): Promise<SceneData> {
  const empty: SceneData = { methods: [], attacks: [], shares: [], receipts: [] };
  try {
    const r = await fetch("/data/snapshot.json", { cache: "no-cache" });
    if (!r.ok) return empty;
    const snap: unknown = await r.json();
    if (!snap || typeof snap !== "object") return empty;
    const s = snap as Record<string, unknown>;
    const label = (x: unknown) => String(x).slice(0, 24);
    const methods = Array.isArray(s.methods) ? s.methods.slice(0, 8).map(label) : [];
    const sim = s.simulation as { rows?: unknown } | undefined;
    const rows = Array.isArray(sim?.rows) ? (sim.rows as Record<string, unknown>[]).slice(0, 200) : [];
    const attacks = [...new Set(rows.map((x) => label(x?.attack)))].slice(0, 8);
    const shares: number[] = [];
    for (const a of attacks) {
      for (const m of methods) {
        const row = rows.find((x) => label(x?.attack) === a && label(x?.method) === m);
        const n = Number(row?.cheater_share);
        shares.push(Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
      }
    }
    const agents = Array.isArray(s.agents) ? s.agents : [];
    const reviews = Array.isArray(agents[0]?.reviews) ? (agents[0].reviews as unknown[]) : [];
    const receipts = reviews.slice(0, 48).map((x) => !!(x && typeof x === "object" && (x as { counted?: unknown }).counted === true));
    return { methods, attacks, shares, receipts };
  } catch {
    return empty;
  }
}

async function loadGeometry(loader: GLTFLoader, url: string): Promise<THREE.BufferGeometry> {
  const gltf = await loader.loadAsync(url);
  let found = null as THREE.BufferGeometry | null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!found && mesh.isMesh) found = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  });
  if (!found) throw new Error(`no mesh in ${url}`);
  found.computeBoundingBox();
  return found;
}

function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.5)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const damp = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/** The same scale as the table: steel while cheaters lose, bronze as they gain, coral once they win. */
function heat(share: number, out: THREE.Color): THREE.Color {
  if (share < 0.3) return out.copy(STEEL).lerp(BRONZE, share / 0.3);
  return out.copy(BRONZE).lerp(CORAL, Math.min(1, (share - 0.3) / 0.3));
}

const isInt = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < max;

export async function startWorld(
  canvas: HTMLCanvasElement,
  reducedQuery: MediaQueryList,
  onProgress: (share: number) => void = () => {},
): Promise<void> {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(total ? loaded / total : 1);
  const loader = new GLTFLoader(manager);
  const [coinGeo, coreGeo, receiptGeo, magnifier, board, hdr, data] = await Promise.all([
    loadGeometry(loader, "/models/coin.glb"),
    loadGeometry(loader, "/models/core.glb"),
    loadGeometry(loader, "/models/receipt.glb"),
    loader.loadAsync("/models/magnifier/magnifying_glass_01_1k.gltf"),
    loader.loadAsync("/models/circuit/circuit_board_1k.gltf"),
    new HDRLoader(manager).loadAsync("/models/env/studio_small_09_1k.hdr"),
    loadData(),
  ]);
  onProgress(1);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.setClearColor(INK, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(INK, 0.038);
  const pmrem = new THREE.PMREMGenerator(renderer);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 0.85;
  hdr.dispose();
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xfff1e0, 1.3);
  key.position.set(4, 7, 5);
  const rim = new THREE.DirectionalLight(0xc6d2e0, 0.7);
  rim.position.set(-6, 1, -5);
  scene.add(key, rim);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
  camera.position.copy(POSES.top.pos);
  const look = POSES.top.look.clone();

  const glow = glowTexture();
  const groups = Object.fromEntries(LAYERS.map((l) => [l, new THREE.Group()])) as Record<Layer, THREE.Group>;
  for (const g of Object.values(groups)) scene.add(g);
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.32 });

  // Dust: a quiet depth cue behind everything.
  {
    const n = 420;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3().randomDirection().multiplyScalar(12 + Math.random() * 24);
      pos.set([p.x, p.y, p.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.12, map: glow, color: DUST, transparent: true, opacity: 0.6, depthWrite: false, fog: false,
    })));
  }

  // The registry: a cut glass crystal over a graphite circuit board, two bronze orbit rings.
  const crystal = new THREE.Mesh(coreGeo, new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 1.4, ior: 1.6,
    dispersion: 2.5, attenuationColor: new THREE.Color(0xd9b08c), attenuationDistance: 3.2,
    flatShading: true, envMapIntensity: 1.3, specularIntensity: 1,
  }));
  crystal.position.y = 0.35;
  const ringMat = new THREE.MeshStandardMaterial({ color: BRONZE, metalness: 1, roughness: 0.25 });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.014, 8, 180), ringMat);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.009, 8, 180), ringMat);
  ringA.position.y = ringB.position.y = 0.35;
  board.scene.scale.setScalar(13);
  board.scene.position.y = -1.55;
  board.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.transparent || mat.alphaTest > 0 || mat.name.endsWith("alpha")) {
      mat.color.set(0xc9a27f); // traces and parts read as bronze on graphite
    } else {
      mat.map = null; // keep the relief (normal, roughness, metal), drop the green
      mat.color.set(0x2b2a28);
      mat.envMapIntensity = 0.8;
    }
    mat.needsUpdate = true;
  });
  groups.core.add(crystal, ringA, ringB, board.scene);

  // Payment network: bronze agent coins in tilted orbits, payments travelling between them.
  const COINS = 16;
  const coins = new THREE.InstancedMesh(coinGeo, bronzeMat, COINS);
  const orbit = Array.from({ length: COINS }, (_, i) => ({
    r: 2.2 + (i % 4) * 0.42 + Math.random() * 0.25,
    tilt: (i % 3 - 1) * 0.36 + Math.random() * 0.12,
    phase: (i / COINS) * Math.PI * 2,
    speed: 0.07 + Math.random() * 0.05,
    spin: 0.4 + Math.random() * 0.6,
    cheat: i % 6 === 5,
    flash: 0,
  }));
  const coinPos = orbit.map(() => new THREE.Vector3());
  groups.network.add(coins);
  groups.network.position.y = 0.35;

  const PULSES = 8;
  const TRAIL = 6;
  const pulseMat = new THREE.SpriteMaterial({ map: glow, color: GOLD, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const pulses = Array.from({ length: PULSES }, () => ({
    a: 0, b: 1, t: Math.random(), dur: 1.6 + Math.random() * 1.4,
    sprites: Array.from({ length: TRAIL }, (_, k) => {
      const s = new THREE.Sprite(pulseMat);
      s.scale.setScalar(0.3 * (1 - k / TRAIL));
      groups.network.add(s);
      return s;
    }),
  }));
  const pickPair = (p: (typeof pulses)[number]) => {
    p.a = Math.floor(Math.random() * COINS);
    do p.b = Math.floor(Math.random() * COINS); while (p.b === p.a);
    p.t = 0;
    p.dur = 1.4 + Math.random() * 1.4;
  };
  pulses.forEach(pickPair);
  const mid = new THREE.Vector3();
  const arc = (a: THREE.Vector3, b: THREE.Vector3, t: number, out: THREE.Vector3) => {
    mid.copy(a).add(b).multiplyScalar(0.75).add(v(0, 1.1, 0));
    const u = 1 - t;
    return out.set(
      u * u * a.x + 2 * u * t * mid.x + t * t * b.x,
      u * u * a.y + 2 * u * t * mid.y + t * t * b.y,
      u * u * a.z + 2 * u * t * mid.z + t * t * b.z,
    );
  };

  // The attack ladder as bars: columns are scoring rules, rows are attacks, height is cheater share.
  const cols = data.methods.length;
  const rows = data.attacks.length;
  const { shares } = data;
  const barGeo = new THREE.BoxGeometry(0.62, 1, 0.62).translate(0, 0.5, 0);
  const bars = new THREE.InstancedMesh(barGeo, new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.55, roughness: 0.38,
  }), Math.max(1, shares.length));
  bars.count = shares.length;
  const span = Math.max(cols, rows, 1) * 0.9 + 0.8;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, span).translate(0, -0.04, 0),
    new THREE.MeshStandardMaterial({ color: 0x1d1c1b, metalness: 0.6, roughness: 0.5 }));
  const grid = new THREE.GridHelper(span, Math.max(cols, rows, 1), 0x4a4643, 0x2c2a28);
  grid.position.y = 0.002;
  groups.bars.add(plinth, grid, bars);
  const barTint = shares.map((s) => heat(s, new THREE.Color()));
  const barPos = (i: number, out: THREE.Vector3) =>
    out.set((i % cols - (cols - 1) / 2) * 0.9, 0, (Math.floor(i / cols) - (rows - 1) / 2) * 0.9);
  const barHeight = (s: number) => 0.06 + s * 3.2;

  // Agent #11147: one large bronze coin, ringed by its review receipts (bronze counted, coral refused).
  const agent = new THREE.Group();
  const agentCoin = new THREE.Mesh(coinGeo, new THREE.MeshStandardMaterial({ color: BRONZE, metalness: 1, roughness: 0.24 }));
  agentCoin.scale.setScalar(0.85);
  const receiptCount = Math.max(1, data.receipts.length);
  const receipts = new THREE.InstancedMesh(receiptGeo, new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.7, roughness: 0.3,
  }), receiptCount);
  receipts.count = data.receipts.length;
  const receiptTint = data.receipts.map((ok) => (ok ? BRONZE.clone() : CORAL.clone().multiplyScalar(0.8)));
  agent.add(agentCoin, receipts);
  groups.agent.add(agent);

  // The magnifier sweeps over the agent while the check reads the chain.
  const lens = magnifier.scene;
  lens.scale.setScalar(8.5);
  lens.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    if (mat.transmission > 0) {
      mat.thickness = 0.15;
      mat.ior = 1.5;
      mat.roughness = 0.02;
    }
  });
  const lensPivot = new THREE.Group();
  lens.position.set(0, -2.05 * 0.85, 0); // lens centre at the pivot
  lensPivot.add(lens);
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.012, 8, 220), new THREE.MeshBasicMaterial({
    color: BRONZE, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = -1.2;
  groups.lens.add(lensPivot, floorRing);

  // Pipeline: register, pay, rate, validate, score, with a payment walking the line.
  const STEPS = 5;
  const stations = new THREE.InstancedMesh(coinGeo, bronzeMat, STEPS);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([v(-1.9, 0, 0), v(1.9, 0, 0)]);
  const walker = new THREE.Sprite(pulseMat);
  walker.scale.setScalar(0.6);
  groups.pipeline.add(stations, new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x6b625a, transparent: true, opacity: 0.8 })), walker);

  // A label that follows the focused bar, outside the page content.
  const hud = document.createElement("div");
  hud.className = "hud";
  hud.setAttribute("aria-hidden", "true");
  document.body.append(hud);

  // State.
  const weight = Object.fromEntries(LAYERS.map((l) => [l, 0])) as Record<Layer, number>;
  weight.network = weight.core = 1;
  let stage: Stage = "top";
  let reduced = reducedQuery.matches;
  let time = 7.5; // a pleasant frozen pose for reduced motion
  let scanBoost = 0;
  let scanTarget = 0;
  let flash = 0;
  const flashColor = new THREE.Color(BRONZE);
  let focus = -1;
  const yaw = { angle: 0, vel: 0, pitch: 0 };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const pointer = new THREE.Vector2();
  const pointerTarget = new THREE.Vector2();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const scl = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const color = new THREE.Color();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function currentStage(): Stage {
    const midY = window.innerHeight * 0.5;
    for (const s of STAGES) {
      const el = document.getElementById(s);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.top <= midY && r.bottom >= midY) return s;
    }
    // The closing line and footer bring the registry back.
    const close = document.querySelector(".close")?.getBoundingClientRect();
    if (close && close.top <= midY) return "top";
    return stage;
  }

  const wide = () => window.innerWidth >= 1100;
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // On wide screens the text column sits left, so shift the scene's centre to the right.
    if (wide()) camera.setViewOffset(w, h, -w * 0.25, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  function setFocus(i: number, announce: boolean) {
    if (i === focus) return;
    focus = i;
    if (announce) {
      const detail = i < 0 ? { row: -1, col: -1 } : { row: Math.floor(i / cols), col: i % cols };
      window.dispatchEvent(new CustomEvent("barfocus", { detail }));
    }
    onDemand();
  }

  function update(dt: number) {
    stage = currentStage();
    const target = WEIGHTS[stage];
    for (const l of LAYERS) {
      const goal = target[l] ?? 0;
      weight[l] = reduced ? goal : weight[l] + (goal - weight[l]) * damp(dt, 2.6);
      groups[l].visible = weight[l] > 0.003;
    }

    // Camera glides to the stage pose, nudged by the pointer.
    const pose = POSES[stage];
    const k = reduced ? 1 : damp(dt, 1.8);
    pointer.lerp(pointerTarget, reduced ? 0 : damp(dt, 3));
    tmp.copy(pose.pos).add(v(pointer.x * 0.5, -pointer.y * 0.3, 0));
    camera.position.lerp(tmp, k);
    look.lerp(pose.look, k);
    camera.lookAt(look);

    const t = time;
    // Registry.
    groups.core.scale.setScalar(0.85 + 0.15 * ease(weight.core));
    groups.core.position.y = -1.2 * (1 - ease(weight.core));
    crystal.rotation.y = t * 0.3;
    crystal.position.y = 0.35 + Math.sin(t * 0.8) * 0.08;
    ringA.rotation.set(Math.PI / 2 + Math.sin(t * 0.3) * 0.35, t * 0.45, 0);
    ringB.rotation.set(Math.PI / 2.6, -t * 0.3, Math.cos(t * 0.2) * 0.3);

    // Network coins.
    const wn = ease(weight.network);
    orbit.forEach((o, i) => {
      const a = o.phase + t * o.speed;
      coinPos[i].set(Math.cos(a) * o.r, Math.sin(a) * o.r * Math.sin(o.tilt), Math.sin(a) * o.r * Math.cos(o.tilt));
      coinPos[i].multiplyScalar(0.6 + 0.4 * wn);
      q.setFromEuler(e.set(Math.PI / 2 + Math.sin(t * o.spin) * 0.5, t * o.spin, 0));
      o.flash = Math.max(0, o.flash - dt * 1.4);
      m.compose(coinPos[i], q, scl.setScalar(0.4 * wn));
      coins.setMatrixAt(i, m);
      coins.setColorAt(i, color.copy(o.cheat ? CORAL : BRONZE).lerp(GOLD, o.flash * 0.8));
    });
    coins.instanceMatrix.needsUpdate = true;
    if (coins.instanceColor) coins.instanceColor.needsUpdate = true;

    // Payments; the receiving coin flashes gold when one lands.
    for (const p of pulses) {
      if (!reduced) p.t += dt / p.dur;
      if (p.t >= 1) {
        orbit[p.b].flash = 1;
        pickPair(p);
      }
      p.sprites.forEach((s, j) => {
        arc(coinPos[p.a], coinPos[p.b], Math.max(0, p.t - j * 0.035), s.position);
        s.visible = wn > 0.05;
      });
    }

    // Ladder bars rise column by column; a focused bar lights up and the rest step back.
    const wb = weight.bars;
    groups.bars.scale.setScalar(0.6 + 0.4 * ease(wb));
    shares.forEach((s, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const grow = ease((wb - (c + r) * 0.04) / 0.6);
      m.compose(barPos(i, tmp), q.identity(), scl.set(1, Math.max(0.001, barHeight(s) * grow), 1));
      bars.setMatrixAt(i, m);
      color.copy(barTint[i]);
      if (focus >= 0) {
        if (i === focus) color.lerp(GOLD, 0.35);
        else color.multiplyScalar(0.35);
      }
      bars.setColorAt(i, color);
    });
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;

    // HUD: the focused bar's attack, rule and share, pinned above it.
    if (focus >= 0 && stage === "ladder" && wb > 0.6) {
      barPos(focus, tmp).add(v(0, barHeight(shares[focus]) + 0.25, 0));
      groups.bars.localToWorld(tmp).project(camera);
      const x = (tmp.x + 1) / 2 * window.innerWidth;
      const y = (1 - tmp.y) / 2 * window.innerHeight;
      hud.textContent = `${data.attacks[Math.floor(focus / cols)]} × ${data.methods[focus % cols]}  ${Math.round(shares[focus] * 100)}%`;
      hud.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      hud.classList.add("on");
    } else {
      hud.classList.remove("on");
    }

    // Agent coin and its receipts; drag turns the whole ring, and it coasts to a stop.
    const wa = ease(weight.agent);
    groups.agent.scale.setScalar(wa);
    if (!dragging) {
      yaw.angle += yaw.vel * dt * 60;
      yaw.vel *= Math.pow(0.92, dt * 60);
      yaw.pitch *= Math.pow(0.95, dt * 60);
    }
    agent.rotation.set(yaw.pitch, yaw.angle, 0);
    agentCoin.rotation.set(Math.PI / 2 + Math.sin(t * 0.6) * 0.16, Math.sin(t * 0.4) * 0.45, 0);
    const n = data.receipts.length;
    scanBoost += (scanTarget - scanBoost) * (reduced ? 1 : damp(dt, 3));
    flash = Math.max(0, flash - dt * 0.8);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * (0.22 + scanBoost * 0.8);
      tmp.set(Math.cos(a) * 2.4, Math.sin(a * 2 + t) * 0.16, Math.sin(a) * 2.4);
      q.setFromEuler(e.set(0, -a + Math.PI / 2, 0));
      m.compose(tmp, q, scl.setScalar(0.8));
      receipts.setMatrixAt(i, m);
      receipts.setColorAt(i, color.copy(receiptTint[i]).lerp(flashColor, flash * 0.6));
    }
    receipts.instanceMatrix.needsUpdate = true;
    if (receipts.instanceColor) receipts.instanceColor.needsUpdate = true;

    // Magnifier: a slow figure eight over the agent, quicker while the chain is read.
    const wl = ease(weight.lens);
    groups.lens.scale.setScalar(wl);
    const st = t * (0.45 + scanBoost * 1.6);
    lensPivot.position.set(0.5 + Math.sin(st) * 1.4, 1.1 + Math.sin(st * 2) * 0.25, Math.cos(st) * 0.9 + 1.2);
    lensPivot.rotation.set(-0.35, Math.sin(st) * 0.35, Math.sin(st) * -0.25);
    (floorRing.material as THREE.MeshBasicMaterial).color.copy(BRONZE).lerp(flashColor, flash);
    floorRing.scale.setScalar(1 + flash * 0.06);

    // Pipeline.
    const wp = ease(weight.pipeline);
    groups.pipeline.scale.setScalar(wp);
    const loop = (t / 7) % 1;
    const at = loop * (STEPS - 1);
    for (let i = 0; i < STEPS; i++) {
      const near = Math.max(0, 1 - Math.abs(at - i) * 1.6);
      q.setFromEuler(e.set(Math.PI / 2, t * 0.3 + i, 0));
      m.compose(tmp.set(-1.9 + i * 0.95, 0, 0), q, scl.setScalar(0.3 + near * 0.12));
      stations.setMatrixAt(i, m);
      stations.setColorAt(i, color.copy(STEEL).lerp(BRONZE, near));
    }
    stations.instanceMatrix.needsUpdate = true;
    if (stations.instanceColor) stations.instanceColor.needsUpdate = true;
    walker.position.set(-1.9 + at * 0.95, 0.05, 0);

    renderer.render(scene, camera);
  }

  // Loop: continuous with motion, on demand without it, paused while the tab is hidden.
  let last = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reduced) time += dt;
    update(dt);
    const coasting = Math.abs(yaw.vel) > 1e-4 || Math.abs(yaw.pitch) > 1e-4;
    raf = reduced && !coasting && !dragging ? 0 : requestAnimationFrame(frame);
  };
  const kick = () => {
    if (raf || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  function onDemand() { if (reduced) kick(); }

  /** Pointer events over the empty half of a section (not its text column) reach the scene. */
  const overScene = (ev: PointerEvent, id: Stage) => {
    if (!wide() || stage !== id) return false;
    const el = ev.target as Element | null;
    return !!el?.closest?.(`#${id}`) && !el.closest(".copy, a, button, input, table, summary");
  };

  window.addEventListener("resize", () => { resize(); onDemand(); });
  window.addEventListener("scroll", onDemand, { passive: true });
  window.addEventListener("pointermove", (ev) => {
    pointerTarget.set((ev.clientX / window.innerWidth) * 2 - 1, (ev.clientY / window.innerHeight) * 2 - 1);
    if (dragging) {
      yaw.vel = (ev.clientX - lastX) * 0.004;
      yaw.angle += yaw.vel;
      yaw.pitch = Math.max(-0.5, Math.min(0.5, yaw.pitch + (ev.clientY - lastY) * 0.003));
      lastX = ev.clientX;
      lastY = ev.clientY;
      onDemand();
      return;
    }
    if (overScene(ev, "ladder") && shares.length) {
      ndc.set((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(bars, false)[0];
      setFocus(hit?.instanceId ?? -1, true);
    } else if (stage === "ladder" && focus >= 0 && wide() && !(ev.target as Element)?.closest?.("table")) {
      setFocus(-1, true);
    }
  }, { passive: true });
  window.addEventListener("pointerdown", (ev) => {
    if (!overScene(ev, "live")) return;
    dragging = true;
    lastX = ev.clientX;
    lastY = ev.clientY;
    document.documentElement.classList.add("dragging");
    kick();
  });
  const stopDrag = () => {
    if (!dragging) return;
    dragging = false;
    document.documentElement.classList.remove("dragging");
  };
  window.addEventListener("pointerup", stopDrag);
  window.addEventListener("pointercancel", stopDrag);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else kick();
  });
  reducedQuery.addEventListener("change", () => { reduced = reducedQuery.matches; kick(); });
  window.addEventListener("ladderfocus", (ev) => {
    const d = (ev as CustomEvent<{ row?: unknown; col?: unknown }>).detail ?? {};
    setFocus(isInt(d.row, rows) && isInt(d.col, cols) ? d.row * cols + d.col : -1, false);
  });
  window.addEventListener("agentcheck", (ev) => {
    const d = (ev as CustomEvent<{ phase?: string; paid?: number }>).detail ?? {};
    if (d.phase === "start") scanTarget = 1;
    else {
      scanTarget = 0;
      flash = 1;
      flashColor.copy(d.phase === "done" && (d.paid ?? 0) > 0 ? GOLD : CORAL);
    }
    onDemand();
  });

  resize();
  kick();
}
