# Frontend validation (worker report)

Revision 3. It answers the second review (three findings, below); the revision-2 results that follow were re-run where stated. Every check below ran on this worker against the final source and the rebuilt export in `dist/`, unless the text says otherwise.

## Revision 3: review findings

Each finding was reproduced before it was fixed. The same Playwright script, `web/tests/e2e/review-fixture.mjs`, ran against the previously accepted export (from `git archive HEAD dist`) and against the rebuilt one. It uses Chromium 155 headless at 390×844, a fully mocked, launched Sepolia RPC whose slot commitment matches the bundled slot file, and a mocked EIP-6963 wallet that rejects every `eth_sendTransaction`. Nothing reached a real chain and nothing was signed.

| Finding | Before (HEAD export) | Fix | After |
|---|---|---|---|
| 304b… Clearing Slot during the availability check still opened the wallet | Reproduced: the old code simulated `buy` and sent `eth_sendTransaction` for the captured slot. A forced second click during the check also started a second check, which sent a second wallet request | `web/src/App.tsx` HangForm (`buy`, `checkSeq`, `inFlight`, `latest`). Each check has a sequence number. Any change to slot field, selection, type, colour, wish or referrer, or leaving the tab, invalidates it. After the read, the captured request is compared with the current form, its blocking reason and `busy` before `run`. While checking, Buy is disabled and the note reads "Checking slot availability…" | With the field cleared mid-check: 0 simulations, 0 wallet requests. A second click during the check: 1 `ornaments()` read. Control (form unchanged): exactly one `buy(4500, 1, 13111342, "", 0x0…0)` simulation and one wallet request |
| 76f0… The export could pair the old block hash with wishes from a replacement block | Reproduced: `wishCount`/`wishesPage` were read by block number (`0xbb8303`). The file downloaded with the 32×`aa` hash and the replacement block's text | `web/src/chain.ts` `readWishes(client, rt, {number, hash})`. Every read (deadline, policy digest and URI, count and every page) is an `eth_call` at `{blockHash, requireCanonical: true}` (EIP-1898). Afterwards `getBlock(number).hash` must still equal the hash, and the file's timestamp comes from that block. If the hash is refused (error or null result) or is no longer canonical, `BlockChangedError` aborts the download, and `ExportPanel` shows "The confirmed block changed. Refresh and download again." | Two fixture variants (node refuses the stale hash; node ignores the hash and serves the fork): every read carried `{blockHash: 0xaa…, requireCanonical: true}`, there were 0 downloads, and the message was shown. Control without a reorg: one download, hash 0xaa…, text "Warm coats for everyone" |
| 3548… The phone Connect sheet hid a wallet that had announced itself by EIP-6963 | Reproduced (Chromium with an iPhone user agent): no Review Wallet row when only EIP-6963 announced it | `web/src/wallet/ConnectSheet.tsx` and `open-in.ts`. Named EIP-6963 connectors are always listed. The generic "Browser wallet" row appears only when no named row represents it, and on phones only when `window.ethereum` exists. The "Open in …" links appear only on a phone with no usable provider | EIP-6963 only, and EIP-6963 plus `window.ethereum`: rows [Review Wallet, Coinbase Smart Wallet], and selecting it runs switch → add Sepolia → switch. Phone with no provider: 4 open-in links + Coinbase Smart Wallet. Desktop with no provider: unchanged |

In total, 15/15 checks pass on the rebuilt export. On the HEAD export, every finding check failed.

Public Sepolia RPC support for the EIP-1898 form was checked with curl against the three `network.json` endpoints:
- All three accept `{blockHash, requireCanonical: true}` for the head block's hash.
- For an unknown hash, publicnode answers -32001 "block not found" and sentio answers -32000 "header for hash not found". ethpandaops answers `result: null`, which `readerAtHash` treats as a refusal.

Unit tests: `web/tests/export-snapshot.test.ts` adds 4 tests for `readWishes`:
- all reads are hash-pinned
- the three kinds of node behaviour during a replacement each end in `BlockChangedError`

