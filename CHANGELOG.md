# Changelog

All notable changes to Railjoiner are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project will follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once there is a release.

## [Unreleased]

### Added
- **Settings and About**, modeled on Drafter's: a Settings dialog for units, theme and shop links; an About menu with the version (0.1.0), the build, the system and browser, and the source on GitHub.
- **Report a problem and Suggest an idea**, sent from the app by email through a Netlify Function and Resend, or as a GitHub issue where that is not set up. Both include the version, system and browser automatically.
- **Kato #4 turnouts and eight yard layouts built on them:** the 20-220 and 20-221 turnouts and the 20-160 curve, which set tracks 33 mm apart, and with them Kato yards for a 2 × 4 ft board, a coffee table, 30 × 60 in, 3 × 6 ft, a door, 4 × 8 ft, 5 × 9 ft and a shelf, for 58 layouts in 66 files. The turnout's 126 mm length is from memory and unverified.
- **Eleven more layouts**, including more complex ones (a twice-around with yard and passing siding; double-track mains with two yards; Kato double-track plans with crossover and sidings), for 50 layouts in 58 files.
- **Three more coffee-table layouts** (figure 8, two-train double-track with crossover, oval with yard), for 41 layouts in 47 files. Kato's 216 mm radius curve added.
- A new project starts on the layouts screen.
- **Three more designs:** a folded dogbone for 4 × 8 ft, and the L continuous loop and L loop with spur in Kato Unitrack, for 38 layouts in 44 files.
- A photo can be rendered from the run screen, with the trains in it. The drawing menus open from a button as well as by right-click.
- The browser tests run in Firefox and WebKit as well as Chromium.
- **Seven more layouts by board size:** 30 × 60 in, 3 × 6 ft, 4 × 6 ft and 5 × 9 ft in Atlas, and 3 × 6 and 4 × 8 ft double-track plans in Kato, for 35 layouts in 41 files.
- **Coffee tables as shadow boxes:** two 24 × 48 in coffee-table layouts, and for a coffee table built from scratch the benchwork view lists the sides, the ledge and the tempered glass top, with 5 to 8 in clear under the glass.
- **Right-click menus** on the plan, scenery, benchwork and run drawings, in place of the browser's menu, with keyboard access on the plan.
- **Suggested scenery** for every premade layout, shown in the library preview, with a switch to leave it behind.
- **Four layouts by board size:** two for a 4 × 8 ft sheet (twice around with yard; double-track main with yard) and two for a 2 × 4 ft board.
- **Phase 7: photo render, DCC, more packs, two more catalogs.** "Render a photo" path-traces the 3D view and saves a PNG. Up to four power packs with block switches and reversing switches; a DCC mode with a throttle and momentum per train; up to four trains, which stop if they meet. Atlas Code 55 and Peco Code 55 catalogs, both unverified.
- **The remaining twelve premade layouts**, for all 22: dogbone, oval with reversing loop, double-track with crossovers, double-track elevated loop, twice around, figure 8 with crossing, figure 8 over and under, three more L plans and two U plans.
- **Roads, hills drawn by hand, and something under raised track.** A sketch of marked points becomes a road or a hill; grade crossings are worked out; raised track stands on a foam incline or on piers, drawn in 3D and (for piers) counted in the parts list.
- Kato 90 degree crossing, double crossover and two short straights; Atlas pier sets.

