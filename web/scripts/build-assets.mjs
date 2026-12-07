// Builds the bundled 3D assets and the versioned slot file from the pinned Balsam Fir source.
//   node scripts/build-assets.mjs
// Input:  assets-src/balsam-fir.glb ("Balsam Fir" by vinish.dev, CC BY 4.0), SHA-256 checked below.
// Output: public/models/balsam-fir-lod0.glb  full geometry, meshopt-compressed (EXT_meshopt_compression),
//                                             KTX2 textures (KHR_texture_basisu)
//         public/models/balsam-fir-lod1.glb  distant-view LOD: needles and cones simplified, the woody
//                                             Trunk mesh (branches the slots hang on) kept unsimplified
//         Textures in both LODs: bark colour ETC1S; needle colour+alpha and bark normal map UASTC.
//         public/slots/slots-v1.json         10,000 branch-attached ornament records, IDs 0-9999
// Every step is deterministic: running it twice gives the same bytes.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, simplifyPrimitive, weldPrimitive, dedup, prune } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { ktx2 } from "ktx2-encoder/gltf-transform";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

const SOURCE = "assets-src/balsam-fir.glb";
const SOURCE_SHA256 = "a0609f002e1603427765f3948b9fc891d5df4b16503a56df71ca4171d1b558b8";
const SLOT_COUNT = 10000;
const DROP = 0.055; // ornament centre hangs this far below its branch contact point (model units)
const sha = (b) => createHash("sha256").update(b).digest("hex");

const src = await readFile(SOURCE);
if (sha(src) !== SOURCE_SHA256 || src.length !== 1352012) throw new Error("balsam-fir.glb does not match the pinned digest");
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

// ---------- LODs ----------
// JPEG/PNG -> RGBA for the Basis encoder (pure JS, deterministic).
const imageDecoder = async (buf) => {
  const b = Buffer.from(buf);
  if (b[0] === 0x89 && b[1] === 0x50) { const png = PNG.sync.read(b); return { data: new Uint8Array(png.data), width: png.width, height: png.height }; }
  const img = jpeg.decode(b, { useTArray: true, formatAsRGBA: true }); return { data: img.data, width: img.width, height: img.height };
};
const KTX_COMMON = { imageDecoder, isKTX2File: true, generateMipmap: true, enableDebug: false };
const textureTransforms = [
  // bark colour: ETC1S (sRGB)
  ktx2({ ...KTX_COMMON, pattern: /^firBark$/, isUASTC: false, qualityLevel: 160, compressionLevel: 2, isInputSRGB: true, isSetKTX2SRGBTransferFunc: true }),
  // bark normal map: UASTC, linear, normal-map tuning, Zstandard supercompression
  ktx2({ ...KTX_COMMON, pattern: /^firBark_normal$/, isUASTC: true, isNormalMap: true, isInputSRGB: false, isSetKTX2SRGBTransferFunc: false, isPerceptual: false, needSupercompression: true, uastcLDRQualityLevel: 2 }),
  // needle colour + alpha cut-out: UASTC (sRGB) keeps the alpha edges clean
  ktx2({ ...KTX_COMMON, pattern: /^firNeedles$/, isUASTC: true, isInputSRGB: true, isSetKTX2SRGBTransferFunc: true, needSupercompression: true, uastcLDRQualityLevel: 2 }),
];

