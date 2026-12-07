# DESIGN.md: IMD Christmas Tree site

Placed in docs/ because this assignment may write only web/, dist/ and docs/ (the brief asked for the repository root).

- Tokens (web/src/styles.css): --bg #020604, --surface rgba(6,18,12,.92), --surface-2 #0c2218, --line #1f4434, --text #eef3ee, --muted #a9bcb0, --emerald #19a874, --gold #f2c14e, --danger #ff8a80, radius 10px (panels 14px).
- Typography: system-ui sans; ui-monospace for addresses/hashes only. Scale 13 / 15 / 17 / 20 px; weights 400, 600, 700 (h1 is heaviest).
- Components: header (brand + one Connect / Switch / Disconnect control); wallet sheet = native modal `<dialog>` in the top layer (backdrop rgba(0,0,0,.6), 48px rows, Escape/backdrop/× close, Tab cycles inside, focus returns to Connect; centred on desktop, full-width bottom sheet under 760px); panel with wrapping tabs (Hang, Find, Wish, Account, Rules, Owner/Judge, Export); Hang form grid `.grid-hang`: Type spans the full row so "Name, price ETH" is never clipped, Color and Slot share the next row, the Hang heading is visually hidden (`.sr-only`); cards for selected ornament and transaction status (pending, replaced, cancelled, reverted, done); notes under each action give the blocking reason, sale state first, then wallet; buttons (rest/hover/active/disabled/focus-visible 2px ring).
- Scene: full-screen WebGL canvas; when a slot is focused the camera's view offset centres it in the area the header and panel leave uncovered (above the bottom sheet on phones, left of the panel on desktop) and the zoom is chosen to fit that height; the overview stays centred.
- Responsive: desktop panel is a 380px column on the right; at <=760px it becomes a bottom sheet (max 60dvh) so the tree, status and Buy button share the first screen at 390x844 (Buy measured at y=764). No horizontal scroll measured at 320 and 390.
- Motion: auto-orbit, falling snow and preview spin are disabled under prefers-reduced-motion; CSS transitions limited to color properties.
- Share card: og.png is a 1200x630 render of the scene with the whole tree and topper, controls hidden.