- **Phase 1: the 2D track editor.** Lay sectional track piece by piece with a ghost preview, by mouse, touch or keyboard alone; drag with snapping; rotate, nudge and delete; pan and zoom; undo and redo.
- **Phase 6: foam terrain and scenery.** Hills as stacked foam layers with a layer table, sheets to buy and full-size printable cutting templates; tunnels, cuts and bridges worked out from where the track runs; lakes, six generic structures and trees; all of it in 3D as bare foam or finished.
- **Phase 5: 3D and the cab view.** Overhead, trackside and cab cameras on the run screen, with roadbed, rails and ties generated from the plan. The 3D code is fetched only when a 3D view is chosen.
- **Phase 4: run mode in 2D.** A per-rail DC electrical model (feeders, gaps, blocks, shorts, power-routing turnouts), train physics at a fixed step, wiring controls on the plan, and a run view with a throttle, direction switch, readouts and turnout control.
- **Phase 3, in part: benchwork and the first premade layouts.** Seven benchwork styles with tips; a frame laid out under a rectangle, L or U tabletop; a cut list packed into 8 ft boards with sheets and hardware; top and side views with a reach overlay and a fit check; and a layout library with 10 of the planned 22 premade layouts (16 files across Atlas and Kato) that open as your own copy.
- Bumpers, as a piece type and in both catalogs. The Atlas #4 turnouts are now verified.
- **Phase 2: flex track and elevations.** Flex runs fitted as three clothoids with zero curvature at both ends, laid to an open end or a free end and reshaped by dragging; heights on every connection point; even grades along the track; over-and-under crossings with a clearance check; per-layout limits; and a layout checks list.
- Layout files are bounded: extreme numbers and oversized files are refused at the schema.
- Engine package: exact geometry in millimeters, plain-data track pieces, joints derived from geometry, the layout document with strict validation and a migration runner, and undo as a stack of patches.
- Catalogs for Atlas Code 80 and Kato Unitrack, each loaded on demand, with tests that an oval closes with zero gap and an oval with a passing siding closes within join slack.
- Parts list: pieces used, packs to buy, rail joiners counted from the joints, owned inventory, a buy link per line, copy as text, CSV export and print.
- Saving: autosave to the browser with kept versions, persistent-storage request, one writer per layout across tabs, and `.layout.json` export and import.
- A prerendered landing page; the app itself is client-only under `/app/`.
- CI: formatting, lint, type checks, unit tests, build, bundle budget, axe-core on every screen in both themes, and a keyboard-only walkthrough.
- `netlify.toml` for static hosting.
- Plausible analytics (cookieless, no personal data) on the production site only.
- Design document (`docs/DESIGN.md`, draft 16): goals, stack, storage, the layout document, catalogs and buying, premade layouts, benchwork, terrain, run mode, accessibility, phases and decisions.
- Benchwork guide (`docs/BENCHWORK.md`): eight benchwork styles with measurements.
- UI direction (`docs/UI.md`): the "Line diagram" look, tokens, contrast, focus and the Nuxt UI mapping.
- Kickoff prompt for Phase 1 (`docs/KICKOFF_PROMPT.md`).
- Four static reference screens in `ui/`: layouts, plan, scenery, run.
- Social sharing image and its source in `brand/`.
- Repository setup: MIT license, `.gitignore`, `.nvmrc` (Node 24).

### Changed

- Atlas Code 80 catalog version 4: Super-Flex is 29 1/2 in and the bumper 2 3/8 in, as retailers list them.
- Fixed: selecting a piece, as a right-click does, shifted the plan down. The drawing no longer changes size with the panel beside it, and opening or closing a menu no longer scrolls the page.
- Fixed: on the run screen, typing in a number field while a train was moving could lose what was typed.
- Fixed: a change made less than 0.3 s before reloading or closing the page could be lost.
- Fixed: in Firefox, the first save waited for the persistent-storage permission question, so opening a premade layout hung.
- Draft 14 of the design: all 22 layouts and how they are made, roads and drawn hills, packs, switches and DCC, and the photo render as built.
- A layout is stored as a plain copy, and a save the browser refuses is now shown. Before this, a save could fail without a word.
- Nuxt's prefetch hints are off, so on-demand code and data are fetched only when asked for.
- Draft 11 of the design: the electrical model and run mode as built.
- Draft 9 of the design: how the frame and cut list are worked out, and how premade layouts are generated and checked.
- Draft 8 of the design: how flex is fitted, heights and grades, limits, and bounds on untrusted layout files.
- Draft 7 of the design: join slack is 1 mm, pieces sold only in an assortment get their own catalog entries, and a chosen part stays chosen while laying track.
- Draft 6 of the design settles the questions left open in draft 5: millimeters stored internally, derived joints, plain-data pieces, heights on connection points, a migration policy, storage safety, a keyboard model for the editor, and seven phases with flex track as its own phase.
