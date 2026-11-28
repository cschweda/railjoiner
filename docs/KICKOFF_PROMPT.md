# Kickoff prompt for Claude Code

Switch to the `staging` branch, open Claude Code at the repository root and paste the block below.

```
You are starting a new open source project: a free, browser-based N-scale model railroad
layout planner, named Railjoiner (railjoiner.com), MIT licensed. The full design is in
docs/DESIGN.md, the look is specified in docs/UI.md, and ui/ holds four static HTML
reference screens (layouts, plan, scenery, run). Read both documents completely and open
the plan and layouts screens before you write any code.

Precedence: docs/DESIGN.md wins over docs/UI.md, which wins over the mockups. If this
prompt and docs/DESIGN.md disagree, stop and ask.

## Your task: Phase 1 only (the 2D track editor, sectional track)

Build Phase 1 from section 12 of the design. Do not start flex track, elevation editing,
benchwork, premade layouts, wiring, run mode, 3D, terrain or scenery. Where Phase 1 code
needs to leave room for them (the layout document schema, heights on connection points,
gaps), follow section 3 of the design, but implement nothing beyond Phase 1.

## Stack (fixed)

- pnpm workspace monorepo.
- apps/web: Nuxt 4, Nuxt UI v4, TypeScript strict, static output (`nuxt generate`) for
  Netlify. `/` is a prerendered landing page; the app is under `/app/**` with
  `ssr: false` by route rule.
- packages/engine: plain TypeScript. No Vue, no DOM, no Three.js. Vitest.
- packages/catalogs: JSON catalog files plus a Zod schema and a validation test.
- The 2D editor canvas is SVG, mounted in a client-only component. Do not keep per-frame
  or per-drag state in Pinia or Vue refs; the engine owns the document and emits
  committed changes, and the shell holds a snapshot in a shallowRef.

## Build order

Work in this order. Finish and test each step before the next. Commit after each.

1. Workspace scaffold, lint, format, Vitest, Playwright with axe-core, a CI workflow that
   runs tests and builds.
2. packages/engine geometry: vectors, poses, lines, arcs, and the tolerance module
   (EPS, snap distance, join slack) from "Tolerances" in the design.
3. packages/engine pieces: the plain-data piece model from "Pieces" in the design
   (connection points, segments, routes, rails), plus the constructors straight, curve,
   turnout and crossing that generate it.
4. packages/engine track graph: place a piece, attach a chosen connection point to an
   open end, derive joints (never store them), detect open ends, detect a closed loop,
   list joints that use slack.
5. Layout document: types and Zod schema matching section 3 of the design. Collections
   are maps keyed by id. Strict validation for track, benchwork.outline and top-level
   fields; wiring, terrain, scenery and roster pass through untouched. Version field,
   a migration runner with one fixture test, serialize, parse, and an undo/redo stack
   of patches.
6. packages/catalogs: Atlas Code 80 and Kato Unitrack, each with a catalogVersion. Start
   with only the pieces needed for an oval with a passing siding in each system. Every
   entry has maker, line, partNumber, name, nominal, geometry in millimeters and pack
   size. Mark every part number and dimension you are not certain of with
   "verified": false. Do not guess silently.
7. Parts list in the engine: pieces used, packs to buy (round up per part), rail joiners
   counted from joints where the track system needs them, minus owned inventory, with a
   buy URL from a template (web search by default). No set or assortment logic yet.
8. apps/web editor: palette showing part numbers; add a piece to the selected open end
   with a ghost preview, F to cycle how it attaches, Enter or click to place; drag with
   snapping; rotate; delete; select; pan and zoom; undo and redo. Implement the keyboard
   model in section 10 of the design, including the single tab stop and the pieces
   table.
9. Parts list panel, opened from the index column: a real table with part number, name,
   quantity used, packs to buy, an "own it" control, a buy link per line, copy as text
   and CSV export.
10. Save and load, following "Storage and data safety" in the design: IndexedDB autosave
    with a few kept versions, navigator.storage.persist(), separate layout, inventory
    and session stores, one writer per layout across tabs, and export and import of a
    .layout.json file.

## Rules

- Units: store millimeters and degrees; show inches by default with a millimeter
  setting. The display unit is a setting, not part of the document.
- Geometry must be exact. A closed oval built from one catalog's sectional pieces must
  close within EPS in tests. Write that test first for each catalog. Join slack is for
  real-world plans, never for making these tests pass.
- Accessibility is a requirement, not a later pass: WCAG 2.1 AA for all UI; every editor
  action has a keyboard path; the parts list is a real table; visible focus as specified
  in docs/UI.md. CI runs axe-core on each screen in both themes and a Playwright test
  that completes the "Done means" walkthrough with the keyboard alone.
- Look and feel: follow docs/UI.md ("Line diagram"), including its Contrast, Focus and
  Nuxt UI sections. The files in ui/ are reference mockups, not production code: match
  their look, do not copy their inline styles. Put the color and type tokens in one
  stylesheet as CSS custom properties with dark as the default theme and a light
  toggle. There are no blocks in Phase 1, so draw all track in the heavy line style.
  Use the accent only where docs/UI.md allows it.
- Devices: desktop and tablet from 768 px. On a phone the editor shows the
  "open this on a larger screen" note; the parts list still works.
- Hosting is Netlify static hosting only. No backend, no serverless or edge functions,
  no droplet, no accounts, no affiliate links, no stored prices. The only analytics is
  the cookieless Plausible script, on the production site only. Add a
  netlify.toml with the build command, publish directory and cache headers.
- Git: commit and push everything to the staging branch (free Netlify branch deploys).
  Never push to or merge into main, and never
  trigger a production deploy, unless I say so. Do not add AI co-author trailers to
  commits.
- Assets on demand: follow "Assets on demand" in the design. Each track system catalog
  is a separate JSON file loaded when selected. Nothing heavy goes in the initial bundle.
  Add a CI check for the app route's initial bundle budget (400 KB compressed).
- No maker logos or railroad logos anywhere.
- Do not copy data or code from GPL projects (XTrackCAD included). Enter track geometry
  from the makers' published dimensions.
- Small, reviewable commits with clear messages. Keep a short docs/PROGRESS.md listing
  what is done, what is next, and any decision you made that the design did not cover.

## Before you write code

Reply with: (1) a summary of Phase 1 in your own words, (2) the file tree you intend to
create, (3) any ambiguity or conflict you found in docs/DESIGN.md, and (4) the catalog
facts you will need me to verify. Then wait for my go-ahead.

## Done means

- `pnpm test` passes, including closed-loop geometry tests for both catalogs.
- CI passes the axe-core checks and the keyboard-only Playwright walkthrough.
- `pnpm build` produces a static site that deploys to Netlify.
- I can open the app, build an oval with a passing siding in Atlas Code 80, reload the
  page and find it still there, and export a parts list with part numbers and buy links.
- The same can be done with the keyboard alone.
```

## Why the prompt is shaped this way

- **Phase 1 only.** The design is large. Naming the stopping point keeps the first session from sprawling into flex track or 3D.
- **Ordered steps with tests first.** Geometry errors compound, so the closed-loop test is the acceptance gate for each catalog.
- **"verified": false.** Part numbers and dimensions are where a model is most likely to be confidently wrong. The flag makes uncertainty visible in the data.
- **Plan before code.** The opening reply surfaces misreadings of the design while they are still cheap to fix.
- **A concrete "done".** The last section is something you can check by hand in five minutes, and CI checks the keyboard and accessibility parts every time.
- **Staging, not main.** A production build costs 15 Netlify credits; branch deploys are free.
