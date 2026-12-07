# DESIGN.md: IMD Christmas Tree site

Placed in docs/ because this assignment may write only web/, dist/ and docs/ (the brief asked for the repository root).

- Tokens (web/src/styles.css): --bg #020604, --surface rgba(6,18,12,.92), --surface-2 #0c2218, --line #1f4434, --text #eef3ee, --muted #a9bcb0, --emerald #19a874, --gold #f2c14e, --danger #ff8a80, radius 10px (panels 14px).
- Typography: system-ui sans; ui-monospace for addresses/hashes only. Scale 13 / 15 / 17 / 20 px; weights 400, 600, 700 (h1 is heaviest).
- Components: header (brand + one Connect / Switch / Disconnect control), wallet sheet (48px rows, bottom sheet under 760px, Escape/backdrop/× close, focus returns to opener), panel with wrapping tabs (Hang, Find, Wish, Account, Rules, Owner/Judge, Export), cards for selected ornament and transaction status, buttons (rest/hover/active/disabled/focus-visible 2px ring).
- Responsive: desktop panel is a 380px column on the right over the full-screen WebGL canvas; at <=760px it becomes a bottom sheet (max 60dvh) so the tree, status and Buy button share the first screen at 390x844 (Buy button measured at y=730). At <=360px the form grid drops to two columns. No horizontal scroll measured at 320 and 390.
- Motion: auto-orbit, falling snow and preview spin are disabled under prefers-reduced-motion; CSS transitions limited to color properties.