`npx vitest run`: 27/27 passed. `npm run typecheck` passed, and `npm run build` passed (14 assets).

Re-run on the rebuilt export:
- `web/tests/e2e/run.mjs` flows (live public Sepolia reads, mocked wallet): 29/29 passed.
- `taste.mjs`: 16/16 checks passed at 320, 390 and 1440 wide.

The perf and fixture runs were not repeated. Only the wallet sheet, the Buy note text and the export logic changed; the scene and assets did not.

Better Interface notes for this revision:
- **Writing:** the new states use the reviewer's exact wording ("Checking slot availability…", "The confirmed block changed. Refresh and download again.").
- **Accessibility:** the Buy note is the existing `role=status` region, so the checking state is announced.
- **UI:** the phone sheet no longer shows a dead "Browser wallet" row when no provider exists.
- No typography, colour or layout changes.

The fixture is a mock. The reorg behaviour of real nodes beyond the curl checks above was not observed live. The phone check ran in Chromium with an iPhone user agent, not WebKit or a real phone.


## What was built
- `web/` uses Vite 8, React 18, TypeScript, three 0.181.2 and wagmi 3/viem 2. The static export is in `dist/`. It uses a relative base and has 14 assets, about 4.5 MB. `dist/imd-deployment.json` is generated by `web/scripts/emit-manifest.mjs` from `web/deployment/handoff.json` and `network.json`, both copied unchanged from the assignment inputs. It is the app's only runtime source for chain, address, ABI path, RPCs, explorer and walletAddChain.
- ABI: `docs/abi/ImdChristmasTree.json` at source commit 24fbec68, copied to `dist/abi`. Its canonical keccak equals the handoff abiHash. The build and the unit tests both check this.
- Deployed contract on Sepolia, read through https://ethereum-sepolia-rpc.publicnode.com: code is present, owner() = feeBeneficiary() = 0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9, launched() = false, 0 ornaments, 0 wishes, slotData unset.
- Model: "Balsam Fir" by vinish.dev (CC BY 4.0). Source SHA-256 a0609f00…58b8 (1,352,012 bytes) is verified by `web/scripts/build-assets.mjs`. Modifications:
  - meshopt geometry compression in both LODs
  - KTX2 textures in both LODs (`KHR_texture_basisu`): bark colour is ETC1S; the needle colour+alpha and bark normal maps are UASTC with Zstandard
  - LOD1 simplifies only the needles and cones to 35%; the woody Trunk mesh is kept unchanged
  - ornaments, lights, gifts and the topper are added in the scene

  The page footer credits the model.
- KTX2 decoding: `GLTFLoader` uses `KTX2Loader` with `./basis/basis_transcoder.{js,wasm}`, which the Vite build copies same-origin from `three/examples/jsm/libs/basis`. The meshopt decoder is bundled same-origin.
- Slots: `web/public/slots/slots-v1.json` holds 10,000 records sampled on the Trunk branch triangles. It binds the source digest, the new LOD digests and the coordinate convention. SHA-256: **e8b16598b7864600bfb8335ce697cf065409d7954572bcf8b4aa48b835aadec7**. Purchases stay disabled until the contract's slotData equals this version and digest. The owner panel's "Commit this site's slot file" control sends the digest of the file the page loaded. The contract's slotData is still unset, so the new digest does not conflict with any on-chain commitment.

## Results

