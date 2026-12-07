import { sha256Hex } from "../lib";

export interface SlotFile {
  format: "imd-christmas-tree-slots";
  version: number;
  count: number;
  model: { sourceSha256: string; lods: { path: string; sha256: string }[] };
  convention: Record<string, string>;
  fields: string[];
  /** [contactX, contactY, contactZ, x, y, z, rotX, rotY, rotZ] per slot ID */
  slots: number[][];
}
export interface LoadedSlots { file: SlotFile; sha256: string }

/** Fetch the slot file and hash its exact bytes; the digest is compared with the contract's slotData. */
export async function loadSlots(url: string, fetcher: typeof fetch = fetch): Promise<LoadedSlots> {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`Slot file could not be loaded (${res.status})`);
  const bytes = await res.arrayBuffer();
  const file = JSON.parse(new TextDecoder().decode(bytes)) as SlotFile;
  if (file.format !== "imd-christmas-tree-slots" || file.slots.length !== file.count || file.count !== 10000) throw new Error("Slot file is malformed");
  return { file, sha256: await sha256Hex(bytes) };
}

/** Fixture ornaments for the clearly labelled performance fixtures (#fixture=0|100|10000). */
export function fixtureOrnaments(n: number) {
  const out: { slot: number; kind: number; color: number; owner: `0x${string}`; wish: string }[] = [];
  const palette = [0xc8102e, 0xffd36b, 0x0f8a5f, 0xf5f1e6, 0x1f5fbf, 0xb8860b, 0x7b2cbf];
  const step = n >= 10000 ? 1 : Math.max(1, Math.floor(10000 / Math.max(1, n)));
  for (let i = 0; i < n; i++) {
    const slot = (i * step) % 10000;
    out.push({ slot, kind: (i % 7) + 1, color: palette[(i * 3) % palette.length], owner: "0x000000000000000000000000000000000000f1c7", wish: `Fixture wish ${i}` });
  }
  return out;
}
