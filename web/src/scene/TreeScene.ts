// The shared tree: Balsam Fir (vinish.dev, CC BY 4.0) in two meshopt LODs, branch-hung instanced
// ornaments (one InstancedMesh per kind and detail level, picked per instance), slot markers,
// snow, warm lights, gifts, the unsold IMD topper and a subtle bloom.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { pickSlot, type SlotFile } from "./slots";

/** Same-origin Basis Universal transcoder (copied from three/examples/jsm/libs/basis at build). */
export const BASIS_TRANSCODER_PATH = "./basis/";

export interface SceneOrnament { slot: number; kind: number; color: number }
export interface SceneStats { drawCalls: number; triangles: number; lod: number }

const S = 0.028; // ornament base radius in model units

function starShape(outer: number, inner: number, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 ? inner : outer, a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}

/** Geometry per kind 1-7 at two detail levels: [near, far]. */
function kindGeometries(kind: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  switch (kind) {
    case 1: return [new THREE.SphereGeometry(S, 20, 14), new THREE.SphereGeometry(S, 8, 6)];
    case 2: {
      const g = (d: number) => new THREE.ExtrudeGeometry(starShape(S * 1.25, S * 0.45, 6), { depth: S * 0.25, bevelEnabled: d > 0, bevelSize: S * 0.08, bevelThickness: S * 0.08, bevelSegments: d }).center();
      return [g(2), g(0)];
    }
    case 3: {
      const pts = [[0, -1], [0.95, -0.95], [0.85, -0.6], [0.6, 0.1], [0.5, 0.6], [0.3, 0.95], [0, 1]].map(([x, y]) => new THREE.Vector2(x * S * 1.1, y * S * 1.1));
      return [new THREE.LatheGeometry(pts, 20), new THREE.LatheGeometry(pts, 7)];
    }
    case 4: return [new THREE.BoxGeometry(S * 1.6, S * 1.6, S * 1.6, 1, 1, 1), new THREE.BoxGeometry(S * 1.6, S * 1.6, S * 1.6)];
    case 5: {
      const near = new THREE.SphereGeometry(S * 1.1, 18, 12); near.scale(1.15, 0.9, 1);
      const far = new THREE.SphereGeometry(S * 1.1, 8, 6); far.scale(1.15, 0.9, 1);
      return [near, far];
    }
    case 6: return [new THREE.TorusGeometry(S, S * 0.22, 8, 20), new THREE.TorusGeometry(S, S * 0.22, 4, 8)];
    default: {
      const g = (d: number) => new THREE.ExtrudeGeometry(starShape(S * 1.4, S * 0.6), { depth: S * 0.35, bevelEnabled: d > 0, bevelSize: S * 0.08, bevelThickness: S * 0.08, bevelSegments: d }).center();
      return [g(2), g(0)];
    }
  }
}

function kindMaterial(kind: number) {
  const base = { color: 0xffffff, envMapIntensity: 1.4 };
  switch (kind) {
    case 2: return new THREE.MeshPhysicalMaterial({ ...base, metalness: 0.1, roughness: 0.15, transmission: 0, clearcoat: 1 });
    case 4: return new THREE.MeshStandardMaterial({ ...base, metalness: 0.2, roughness: 0.45 });
    case 5: return new THREE.MeshStandardMaterial({ ...base, metalness: 0.15, roughness: 0.35 });
    case 6: return new THREE.MeshStandardMaterial({ ...base, metalness: 0.3, roughness: 0.3, emissive: 0xffc46b, emissiveIntensity: 0.9 });
    case 7: return new THREE.MeshStandardMaterial({ ...base, metalness: 1, roughness: 0.18, emissive: 0x3a2a00, emissiveIntensity: 0.4 });
    default: return new THREE.MeshStandardMaterial({ ...base, metalness: 0.95, roughness: 0.12 });
  }
}

