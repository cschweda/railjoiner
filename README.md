![railjoiner: plan the layout, build the benchwork, run the trains. A track plan drawn as a line diagram.](brand/og-image.png)

# Railjoiner

[railjoiner.com](https://railjoiner.com) · A free, open source, browser-based planner for N-scale model railroad layouts: lay track, check the benchwork, shape foam terrain, add scenery, get a shopping list with real part numbers, then run trains on it with modeled power packs and a view from the cab.

**Status: version 0.1.0, live at [railjoiner.com](https://railjoiner.com).** Lay sectional and flex track in Atlas Code 80 or Kato Unitrack (Atlas Code 55 and Peco Code 55 are there as short, unverified lists), with heights, grades and a list of layout checks. Get a parts list with part numbers and packs to buy, and a benchwork frame with a cut list. Start from any of 50 premade layouts, from 2 × 4 ft to 5 × 9 ft and L and U shapes, each with suggested scenery. Wire the plan and run up to four trains on it in DC with one or more power packs and block switches, or in DCC, seen from above, from trackside in 3D, or from the cab. Add foam hills, lakes, roads, buildings and trees, with tunnels, bridges and grade crossings worked out for you, cutting templates to print, and a path-traced photo of the result. What is unverified, untested or left out is listed in `docs/PROGRESS.md`.

## What is here

| Path | What it is |
|---|---|
| `docs/DESIGN.md` | The design document: goals, stack, storage, layout document, catalogs and buying, premade layouts, benchwork, foam terrain, run mode, rendering tiers, accessibility, phases, decisions. It wins where documents disagree. |
| `docs/BENCHWORK.md` | Benchwork guide: eight ways to support a layout, from a plywood slab on the floor to a wall shelf, with measurements. Source text for the in-app tips. |
| `docs/UI.md` | The chosen look ("Line diagram"): principles, color and type tokens, contrast, focus, the Nuxt UI mapping, notes on each screen. |
| `docs/KICKOFF_PROMPT.md` | The prompt to paste into Claude Code to build Phase 1, the 2D track editor. |
| `brand/og-image.png` | The social sharing image, 1200 × 630, dark. `brand/og-image.html` is its source; open it at 1200 × 630 and screenshot to regenerate. |
| `ui/` | Four static HTML reference screens: `layouts.html`, `plan.html`, `scenery.html`, `run.html`. Open them in a browser. |
| `apps/web/` | The Nuxt app: landing page, track editor and parts list. |
| `packages/engine/` | Geometry, the track graph, the layout document, undo and the parts list, in plain TypeScript with no DOM. |
| `packages/render3d/` | The 3D view: Three.js scene, track meshes and cameras. Loaded on demand. |
| `packages/layouts/` | Premade layouts, generated from step lists and checked by test. |
| `packages/catalogs/` | Track catalogs as JSON, one file per track system, with their tests. |
| `docs/PROGRESS.md` | What is done, what is next, and decisions made while building. |

## Getting started

```sh
nvm use            # Node 24, from .nvmrc
pnpm install
pnpm dev           # the app, at http://localhost:3000
```

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests for the engine and the catalogs, including the closed-loop geometry tests. |
| `pnpm build` | Generates the static site into `apps/web/.output/public`. |
| `pnpm e2e` | Accessibility checks and the keyboard-only walkthrough, against the built site. Run `pnpm build` first, and `pnpm --filter @railjoiner/web exec playwright install chromium` once. |
| `pnpm budget` | Checks the first-load JavaScript and CSS against the 400 KB budget, and that the 3D view is not loaded up front. |
| `pnpm lint`, `pnpm typecheck`, `pnpm format` | The usual. |

All work is batched on the `staging` branch, which Netlify deploys for free; `main` is production and is only updated on the owner's say-so.

## Sharing image

`brand/og-image.png` is copied to `apps/web/public/`, and `apps/web/nuxt.config.ts` sets these tags:

```html
<meta property="og:title" content="railjoiner">
<meta property="og:description" content="Plan an N-scale layout, build the benchwork, run the trains. Free and open source, in your browser.">
<meta property="og:url" content="https://railjoiner.com/">
<meta property="og:image" content="https://railjoiner.com/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="railjoiner: plan the layout, build the benchwork, run the trains. A track plan drawn as a line diagram.">
<meta name="twitter:card" content="summary_large_image">
```

## Planned stack

Nuxt 4, Nuxt UI v4 and pnpm for the app shell, generated as a static site for Netlify: a prerendered landing page, and the app itself client-only. A plain TypeScript engine package for geometry, electrical and physics. SVG for the 2D editor, Three.js for 3D. Local-first storage in the browser, in millimeters, with file export. No server, no droplet, no accounts. Heavy assets (3D models, textures, the 3D code itself) load on demand.

## Before the first public release

- Check every part number and dimension in the catalogs against the makers' current catalogs, and clear every `"verified": false`.
- Review the use of maker names and part numbers; no maker or railroad logos are used.

## License

MIT. See `LICENSE`.
