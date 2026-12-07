# IMD Christmas Tree web app

Install: `npm ci` in web/. Rebuild assets (model LODs + slot file): `npm run slots`. Build: `npm run build` (typecheck, Vite export to ../dist, then dist/imd-deployment.json). Tests: `npm test`; browser checks: `IMD_PLAYWRIGHT=<playwright index.mjs> node tests/e2e/run.mjs <outDir>`. Preview: `npm run preview` or any static server over dist/.

Configuration: deployment values come only from web/deployment/handoff.json and network.json, emitted into dist/imd-deployment.json, which the app fetches at runtime. Presentation constants are in src/config.ts. No keys or private RPCs. Fixtures: append `#fixture=0|100|10000` (labelled synthetic data). Validation notes: ../docs/frontend-validation.md; design: ../docs/DESIGN.md.

Assets: `npm run slots` (scripts/build-assets.mjs) rebuilds both GLB LODs from assets-src/balsam-fir.glb (meshopt geometry, KTX2 textures via the devDependency ktx2-encoder: bark ETC1S, needles and normal map UASTC; LOD1 keeps the Trunk unsimplified) and slots-v1.json. The Basis transcoder is copied same-origin into dist/basis/ by vite.config.ts. Rebuilding the assets changes slots-v1.json's digest, which the owner commits on chain.

Checks: `npm run typecheck`, `npx vitest run` (includes per-LOD branch contact on the exported GLBs, picking, cancellation), and the browser suite `IMD_PLAYWRIGHT=<playwright index.mjs> node tests/e2e/run.mjs <outDir> [flows,perf,og]` (set `IMD_VP=desktop` or `mobile` to run one fixture viewport), plus `IMD_PLAYWRIGHT=<playwright index.mjs> node tests/e2e/review-fixture.mjs`, which replays the revision-3 review findings against a fully mocked launched-contract RPC (no live chain, no signing). Results are recorded in docs/frontend-validation.md.
