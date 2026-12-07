# IMD Christmas Tree web app

Install: `npm ci` in web/. Rebuild assets (model LODs + slot file): `npm run slots`. Build: `npm run build` (typecheck, Vite export to ../dist, then dist/imd-deployment.json). Tests: `npm test`; browser checks: `IMD_PLAYWRIGHT=<playwright index.mjs> node tests/e2e/run.mjs <outDir>`. Preview: `npm run preview` or any static server over dist/.

Configuration: deployment values come only from web/deployment/handoff.json and network.json, emitted into dist/imd-deployment.json, which the app fetches at runtime. Presentation constants are in src/config.ts. No keys or private RPCs. Fixtures: append `#fixture=0|100|10000` (labelled synthetic data). Validation notes: ../docs/frontend-validation.md; design: ../docs/DESIGN.md.