### Build, typecheck, unit tests
- `npm run build` (`tsc -b` + `vite build` + manifest): passed.
- `npm run typecheck`: passed.
- `npx vitest run` (revision 2): 23/23 passed; 27/27 in revision 3 with `tests/export-snapshot.test.ts`. This includes `tests/revision.test.ts`, which covers:
  - Each exported GLB is decoded (meshopt and quantization), and its Trunk triangles are transformed by the node's world matrix. Every slot-file contact point is checked against them.
    - LOD0: 0 misses out of 10,000 at 2 mm, worst contact 0.52 mm.
    - LOD1: 0 misses out of 10,000, worst contact 0.52 mm. Both LODs use the same 7,016 Trunk triangles.
  - Each LOD declares `KHR_texture_basisu`, and all three of its textures are `image/ktx2`. Each GLB's digest equals the one bound in the slot file.
  - Picking uses `pickSlot`, which tests the ray against spheres at the slot-file centres and never against LOD render meshes. The 200 radial rays from the fixture (10,000 ornaments) give the same slot at both LODs by construction:
    - 100 rays hit the intended slot.
    - The other 100 first enter a different ornament that stands in front on the same line, which is occlusion.
    - A ray aimed at slot 150 picks slot 150.
  - Replacement: a mined cancellation of `buy` ends in the terminal `cancelled` state ("Purchase cancelled in your wallet. No ornament was bought.") with the replacement's hash and block, never `done`. A different call in the same nonce also ends cancelled. A speed-up (`repriced`) completes.
  - The slot-field parser accepts 0–9999 in digits only.

### Browser checks
These ran in Playwright against `dist/` served under `/preview/` (`web/tests/e2e/run.mjs`, Chromium 155.0.8059.12 headless, SwiftShader software WebGL, emulated viewports). Chain reads went to the real public Sepolia RPC.

**Flows: 29/29 passed.**
- Live confirmed-block reads.
- At 390×844 the Buy button is on the first screen (y=764).
- No horizontal scroll at 320 or 390.
- The Type control spans the row (356 px, "Bauble, 0.001 ETH" not clipped).
- Wallet dialog:
  - It opens as a native modal `<dialog>` in the top layer. Every wallet row's centre hit-tests to that row.
  - It is bottom-aligned on phones.
  - 12 Tab presses stay inside it.
  - Escape closes it and returns focus to Connect.
- Slot field: after typing 4500, the slot is selected and focused. Its projection is (195, 201), above the panel top at 338, and hit-tests to the canvas. Changing the field to 10000 marks it invalid and clears the selection, and clearing the field clears it too. Buy stays disabled.
- The sale-state reason is shown before the wallet reason on Buy and on Wish.
- EIP-6963 wallet listed by name. Switching gives switch → 4902 → `wallet_addEthereumChain` with the network.json params → switch.
- An owner transaction is reported from a synthetic intercepted receipt's event.
- A wallet rejection is reported. A simulation revert is shown before signing.
- No console errors.

**Fixtures: 8/8 checks passed.** Every run is labelled "Fixture: N synthetic ornaments, not chain state".
- LOD refresh at camera distance 25 with the far ornament LOD active:
  - With one ornament: two groups, [1,1] instances.
  - After a zero-ornament replacement snapshot: two groups, [0,0].
  - After two refreshes: two groups.
- Picking at both LODs: 200/200 rays give the same slot.

### Fixture measurements
All six runs used software rendering in emulated viewports, not a real device. Each run used a fresh browser context with no cache.

How each column was measured:
- **Load:** from navigation until the tree and slots finished loading.
- **Transferred:** the sum of the same-origin `encodedBodySize` from Resource Timing.
- **Orbit:** the frame times during 4 s of auto-orbit at 6× speed, given as median / p95.
- **Close-up:** after `focusSlot` on a branch. Screenshots were kept outside the repository.
- **Memory:** `performance.memory` and `navigator.deviceMemory`, plus three.js `renderer.info.memory`.