export class TreeScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  readonly controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private treeLod = new THREE.LOD();
  private ornamentLod = new THREE.LOD();
  /** per kind: [near, far] instanced meshes; instance index i maps to slotsByKind[kind][i] */
  private kindMeshes = new Map<number, [THREE.InstancedMesh, THREE.InstancedMesh]>();
  private slotsByKind = new Map<number, number[]>();
  private soldSlots: number[] = [];
  /** Unobstructed part of the canvas in CSS px (between the header and the panel). */
  private visible: { x0: number; y0: number; x1: number; y1: number } | null = null;
  private focused = false;
  private ktx2: KTX2Loader | null = null;
  private markers: THREE.InstancedMesh | null = null;
  private preview: THREE.Mesh | null = null;
  private highlight: THREE.Mesh;
  private snow: THREE.Points;
  private raycaster = new THREE.Raycaster();
  private slots: SlotFile | null = null;
  private reducedMotion: boolean;
  private frame = 0;
  private running = true;
  private down = { x: 0, y: 0 };
  frameTimes: number[] = [];
  onPick: (slot: number, sold: boolean) => void = () => {};
  pickEmpty = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color(0x020604);
    this.scene.fog = new THREE.FogExp2(0x020604, 0.022);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    this.camera.position.set(0, 6.2, 17);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 5, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 34;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.35;
    canvas.addEventListener("pointerdown", (e) => { this.down = { x: e.clientX, y: e.clientY }; this.controls.autoRotate = false; });
    canvas.addEventListener("pointerup", (e) => { if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 6) this.pickAt(e.clientX, e.clientY); });

    // night lighting: emerald sky, gold key, warm fill
    this.scene.add(new THREE.HemisphereLight(0x2c8a5a, 0x050302, 0.55));
    const key = new THREE.DirectionalLight(0xffd27a, 1.6); key.position.set(6, 12, 8); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x3cc88a, 0.7); rim.position.set(-8, 6, -6); this.scene.add(rim);
    const warm = new THREE.PointLight(0xffb347, 18, 9, 1.6); warm.position.set(0, 4, 2.5); this.scene.add(warm);

    // ground with snow
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0xdfe8e4, roughness: 0.92, metalness: 0 }));
    ground.rotation.x = -Math.PI / 2; this.scene.add(ground);

    this.scene.add(this.treeLod, this.ornamentLod);
    this.addWarmLights();
    this.addGifts();
    this.addTopper();
    this.snow = this.makeSnow();
    this.scene.add(this.snow);

    this.highlight = new THREE.Mesh(new THREE.TorusGeometry(S * 1.9, S * 0.18, 8, 28), new THREE.MeshBasicMaterial({ color: 0xffd36b }));
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
    addEventListener("resize", this.resize);
    this.loop();
  }

  async loadTree(urls: readonly string[], onProgress?: (p: number) => void) {
    this.ktx2 = new KTX2Loader().setTranscoderPath(BASIS_TRANSCODER_PATH).detectSupport(this.renderer);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2);
    const [near, far] = await Promise.all(urls.map((u, i) => loader.loadAsync(u, (e) => i === 0 && e.total && onProgress?.(e.loaded / e.total))));
    for (const [gltf, dist] of [[near, 0], [far, 22]] as const) {
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (m.name.includes("Needles")) { mat.side = THREE.DoubleSide; mat.alphaToCoverage = true; mat.color.multiplyScalar(0.85); }
        mat.envMapIntensity = 0.5;
      });
      this.treeLod.addLevel(gltf.scene, dist);
    }
  }

  setSlots(slots: SlotFile) {
    this.slots = slots;
    const geo = new THREE.SphereGeometry(S * 0.55, 6, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.75 });
    this.markers = new THREE.InstancedMesh(geo, mat, slots.count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < slots.count; i++) { const r = slots.slots[i]; m.makeTranslation(r[3], r[4], r[5]); this.markers.setMatrixAt(i, m); }
    this.markers.visible = false;
    this.scene.add(this.markers);
  }

  /** Rebuild all ornaments from confirmed chain state (or a labelled fixture). */
  setOrnaments(list: SceneOrnament[]) {
    if (!this.slots) return;
    this.clearOrnamentLevels();
    this.soldSlots = list.map((o) => o.slot);
    const nearGroup = new THREE.Group(), farGroup = new THREE.Group();
    const byKind = new Map<number, SceneOrnament[]>();
    for (const o of list) { if (!byKind.has(o.kind)) byKind.set(o.kind, []); byKind.get(o.kind)!.push(o); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    for (const [kind, items] of byKind) {
      const [gNear, gFar] = kindGeometries(kind);
      const mat = kindMaterial(kind);
      const pair: [THREE.InstancedMesh, THREE.InstancedMesh] = [new THREE.InstancedMesh(gNear, mat, items.length), new THREE.InstancedMesh(gFar, mat, items.length)];
      items.forEach((o, i) => {
        const r = this.slots!.slots[o.slot];
        p.set(r[3], r[4], r[5]); e.set(r[6], r[7], r[8]); q.setFromEuler(e); m.compose(p, q, one);
        c.setHex(o.color).convertSRGBToLinear();
        for (const im of pair) { im.setMatrixAt(i, m); im.setColorAt(i, c); }
      });
      for (const im of pair) { im.computeBoundingSphere(); im.userData.kind = kind; }
      nearGroup.add(pair[0]); farGroup.add(pair[1]);
      this.kindMeshes.set(kind, pair);
      this.slotsByKind.set(kind, items.map((o) => o.slot));
    }
    this.ornamentLod.addLevel(nearGroup, 0);
    this.ornamentLod.addLevel(farGroup, 18);
    // markers: hide sold slots
    if (this.markers) {
      const sold = new Set(list.map((o) => o.slot));
      const mm = new THREE.Matrix4();
      for (let i = 0; i < this.slots.count; i++) {
        const r = this.slots.slots[i];
        if (sold.has(i)) mm.makeScale(0, 0, 0); else mm.makeTranslation(r[3], r[4], r[5]);
        this.markers.setMatrixAt(i, mm);
      }
      this.markers.instanceMatrix.needsUpdate = true;
      this.markers.computeBoundingSphere();
    }
  }

  /** Remove every previous ornament LOD group (near and far) and free its GPU resources. */
  private clearOrnamentLevels() {
    const materials = new Set<THREE.Material>();
    for (const level of this.ornamentLod.levels) {
      this.ornamentLod.remove(level.object);
      level.object.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        if (!im.isInstancedMesh) return;
        im.geometry.dispose(); materials.add(im.material as THREE.Material); im.dispose();
      });
    }
    for (const m of materials) m.dispose();
    this.ornamentLod.levels.length = 0;
    this.kindMeshes.clear(); this.slotsByKind.clear();
  }

  /** Visible ornament instances in each ornament LOD level (for checks). */
  ornamentCounts() {
    return { children: this.ornamentLod.children.length, levels: this.ornamentLod.levels.map((l) => l.object.children.reduce((n, c) => n + (c as THREE.InstancedMesh).count, 0)) };
  }

  /**
   * Tell the scene which part of the canvas is not covered by the header and the panel. A focused
   * slot is projected into the centre of that area and framed to fit its height.
   */
  setObstructions(headerBottom: number, panel: { left: number; top: number; width: number } | null) {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    let x1 = w, y1 = h;
    if (panel && panel.width > 0) { if (panel.width >= w * 0.6) y1 = Math.max(headerBottom + 80, panel.top); else x1 = Math.max(80, panel.left); }
    this.visible = { x0: 0, y0: Math.max(0, headerBottom), x1, y1 };
    this.applyViewOffset();
  }

  private applyViewOffset() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, v = this.visible;
    if (!this.focused || !v) { this.camera.clearViewOffset(); return; }
    const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
    this.camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
  }

  /** Where a world point lands on the canvas in CSS px (for checks). */
  project(x: number, y: number, z: number) {
    this.camera.updateMatrixWorld();
    const p = new THREE.Vector3(x, y, z).project(this.camera), r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  setPickEmpty(on: boolean) { this.pickEmpty = on; if (this.markers) this.markers.visible = on; }

  setPreview(slot: number | null, kind: number, color: number) {
    if (this.preview) { this.scene.remove(this.preview); this.preview.geometry.dispose(); this.preview = null; }
    if (slot == null || !this.slots) return;
    const r = this.slots.slots[slot];
    const mat = kindMaterial(kind); mat.color.setHex(color).convertSRGBToLinear();
    mat.emissive = new THREE.Color(0x705010); mat.emissiveIntensity = 0.6;
    this.preview = new THREE.Mesh(kindGeometries(kind)[0], mat);
    this.preview.position.set(r[3], r[4], r[5]); this.preview.rotation.set(r[6], r[7], r[8]);
    this.preview.scale.setScalar(1.25);
    this.scene.add(this.preview);
  }

  /** Highlight a slot and fly the camera to it. */
  focusSlot(slot: number | null, fly = true) {
    if (slot == null || !this.slots) { this.highlight.visible = false; return; }
    const r = this.slots.slots[slot];
    const pos = new THREE.Vector3(r[3], r[4], r[5]);
    this.highlight.position.copy(pos);
    this.highlight.lookAt(pos.x * 2, pos.y, pos.z * 2);
    this.highlight.visible = true;
    if (!fly) return;
    const out = new THREE.Vector3(pos.x, 0, pos.z).normalize();
    // Frame about 0.5 model units above and below the slot inside the unobstructed height.
    const h = this.canvas.clientHeight || innerHeight, v = this.visible;
    const visFrac = v ? Math.max(0.15, (v.y1 - v.y0) / h) : 1;
    const dist = Math.min(4.5, Math.max(1.0, 0.5 / (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * visFrac)));
    this.controls.autoRotate = false;
    this.focused = true;
    this.applyViewOffset();
    this.controls.target.copy(pos);
    this.camera.position.copy(pos).addScaledVector(out, dist).add(new THREE.Vector3(0, dist * 0.18, 0));
    this.controls.update();
  }

  resetView() { this.focused = false; this.applyViewOffset(); this.controls.target.set(0, 5, 0); this.camera.position.set(0, 6.2, 17); this.controls.update(); }

  /** Map a screen point to a slot: Raycaster builds the ray, pickSlot resolves it (same at every LOD). */
  pickAt(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.pickRay(this.raycaster.ray);
    if (hit) this.onPick(hit.slot, hit.sold);
  }

  /** `level` is accepted for checks and ignored: picking never depends on the drawn LOD. */
  pickRay(ray: THREE.Ray, _level?: number): { slot: number; sold: boolean } | null {
    if (!this.slots) return null;
    const sold = new Set(this.soldSlots);
    const candidates: number[] = this.pickEmpty ? Array.from({ length: this.slots.count }, (_, i) => i) : this.soldSlots;
    const slot = pickSlot([ray.origin.x, ray.origin.y, ray.origin.z], [ray.direction.x, ray.direction.y, ray.direction.z], this.slots.slots, candidates);
    return slot == null ? null : { slot, sold: sold.has(slot) };
  }

  stats(): SceneStats {
    return { drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, lod: this.treeLod.getCurrentLevel() };
  }

  private addWarmLights() {
    const n = 420, geo = new THREE.SphereGeometry(0.03, 6, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc469 });
    const im = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const t = i / n, y = 0.9 + t * 9.2, r = (1 - t) * 2.45 + 0.15, a = t * Math.PI * 2 * 9;
      m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r); im.setMatrixAt(i, m);
    }
    this.scene.add(im);
  }

  private addGifts() {
    const colors = [0x0d6b46, 0xc99a2e, 0x7a1222, 0x0f3d2c, 0xe6c25a, 0x173f6b];
    const ribbon = new THREE.MeshStandardMaterial({ color: 0xffd36b, metalness: 0.9, roughness: 0.25 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, r = 2.2 + (i % 3) * 0.55, s = 0.45 + ((i * 37) % 5) * 0.08;
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.8, s), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.5, metalness: 0.1 }));
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.82, s * 0.14), ribbon);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.14, s * 0.82, s * 1.02), ribbon);
      g.add(box, b1, b2); g.position.set(Math.cos(a) * r, s * 0.4, Math.sin(a) * r); g.rotation.y = a * 1.7;
      this.scene.add(g);
    }
  }

  private addTopper() {
    const geo = new THREE.ExtrudeGeometry(starShape(0.42, 0.18), { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).center();
    const star = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffcf5a, metalness: 1, roughness: 0.2, emissive: 0xffa21a, emissiveIntensity: 0.55 }));
    star.position.set(0, 11.05, 0);
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#1a1203"; ctx.font = "700 84px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("IMD", 128, 68);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
    label.position.set(0, 11.03, 0.1);
    const back = label.clone(); back.rotation.y = Math.PI; back.position.z = -0.1;
    this.scene.add(star, label, back);
  }

  private makeSnow() {
    const n = 1600, pos = new Float32Array(n * 3);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { pos[i * 3] = (rnd() - 0.5) * 30; pos[i * 3 + 1] = rnd() * 16; pos[i * 3 + 2] = (rnd() - 0.5) * 30; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false }));
  }

  private resize = () => {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyViewOffset();
  };

  private last = performance.now();
  private loop = () => {
    if (!this.running) return;
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000);
    this.frameTimes.push(now - this.last); if (this.frameTimes.length > 600) this.frameTimes.shift();
    this.last = now;
    if (!this.reducedMotion) {
      const p = this.snow.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * 0.6; if (y < 0) y += 16; p.setY(i, y); }
      p.needsUpdate = true;
      if (this.preview) this.preview.rotation.y += dt * 1.2;
    }
    this.controls.update();
    this.treeLod.update(this.camera);
    this.ornamentLod.update(this.camera);
    this.renderer.info.reset();
    this.renderer.info.autoReset = false;
    this.composer.render();
  };

  dispose() { this.running = false; cancelAnimationFrame(this.frame); removeEventListener("resize", this.resize); this.controls.dispose(); this.ktx2?.dispose(); this.renderer.dispose(); }
}
