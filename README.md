![railjoiner: plan the layout, build the benchwork, run the trains. A track plan drawn as a line diagram.](brand/og-image.png)

# Railjoiner

[railjoiner.com](https://railjoiner.com) · A free, open source, browser-based planner for N-scale model railroad layouts: lay track, check the benchwork, shape foam terrain, add scenery, get a shopping list with real part numbers, then run trains on it with modeled power packs and a view from the cab.

**Status: design stage.** Nothing here runs yet. This repository holds the design, the chosen UI direction and a kickoff prompt for building Phase 1.

## What is here

| Path | What it is |
|---|---|
| `docs/DESIGN.md` | The design document: goals, stack, storage, layout document, catalogs and buying, premade layouts, benchwork, foam terrain, run mode, rendering tiers, accessibility, phases, decisions. It wins where documents disagree. |
| `docs/BENCHWORK.md` | Benchwork guide: eight ways to support a layout, from a plywood slab on the floor to a wall shelf, with measurements. Source text for the in-app tips. |
| `docs/UI.md` | The chosen look ("Line diagram"): principles, color and type tokens, contrast, focus, the Nuxt UI mapping, notes on each screen. |
| `docs/KICKOFF_PROMPT.md` | The prompt to paste into Claude Code to build Phase 1, the 2D track editor. |
| `brand/og-image.png` | The social sharing image, 1200 × 630, dark. `brand/og-image.html` is its source; open it at 1200 × 630 and screenshot to regenerate. |
| `ui/` | Four static HTML reference screens: `layouts.html`, `plan.html`, `scenery.html`, `run.html`. Open them in a browser. |

## Getting started

```sh
nvm use            # Node 24, from .nvmrc
git switch staging
```

Then open Claude Code in this folder and paste the block from `docs/KICKOFF_PROMPT.md`. It asks for a plan first and builds only Phase 1. All work is batched on the `staging` branch, which Netlify deploys for free; `main` is production and is only updated on the owner's say-so.

## Sharing image

Copy `brand/og-image.png` to the site's public folder and add:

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