| Viewport | Ornaments | Load | Transferred | Orbit frame median / p95 | Draw calls | Triangles | Branch close-up | Memory |
|---|---|---|---|---|---|---|---|---|
| 1440x900 | 0 | 6.6 s | 4.28 MiB | 450 / 577 ms (8 frames) | 50 | 47,442 | 770 / 827 ms, 26 calls, 34,558 tris | 23 / 3586 MB heap, deviceMemory 32 GB, 49 geometries, 20 textures |
| 1440x900 | 100 | 10.3 s | 4.28 MiB | 486 / 1212 ms (6 frames) | 57 | 53,166 | 1589 / 1589 ms, 24 calls, 60,706 tris | 22 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |
| 1440x900 | 10,000 | 9.6 s | 4.28 MiB | 508 / 1433 ms (6 frames) | 57 | 618,862 | 456 / 456 ms, 28 calls, 2,538,790 tris | 26 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |
| 390x844 | 0 | 5.7 s | 4.28 MiB | 148 / 1074 ms (11 frames) | 50 | 47,442 | 409 / 912 ms, 26 calls, 34,558 tris | 26 / 3586 MB heap, deviceMemory 32 GB, 49 geometries, 20 textures |
| 390x844 | 100 | 6.8 s | 4.28 MiB | 446 / 942 ms (7 frames) | 57 | 53,166 | 1179 / 1179 ms, 28 calls, 72,522 tris | 28 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |
| 390x844 | 10,000 | 6.9 s | 4.28 MiB | 721 / 1213 ms (5 frames) | 57 | 618,862 | 1292 / 1292 ms, 28 calls, 2,538,790 tris | 28 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |

How to read the table:
- Frame times come from a CPU software rasteriser and only a few frames, so they say nothing about GPU devices. Only the draw calls, triangles, bytes and memory carry over to real devices.
- SwiftShader exposes no ETC/ASTC/BC formats, so KTX2Loader transcoded the textures to RGBA32 here.
- The 10,000-ornament close-up draws every ornament at near detail (2.5 M triangles). The ornament LOD switches by distance from the tree centre, not per instance.

### Design-critic probe
`taste.mjs` ran against the final export at 320, 390 and 1440 wide: 16/16 checks passed. These were render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion and share. The 390 screenshot shows the brand, Connect, the ornament count, the sale state, the Hang form and Buy on the first screen.

### Share card
`og.png` is now a 1200×630 capture of the scene. It shows the whole tree and the IMD topper with the panel and Connect hidden, from `#fixture=0` with no synthetic ornaments. `og:image` stays relative until the live URL is known.

## Better Interface review (six domains)
These findings came from reading the code, plus the rendered checks above. Fixed in this revision:
- **UI/accessibility:**
  - The Connect sheet painted behind the panel, and focus could leave it. It is now a native modal dialog with a Tab cycle (`web/src/wallet/ConnectSheet.tsx:22-27`, `:45-54`).
  - The slot field disagreed with the selection. The field is now the source for the purchase, with `aria-invalid` and a message (`web/src/App.tsx`, HangForm).
- **Layout:**
  - The Type select clipped its price. Type now spans its row (`web/src/styles.css` `.grid-hang`).
  - The focused slot was hidden under the panel. The camera's view offset now centres it in the unobstructed area (`web/src/scene/TreeScene.ts` `setObstructions`/`applyViewOffset`).
  - The Hang heading is visually hidden so Buy stays on the first screen (`.sr-only`).
- **Writing:** the sale state now comes before the wallet instruction. A failed slot check says "Could not check this slot. Try again." A mined cancellation says what did not happen.
- **Typography and colour:** no changes. The scale is 13/15/17/20, with weights 400/600/700. The probe's contrast check passed.

Limitations:
- The browser runs used SwiftShader.
- No screen reader or native zoom test.
- WebKit and real phones were not run on this worker.

## Not exercised
- No real transactions were broadcast, because the contract is unlaunched. Purchases, wishes, claims, refunds, settlement, slot races and reorgs are untested on chain.
- The cancellation path is unit-tested with a stubbed client, not with a real wallet.
- Buy enabled and the slot re-check were browser-tested only against the mocked launched-contract fixture (`review-fixture.mjs`). The live contract is unlaunched. The re-check failure message ("Could not check this slot") has no browser test.
- The block-hash-pinned export was tested against a mocked reorg and curl probes of the public RPCs. No live reorg was observed.
- Not exercised either:
  - two-browser reconciliation
  - real devices
  - the tenderly RPC from the final origin
  - hosting, the IPFS CID and the HTTPS URL
  - Swarm judging