async function writeLod(ratio, out) {
  const doc = await io.readBinary(new Uint8Array(src));
  doc.getRoot().getAsset().extras = { modifiedBy: "IMD Christmas Tree build-assets.mjs", license: "CC BY 4.0", source: "https://vinish.dev/free-3d-models/conifers#balsam-fir" };
  if (ratio < 1) {
    // Only foliage and cones are simplified. The Trunk mesh carries the branches every slot hangs on,
    // so it stays identical in both LODs (branch contact and picking are the same at every distance).
    for (const mesh of doc.getRoot().listMeshes()) {
      if (mesh.getName() === "Trunk") continue;
      for (const prim of mesh.listPrimitives()) { weldPrimitive(prim); simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error: 0.004, lockBorder: true }); }
    }
  }
  await doc.transform(...textureTransforms);
  for (const t of doc.getRoot().listTextures()) if (t.getMimeType() !== "image/ktx2") throw new Error(`texture ${t.getName()} was not encoded to KTX2`);
  await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const bytes = await io.writeBinary(doc);
  await writeFile(out, bytes);
  return { path: out.replace(/^public\//, ""), bytes: bytes.length, sha256: sha(bytes) };
}
const lod0 = await writeLod(1, "public/models/balsam-fir-lod0.glb");
const lod1 = await writeLod(0.35, "public/models/balsam-fir-lod1.glb");

// ---------- slots: sampled on the woody branch triangles of the Trunk mesh ----------
const doc = await io.readBinary(new Uint8Array(src));
const prim = doc.getRoot().listMeshes().find((m) => m.getName() === "Trunk").listPrimitives()[0];
const P = prim.getAttribute("POSITION").getArray();
const I = prim.getIndices().getArray();

let s = 0x1ce5eed;
const rand = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Envelope radius by height from the branch geometry itself.
const BINS = 64, H = 10.6, env = new Float64Array(BINS);
for (let v = 0; v < P.length; v += 3) { const b = Math.min(BINS - 1, Math.max(0, Math.floor((P[v + 1] / H) * BINS))); env[b] = Math.max(env[b], Math.hypot(P[v], P[v + 2])); }
const envAt = (y) => env[Math.min(BINS - 1, Math.max(0, Math.floor((y / H) * BINS)))];

const tris = []; let total = 0;
for (let t = 0; t < I.length; t += 3) {
  const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
  const cx = (P[a] + P[b] + P[c]) / 3, cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, cz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
  const r = Math.hypot(cx, cz);
  if (cy < 0.9 || cy > 9.9 || r < 0.32 || r < 0.42 * envAt(cy)) continue; // outer half of each branch, not the bole
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const area = Math.hypot(nx, ny, nz) / 2;
  if (area <= 0) continue;
  total += area; tris.push({ a, b, c, cum: total });
}

const accepted = [];
const grid = new Map();
let minD = 0.075;
const key = (x, y, z) => `${Math.floor(x / 0.075)},${Math.floor(y / 0.075)},${Math.floor(z / 0.075)}`;
let tries = 0;
while (accepted.length < SLOT_COUNT) {
  if (++tries % 400000 === 0) minD *= 0.92;
  const target = rand() * total;
  let lo = 0, hi = tris.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid].cum < target) lo = mid + 1; else hi = mid; }
  const { a, b, c } = tris[lo];
  let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
  const x = P[a] + u * (P[b] - P[a]) + v * (P[c] - P[a]);
  const y = P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1]);
  const z = P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]);
  const hy = y - DROP;
  let ok = true;
  const gx = Math.floor(x / 0.075), gy = Math.floor(hy / 0.075), gz = Math.floor(z / 0.075);
  for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) for (let k = -1; k <= 1 && ok; k++) {
    for (const p of grid.get(`${gx + i},${gy + j},${gz + k}`) ?? []) if (Math.hypot(p[3] - x, p[4] - hy, p[5] - z) < minD) { ok = false; break; }
  }
  if (!ok) continue;
  const rec = [x, y, z, x, hy, z, 0, Math.atan2(x, z), 0];
  accepted.push(rec);
  const k = key(x, hy, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(rec);
}
// IDs run from the top of the tree down, then around the trunk.
accepted.sort((p, q) => q[1] - p[1] || q[7] - p[7]);
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const slotFile = {
  format: "imd-christmas-tree-slots",
  version: 1,
  count: SLOT_COUNT,
  model: {
    title: "Balsam Fir by vinish.dev",
    license: "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/",
    sourceUrl: "https://vinish-models.pages.dev/conifers/balsam-fir.glb",
    sourceSha256: SOURCE_SHA256,
    lods: [lod0, lod1].map(({ path, sha256 }) => ({ path, sha256 })),
  },
  convention: {
    units: "model units, 1 = 1 metre, tree base at origin, tree height 10.69",
    axes: "glTF: right-handed, +Y up, model frame of the source GLB with no transform applied",
    contact: "point on a Trunk-mesh branch triangle where the ornament's hook touches",
    position: `ornament centre, ${DROP} below the contact point`,
    rotation: "Euler XYZ radians; rotY turns the ornament to face away from the trunk",
    ids: "slot ID = array index, 0-9999, sorted from the top of the tree down",
  },
  fields: ["contactX", "contactY", "contactZ", "x", "y", "z", "rotX", "rotY", "rotZ"],
  slots: accepted.slice(0, SLOT_COUNT).map((p) => p.map(r4)),
};
const bytes = Buffer.from(JSON.stringify(slotFile));
await writeFile("public/slots/slots-v1.json", bytes);
console.log(JSON.stringify({ lod0, lod1, slots: { bytes: bytes.length, sha256: sha(bytes), minSpacing: minD, tries } }, null, 1));
