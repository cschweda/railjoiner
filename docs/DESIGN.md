# Railjoiner: design document

railjoiner.com. Draft 16, 2026-11-29.

**Precedence:** this document wins over `docs/UI.md`, and `docs/UI.md` wins over the mockups in `ui/`. Color and type tokens live only in `docs/UI.md`.

## 1. What it is

A free, open source, browser-based tool for planning an N-scale home layout and then running trains on it. One layout document drives five views:

1. **Layouts**: start from a premade layout or a blank table.
2. **Plan**: overhead track editor with sectional and flex track.
3. **Benchwork**: dimensioned frame drawing and cut list, with track and scenery hidden.
4. **Scenery**: foam terrain, water, roads, bridges, structures and trees, in top-down or 3D orbit view.
5. **Run**: realistic operation with modeled power packs and locomotives, including a cab view.

Each view is an item in the index column. A parts list with maker part numbers and buy links is its own panel, opened from the index column in every view.

### Goals

- Easy for a first-time layout builder: pick a premade layout, see what to buy, see it run.
- Deep enough for an experienced modeler: flex track, grades, blocks, wiring, two-train operation.
- Free to use and free to host: static site, no accounts, no server.
- Everything the user designs can be built: real part numbers, real lumber cuts, printable foam templates.

### Non-goals for version 1

- Scales other than N (the data model must not prevent them).
- Controlling a physical layout (JMRI already does this).
- Multiplayer, cloud sync, a sharing gallery, or anything else that needs a server.
- Hand-laid track design.
- Converting a plan from one track system to another. A premade layout is authored separately for each system it supports.
- Signals and sound. Both come after version 1.
- Phones as an editing device. See "Devices" below.

### Devices

- **Supported for everything:** desktop and tablet, 768 px wide and up, with mouse, touch or keyboard.
- **Phones:** the layout library, a read-only plan and the parts list work (the parts list is what people carry into a shop). The editor, scenery and run views show a short "open this on a larger screen" note.

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| App shell | Nuxt 4, Nuxt UI v4, pnpm | Default stack. Statically generated: the landing page is prerendered HTML, the app routes are client-only. |
| Hosting | Netlify | The only deployment target. Static files only, no serverless functions, no droplet. See "Hosting" below. |
| Engine | Plain TypeScript package, no Vue imports | Testable headless with Vitest. Can move to a Web Worker. |
| 2D editor | SVG | Crisp at any zoom, DOM hit-testing, printable, and each piece can carry accessible names. |
| 3D | Three.js, used directly | The render loop must not go through Vue reactivity. |
| Storage | IndexedDB, plus `.layout.json` export and import | Local-first. Nothing is stored on a server. See "Storage and data safety". |
| Tests | Vitest for the engine, Playwright and axe-core for the editor | Geometry and electrical bugs are cheap to catch with unit tests. Keyboard paths and accessibility are checked in CI. |

**Where Nuxt does not fit:** Nuxt is only the shell (routing, panels, forms, settings). The editor canvas, the simulation and the 3D scene are framework-agnostic and are mounted into a client-only component. Do not put per-frame state in Pinia or refs. The engine owns the document; the shell subscribes to committed changes and holds a snapshot in a `shallowRef`.

**Routes:** `/` is a prerendered landing page with real text, so the site can be found by search and previewed when shared. The app lives under `/app/**` with `ssr: false` set by route rule.

### Hosting: Netlify, not a server

**The deployment target is Netlify. Railjoiner does not use a DigitalOcean droplet or any other server.**

- The build output is static files (`nuxt generate`), plus **one serverless function**, described below. There is no database and there are no accounts.
- Everything runs in the visitor's browser: the editor, the electrical and physics simulation, the 3D views and the photo render.
- Layouts live in the browser (IndexedDB) and move between machines as exported files.
- Catalogs and premade layouts ship as static JSON. Buy links open the shop's own site.
- A `netlify.toml` in the repository holds the build command, the publish directory, long-lived cache headers for hashed assets, and the cross-origin isolation headers (`Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`) if multi-threaded workers are adopted later.
- **Analytics:** the production site loads Plausible, which counts page views without cookies or personal data. It is the one third-party request the site makes. It is left out of local builds, CI and the staging deploy, and nothing about a layout is ever sent.
- **Reports:** "report a problem" and "suggest an idea" can be sent straight from the app. The page posts to its own site, where a Netlify Function (`apps/web/netlify/report.mjs`, adapted from Drafter's) passes the report to the maintainer by email through Resend. It is the only server-side code, and the app works fully without it: when the function is missing or not configured, the dialog opens a GitHub issue with the text filled in instead. The function is configured by three environment variables set in Netlify and never in the repository: `RESEND_API_KEY`, `REPORT_TO` and `REPORT_FROM`. Because a public form that sends email invites abuse, the recipient is fixed, a hidden field catches bots, a form filled in under three seconds is refused, every field has a size limit, requests must come from the site's own page as JSON, and each address is limited per minute twice over: by Netlify's own rate limit in front of the function (`/api/report`, twenty requests a minute per address, shared by every instance) and by a count inside it. The technical details name only the catalogs that ship with the app, never text taken from a layout file.
- **Deploys:** production deploys come from `main` only and cost build credits. All work is batched on the long-lived `staging` branch, which Netlify builds for free as a branch deploy. `staging` is merged into `main` (a merge commit, never a squash) only when the owner says so.
- Any other feature that would need a server (a sharing gallery, cloud sync, live prices, multi-user sessions) is out of scope. If one is ever added it must be optional, and the app must keep working fully without it.

### Storage and data safety

There are no accounts, so the browser's copy is the only copy until the user exports. Browsers can evict it (Safari removes script-written storage after seven days without a visit).
- **Leaving the page:** autosave waits 0.3 s after a change. A page that is closing or reloading starts the save at once, but the database writes in the background and the page may be gone before it finishes. So the unsaved layout is also written, in the same moment, to `localStorage`, which writes before it returns. The next time that layout is opened the copy is used if it is newer than the database's, checked against the same rules as any file, and then cleared.

- Ask for persistent storage (`navigator.storage.persist()`) the first time a layout is saved.
- Autosave every committed change. Keep the last few autosaved versions of each layout so a bad edit or a failed migration can be rolled back.
- Show when the layout was last exported, and nudge toward "export a copy" after substantial unexported work.
- One writer per layout: a second tab that opens the same layout is read-only until the first closes (Web Locks, with a `BroadcastChannel` to refresh the reader).
- The undo stack lives in memory for the session, capped at a few hundred steps. It is not persisted.
- Three stores, kept apart: **layouts** (documents), **inventory** (track the user owns, shared by all layouts) and **session** (turnout positions, throttle settings, camera, last view; never part of undo).

### Assets on demand

Heavy assets are never part of the initial bundle. They are fetched when first needed and cached.

- **What counts as heavy:** 3D models (glTF/GLB), textures, HDR environments, and the 3D and photo-render code itself.
- **First load stays small:** opening the app downloads the shell, the engine and the 2D editor. The plan view must be usable before any 3D asset is requested.
- **By view:** the Three.js scene code loads when the user first chooses a 3D view. The path tracer loads when they first press "render a photo".
- **No background fetching:** Nuxt's prefetch hints for chunks a page might import later are switched off, so on-demand code and data are fetched only when asked for. CI fails if any page's HTML names the 3D chunk.
- **By catalog:** each track system is its own JSON file, loaded when selected. Each premade layout is its own file; the library screen loads a small index with thumbnails generated at build time.
- **By object:** a structure, locomotive or tree model is fetched the first time it is placed or comes into view. Until it arrives, the scene shows its footprint as a simple box.
- **Compression:** meshes use Draco or Meshopt, textures use KTX2/Basis, and every model has a low-detail version for the overhead view.
- **Manifest:** a generated `assets/manifest.json` maps each catalog id to its files, sizes and content hashes. File names carry the hash, so they can be cached indefinitely.
- **Offline:** a service worker caches whatever the user has already loaded, so a layout that has been opened once works without a connection.
- **Budgets, checked in CI:** initial JavaScript and CSS for the app route under 400 KB compressed; no single model over 2 MB; no texture over 1 MB.
- **Storage:** assets live in the repository under `apps/web/public/assets` while the library is small. If it outgrows comfortable repository and deploy sizes, move the asset folder to object storage behind a CDN and change only the manifest's base URL. That is still static hosting, not a server.

### Repository layout

```
apps/web/            Nuxt 4 app
packages/engine/     geometry, track graph, electrical, physics (no DOM)
packages/catalogs/   track, sets, locomotives, power packs, structures, lumber, foam (JSON + schemas)
packages/layouts/    premade layout documents
packages/render3d/   Three.js scene builder, cameras, photo renderer
```

## 3. The layout document

One JSON document is the single source of truth for a layout. Every view reads and writes it. Undo and redo are a stack of document patches.

### Units

- **All lengths are stored in millimeters, all angles in degrees.** Every maker's dimension is exact in millimeters, whether it was published in inches (1 in is exactly 25.4 mm) or in metric (Kato). The reverse is not true: 248 mm has no exact value in inches.
- **Display** is a user setting, not part of the document: inches by default, with a millimeter switch. A catalog entry also carries the maker's own nominal name ("11 in radius", "R282"), which is shown as written.
- Heights (`z`) are measured up from the top of the foam base.

### Shape of the document

Collections are maps keyed by id, never arrays, so a patch names the thing it changes and undo does not depend on order.

```jsonc
{
  "version": 1,
  "id": "lay_8f3k2", "name": "door layout with yard",
  "scale": "N",
  "catalogs": { "atlas-c80": 1 },          // catalog versions this layout was built against
  "benchwork": { "type": "open-grid", "outline": [[0,0],[2032,0],[2032,914.4],[0,914.4]],
                 "railHeight": 1016, "crossMemberSpacing": 406.4, "lumber": "1x4", "legs": "2x2" },
  "track": {
    "pieces": { "p1": { "part": "atlas-c80:2520", "x": 279.4, "y": 355.6, "rot": 90, "z": [0, 0] } },
    "flex":   { "f1": { "part": "atlas-c80:2500", "x": 0, "y": 0, "rot": 0,
                        "segments": [ /* line, arc and clothoid segments, see Flex track */ ],
                        "z": [0, 0] } },
    "gaps":   { "p1.1": { "rails": "both" } },  // insulated joints; "both", "a" or "b"
    "support": "foam"                           // optional: what holds raised track up, "foam" or "piers"
  },
  "rules": { "minRadius": 247.65, "maxGrade": 4, "clearance": 50.8 },   // optional
  "wiring": {
    "mode": "dc",                            // optional: "dc" or "dcc"
    "blocks":   { "b1": { "name": "main", "anchor": "p1", "style": "heavy" } },
    "feeders":  { "fd1": { "at": "p7", "source": "packA", "via": "sw1", "flip": false } },
    "switches": { "sw1": { "name": "block switch 1", "kind": "block" } },   // "block" or "reverse"
    "packs":    { "packA": { "part": "generic:dc-12v" } }
  },
  "terrain": { "method": "foam", "sheet": 25.4, "base": 50.8,
               "hills": { "h1": { "layers": [ /* one polygon per foam layer, bottom first */ ] } },
               "water": { "w1": { "outline": [ /* polygon */ ] } } },
  "scenery": { "structures": { "s1": { "part": "generic:depot-small", "x": 1193.8, "y": 254, "rot": 0 } },
               "trees": { "t1": { "x": 381, "y": 431.8, "size": 1 } },
               "roads": { "rd1": { "points": [[100, 50], [100, 800]], "width": 45.7 } } },
  "roster": { "r1": { "loco": "generic:four-axle-diesel", "cars": 4, "address": 3 } }   // address, accel, decel: DCC
}
```

- A piece's `x`, `y` and `rot` give the pose of its connection point 0. `z` has one height per connection point, so a piece on a grade has different heights at its ends.
- An endpoint is written `pieceId.connectionIndex`, for example `p1.1`.
- **Not in the document:** joints (derived, below), turnout and switch positions (session store, saved per layout but never undone), the throttle and where the train is (not saved at all), the track the user owns (inventory store), and the display unit (settings).

### Versions and migration

- `version` is an integer. Each step from one version to the next is a pure function in the engine with a fixture file and a test. Documents are migrated on open; the pre-migration copy is kept as an autosave version.
- A document newer than the app opens read-only with a note to reload.
- **Every section is validated strictly.** Nothing is carried through unchecked.
- **Catalog versions.** Each catalog file has an integer `catalogVersion`, raised whenever a dimension changes. A layout records the versions it was built with. When a layout opens against a newer catalog, the engine re-derives joints and reports what changed ("2 joints no longer close") instead of silently reshaping the plan.

### Pieces

A catalog piece is plain data. Nothing about a piece type is hard-coded in the engine.

- **Connection points:** a position and an outward heading, in the piece's own coordinates. Point 0 is the origin.
- **Segments:** the centerline paths between connection points, each a line, a circular arc or (for flex easements) a clothoid. Each has an exact arc length.
- **Routes:** for a piece with moving parts, the named states and which segments each one connects (`straight`, `diverge`). The catalog names the default state.
- **Rails:** rail `a` is on the left and rail `b` on the right when looking along the piece from connection point 0. The engine carries rail identity across joints from the geometry.
- **Electrical:** for turnouts, `powerRouting` is `none`, `routing` or `selectable`.

Constructors generate this data for the common cases: `straight(length)`, `curve(radius, angle)`, `turnout(...)`, `crossing(angle, lengths)`, `bumper(length)`. A bumper has one connection point and a stub of rail that is drawn but leads nowhere. A piece that does not fit a constructor (curved turnout, wye, double crossover, double-track piece, slip) is entered as explicit connection points, segments and routes. Left-hand and right-hand turnouts are separate catalog parts, as they are in the shop. No drawings are stored.

### Track graph and joints

- Joints are **derived, never stored.** Two connection points form a joint when they coincide in plan, their headings are opposed and their heights agree, all within the join slack below.
- The graph of pieces and joints answers every downstream question: where can a train go, which rails are electrically connected, what is the grade between two points.
- Track that crosses in plan at different heights is an over-and-under, not a joint. If the height difference is less than the clearance rule it is reported as a collision.
- The only stored facts about a joint are annotations keyed by endpoint: `track.gaps` marks an insulated joint, per rail. A gap on either endpoint of a joint gaps the joint; the engine normalizes it to the lower endpoint id. Deleting the piece deletes the gap.

### Tolerances

Three different numbers, named and kept in one module:

| Name | Default | Used for |
|---|---|---|
| `EPS` | 1e-6 mm, 1e-9 rad | Floating-point comparisons. A loop built only from one maker's sectional pieces that is designed to close must close within `EPS` in tests. |
| Snap distance | 12 px on screen, 15° heading | The editor: while dragging, an open end within this distance snaps exactly onto the other. A screen distance, so it does not change with zoom. |
| Join slack | 1 mm gap, 0.5° heading, 0.5 mm height | Real track: two ends this close are a joint. Sectional plans often rely on a little give (a Unitrack passing siding on #6 turnouts is 0.67 mm out by its own geometry). A joint that uses slack is listed in the layout checks with its gap, so the user can see where the plan is forced. |

### Flex track

- Stored as a resolved chain of line, arc and clothoid segments with continuous heading. The stored segments are the truth; a saved layout never depends on the fitting algorithm.
- **The fitted shape is three clothoids end to end.** Curvature starts at zero, rises evenly to one value, changes evenly to a second, and falls evenly back to zero. The run leaves and arrives straight, its curvature never jumps, and an S-bend passes through straight in the middle. There is no separate arc to blend into: the whole run is easement. The two end clothoids each take a quarter of the length.
- The fit is solved numerically for the length and the two curvatures, to well inside `EPS`, so a flex run joins sectional track exactly. It is refused when no smooth run exists or when it would be tighter than the plan's minimum radius.
- **Laying it:** flex starts from the selected open end. It runs either to another open end (which it joins) or to a free end that bends evenly toward wherever it is put. F steps through the open ends in reach and back to a free end.
- **Editing it:** drag the open end of a laid run, or move and turn it from the keyboard; the run is refitted. A run joined at both ends is replaced, not edited.
- The parts list cuts each run from whole flex sections and reports the offcuts. A run longer than one section counts the joints inside it.

### Heights and grades

- Heights live on connection points. Setting a height at a joined end moves the end it is joined to as well, so a joint is never pulled apart by a height change.
- **An even grade** is set between two ends: start it at one, set the height at the other, end it there. The engine finds the way along the track between them and slopes it evenly.
- The grade of a piece is its rise over its length. A turnout on a grade keeps its own height at the leg that is not on the route; that leg is the user's to set.

### Limits

A layout carries the limits it is checked against, in `rules`: minimum radius (default 9 3/4 in), steepest grade (4%) and clearance over a track (2 in). A layout without `rules` uses the defaults.

### Never saving what cannot be opened

The rules that refuse a bad file are the same rules every change is checked against. A change that would break them is undone immediately and the user is told; it is never autosaved. The commands that add scenery also stop at the limits themselves.

### Untrusted files

A `.layout.json` can come from anyone. Every number in it is bounded (positions and lengths to 100 m, curvature to a 1 mm radius, angles to ten turns), and the counts of pieces, flex runs and segments are capped, so a hostile or corrupt file is refused at the schema instead of stalling the checks. The crossing search also has a budget for the whole plan. If a plan exceeds it, the checks list says that not every crossing could be checked; it never skips track silently.

### Layout checks

One list, produced by the engine, shown as an ordinary list in every view. Built so far: open ends, joints using slack, radius below the minimum, grade above the limit, track crossing track with too little clearance (or on the level without a crossing piece), parts missing from the loaded catalogs, track running off the tabletop, a turnout past comfortable reach, and a turnout over a cross member. To come with their phases: feeders over a cross member, structure fouling the track, dead track and shorts. Each check names the pieces involved and selects them when activated.

Track lying exactly on top of other track along its length is not detected yet; only track that crosses is.

## 4. Catalogs, part numbers and buying

Every placeable thing is a catalog entry with a stable id of the form `maker-line:partNumber`.

```jsonc
{ "id": "atlas-c80:2520", "maker": "Atlas", "line": "Code 80", "partNumber": "2520",
  "name": "11 in radius curve", "nominal": "11 in radius",
  "geometry": { "type": "curve", "radius": 279.4, "angle": 30 },
  "soldAs": { "packOf": 6 }, "upc": null, "verified": false }
```

- **Libraries:** Kato Unitrack and Atlas Code 80 are the two the premade layouts are built in. Atlas Code 55 and Peco Code 55 are also offered, as short lists (straights, a curve, flex and turnouts for Atlas; flex and turnouts for Peco) whose turnout geometry is a stand-in until someone measures the parts: every entry in them is marked unverified.
- **Identification:** the part number is shown in the palette, on the selected piece, and in the parts list.
- **Packs:** for each part, the list shows pieces used and packs to buy, rounding up (12 curves sold in packs of 6 is 2 packs).
- **Derived lines:** rail joiners are counted from the joints, for track systems that need them (a catalog flag; Unitrack does not). Terminal joiners are counted from feeders once wiring exists.
- **Piers:** a catalog can name its pier parts (Atlas Code 80: the 2541 over-and-under set and the 2543 bridge piers). When a layout says its raised track stands on piers, the list counts one pier under every raised joint: full-height piers where the track has finished climbing, graded sets for the ramps.
- **Sets:** a set (for example Kato 20-872, the V13 double-track elevated loop) is a catalog entry that contains other entries. Version 1 keeps this simple: a set is suggested only when the plan needs everything in it, and the list then shows the set plus the remainder.
- **Assortments:** a piece that is sold only inside an assortment pack (the short Atlas fitter straights in 2509) is its own catalog entry, with the id suffixed (`atlas-c80:2509-2.5`) and `soldAs` naming the assortment and how many come in a pack. The parts list shows one line for the assortment, with enough packs to cover the piece it runs out of first. An assortment is never chosen to cover a piece that is also sold on its own.
- **Owned inventory:** the user ticks what they own; the list subtracts it. Inventory belongs to the user, not to one layout.
- **Buying:** each line has its own buy link built from a URL template with `{maker}` and `{part}`. The default template is a web search. The user can add shops as their own templates and pick one. There is no "buy everything" button, because there is no cart to fill; the primary action on the list is "copy the list". There are no stored prices, no scraping and no affiliate links. Prices and stock belong to the shop.
- **Export:** copy as text, CSV, print.

Part numbers and dimensions must be loaded from the makers' current catalogs and checked before release. Unchecked entries carry `"verified": false`. The numbers in the mockups are samples.

## 5. Premade layouts

- Shipped as ordinary layout documents in `packages/layouts`, each with a name, footprint, track system, difficulty, number of trains and a thumbnail generated from the document.
- A large starter library, grouped by benchwork shape. Target for the first release is 22 layouts:
  - **Table (12):** basic oval; oval with passing siding; oval with spur; door layout with yard; oval with reversing loop; double-track main; double-track with crossovers; double-track elevated loop; twice around; figure 8 with crossing; figure 8 over and under; dogbone.
  - **L-shaped (5):** continuous loop; loop with spur; loop at each end; two towns, point to point; loop and yard.
  - **Shelf (3):** one spur; runaround; switching puzzle.
  - **U-shaped (2):** loop at each end; point to point.
- Benchwork outlines are polygons, so L and U shapes use the same benchwork, cut list and foam tools as a rectangle.
- **Track systems:** each layout is authored by hand, in the app, as a separate document per track system. The release target is all 22 in Atlas Code 80, and in Kato Unitrack those whose geometry closes with Unitrack pieces. The tile says which systems a layout comes in. Layouts that need flex or elevation ship after those features do.
- Filter by shape, by track system and by the space available.
- A premade layout opens as a normal editable plan with its parts list ready. Opening one makes a copy with a new id; the premade file is never changed.
- **How they are made:** each layout is written as the list of steps that lays it (`packages/layouts/src/defs.ts`), with optional flex runs between named open ends, even grades between named endpoints, gaps, extra feeders, switches and limits. L and U tabletops are cut to fit: the largest corner or slot that keeps 2 1/2 in clear of the track is taken out of the rectangle. A test builds every one, checks that it closes and passes every layout check on its own tabletop, and compares it with the generated file in `data/`. The library loads a small index with a line-drawing thumbnail; each layout is its own file, fetched when chosen.
- **All 22 are built, and 36 more by size or system, in 66 files across the two systems. Eight of those are Kato plans with yards on #4 turnouts, whose tracks sit 33 mm apart.** Fourteen of the 22 are in Atlas Code 80 only, two in Kato Unitrack only (figure 8 with crossing, double-track with crossovers) and six in both. A layout is offered in a system only when that system's pieces close it and the part dimensions can be stood behind: Atlas does not publish the size of its Code 80 crossings, so the level figure 8 is Kato only. The elevated plans (double-track elevated loop, twice around, figure 8 over and under) stand on Atlas piers and carry their own clearance limit of 1 11/16 in, the height of a pier. The oval with reversing loop is the one plan that uses flex, for the track cut across the oval.
- **Layouts by board size.** Beyond the 22: two for a 4 × 8 ft sheet (a twice-around with a yard beside it; a double-track main round the edge with a three-track yard and an industry spur inside) and two for a 2 × 4 ft board (an Atlas oval with two spurs on 9 3/4 in radius; a Kato oval with a spur on 249 mm radius, with 2 in of clear table at the edge instead of 2 1/2). Five more are 24 × 48 in shadow-box coffee tables: an Atlas oval with a spur and one with a yard, and in Kato a plain oval, a figure 8 through a crossing and a two-train double-track with crossover, the last two on 216 mm radius curves. Seven more fill other boards from the same designs: an oval with a yard for 30 × 60 in and for 3 × 6 ft; the double-track main with yard for 3 × 6, 4 × 6 and 5 × 9 ft (a ping-pong table); and a Kato double-track main with a double crossover for 3 × 6 and 4 × 8 ft. Others add a hollow-core door, 3 × 5 ft and 4 × 4 ft, and more complex plans for the larger boards: a twice-around with a yard and a passing siding, double-track mains with a yard at each end, and Kato double-track plans with a crossover and sidings. A test checks each is exactly the size it is named for, and that every piece of its track can be powered without a short.
- **Suggested scenery:** *built.* Every premade layout carries a starting scene in its document: a hill and a lake in the open ground, a house, and two clumps of trees. It is worked out by rule, the same way for every layout: the largest clear circle on the table takes the hill, the next the lake, and so on, all at least 28 mm from the track, so nothing suggested is a tunnel or a bridge. The library preview draws it, and a switch, "bring the suggested scenery", decides whether it comes along when the layout is opened. Afterwards it is ordinary scenery. Hand-made scenes, and more than one per layout, are not built. Elevations come with the layouts that need them.
- **Rights:** bundled layouts are original designs, or reproduce a maker's own set as sold. Published track plans from books and magazines are not copied.

## 6. Benchwork

- Benchwork is its own view, with its own item in the index column. It shows the frame only: outline, side rails, cross members, legs and dimensions. Track, foam and scenery are layers that can be switched on as ghosts. (In the plan view the benchwork outline is itself a ghost layer.)
- **Styles**, each with its own defaults and tips: plywood slab on the floor, hollow-core door, freestanding open-grid table (default), coffee table, wall shelf, around the walls (L and U), rolling or folding, and standard modules later.
- **Benchwork guide:** `docs/BENCHWORK.md` holds the measurements and advice for every style (heights, depths, reach, lumber, bracket and leg spacing, foam). It is the source text for the in-app tips and the table of defaults. It is written in inches because lumber is sold that way; the app converts.
- **Reach overlay:** shade everything more than 24 in from a reachable edge and mark anything past 30 in; warn about turnouts in that zone.
- **Fit check:** the user enters a room, wall or furniture size and the app flags layouts that will not fit.
- Outputs: dimensioned top view and side view (print and PDF), and a cut list in inches or millimeters.
- Check: warn when a turnout motor or feeder lands on a cross member.
- **Frame:** rails follow the outline. Cross members run the short way at the chosen spacing; the rails that run the long way are cut full length and the others fit between them. Legs go at every corner and along any edge longer than 6 ft. A wall shelf gets brackets on the edges that cannot be stood at.
- **Cut list:** equal cuts are grouped, then packed into 8 ft boards, longest first, with a note for any cut longer than a board. Foam and plywood are counted in 4 × 8 ft sheets.
- **Coffee table from scratch:** the style is a shadow box. For a rectangular top the engine works out the case and the glass: four sides of 3/4 in stock round the frame, as tall as the frame, the foam, the clear height and the glass together; a ledge inside for the glass; and tempered 1/4 in glass 1/16 in short of the opening all round. The clear height under the glass is kept with the layout (`benchwork.clearHeight`, 5 to 8 in, 6 by default), and the view warns when a hill is too tall for it.
- **Tabletop:** a rectangle, an L or a U from a few numbers, kept as an outline polygon. A sloping outline is drawn with its rails only.
- Lumber and sheets are counted on the benchwork view. Putting them in the parts list with the track is still to do, as is the print-ready PDF.

## 7. Terrain and scenery

**Foam is the default terrain method.** Hills and mountains are stacks of foam board layers.

- A hill is stored as one outline polygon per layer, bottom first, at the chosen sheet thickness (1 in default, 2 in optional). Every layer has the same number of points in the same order, so the layers can be skinned into a smooth surface.
- A hill is made one of two ways. From a few numbers (where, how long, how wide, how many layers, turned how far) it is an irregular rounded shape, and the numbers are kept with it so it can be reshaped. Or it is drawn: a sketch of three or more marked points is the bottom layer, and each layer above is the same outline drawn in toward the middle of its area. A deeply notched outline can leave a layer overhanging the one below; brushing a hill is not built.
- Each layer prints as a full-size cutting template, tiled across pages with registration marks. Every page carries a 100 mm and 4 in calibration bar, because browsers and printers scale pages; the print dialog tells the user to print at 100% and measure the bar.
- The foam sheets needed are counted by laying each layer's bounding rectangle in rows across 4 × 8 ft sheets, largest first: simple, and never an undercount. The count is shown on the scenery view.
- The 3D view shows either bare stepped foam or the finished carved surface (layers smoothed).
- **Tunnels are derived, never stored.** Where a hill puts foam over the track, it is a tunnel if somewhere along the way there is room for a train and one layer of roof (the clearance limit plus a sheet); otherwise it is an open cut and the checks say how much more foam a tunnel needs. Portals are placed where the track meets the foot of the hill. Track that climbs over the hill is neither.
- **Bridges are derived the same way**, wherever the track runs over water.
- Raised track stands on a foam incline (the default) or on the maker's piers, chosen per layout (`track.support`). The 3D view draws the incline as a splayed wall under the track, or a pier at each raised joint. The scenery view says how much track is off the table and how high it gets. The incline is not yet in the foam count or the cutting templates.
- Elevated track on a maker's piers and viaduct pieces (for example the Kato elevated loop) uses catalog pier parts at the heights stored on the track.
- Plaster shell is an alternative method stored as a heightmap. Later.

Scenery objects: water, bridges (derived), roads, structures with a footprint and a clearance check against the track, and trees added in clumps that keep clear of the track, the roads and the water. Structures are six generic shapes for now; glTF models come with assets. A road is a line of points with a width, made from a sketch of marked points; it lies flat on the table and does not climb hills. Where a road meets track on the table is a grade crossing, worked out like tunnels and bridges and never stored; a road under raised track is not one.

Because the tunnel and grade-crossing searches test track against outlines and roads, a layout may hold at most 30 hills, 30 lakes, 40 roads of 40 points, 300 structures and 2,000 trees, with outlines of at most 80 points. Both searches have a work budget and say when they could not finish.

## 8. Run mode

Realism comes from simulating the electricity as well as the motion. Fixed timestep (120 Hz), independent of rendering.

### Electrical

- **Power packs** are catalog entries: output voltage against knob position, maximum current, pulse power, momentum, direction switch. Direction is rail polarity.
- **Per rail.** The model follows each rail separately. A feeder connects its pack's two terminals to rails `a` and `b` of a piece (`flip` swaps them). Gaps can be in one rail or both, so common-rail wiring works.
- **Blocks are derived:** a block is the stretch of track bounded by gaps. The document stores only a name and a line style for it, attached to an anchor piece inside it.
- **Solving:** walk the track graph from every feeder, stopping at gaps and at turnouts whose `powerRouting` cuts the route not selected, to find which pack terminal feeds each rail. Solve again only when something changes: a turnout is thrown, a block switch moves, a direction switch flips, or a metal wheelset crosses a gap. Not every tick.
- **Faults are modeled:** an ungapped reverse loop or a feeder put on backwards shorts and trips the pack's breaker. Two packs feeding the same block trip each other; two packs sharing one rail (common-rail wiring) do not. Dead track stops the train. A metal wheelset bridging a gap between two packs is not modeled.
- **Rails across a joint:** rail `a` is on the left travelling a path from its start. Where a start meets an end, like rails join; where two starts or two ends meet, they cross over. That is what makes a reverse loop short without any special case.
- **Power-routing turnouts** (a catalog flag) feed the frog rail of the route they are set to and leave the other route's dead. Ordinary turnouts feed both.
- **Built:** up to four packs, feeders, gaps in one or both rails, derived blocks drawn by line style, shorts, the breaker, block switches and reversing switches.
- **Two trains** need two blocks and two packs, as in real DC cab control. A switch sits between a pack and the feeders that name it (`via`). A **block switch** connects its feeders to any one pack, or to none; a **reversing switch** swaps their two wires, which is how a reversing loop is run: while the train is on the loop, the main line's direction and the loop's switch are thrown together. Switch positions are session state, like turnout positions.
- **DCC** is a second mode, chosen per layout (`wiring.mode`): the track is at a constant voltage, each train has its own throttle and direction and runs the way its locomotive faces whichever way round the rails are, and each has momentum settings (seconds to speed up and to slow down). The packs stand in for one command station with a 3 A limit. It is the idea of DCC, not an emulation of a command station: addresses are labels, and there are no functions, sound or programming. A reversing loop still shorts unless it is gapped and its switch thrown.

### Locomotives and trains

- Locomotive entries carry starting voltage, speed at 12 V, current draw, weight, pulling power, flywheel coast and wheelbase.
- Speed follows from voltage at the wheels minus load from grade, curve and train weight. A heavy train stalls on a steep grade.
- Each truck follows the graph by distance along the track. The car body spans its two trucks, which gives correct overhang on curves.
- A train stops for good, until it is put back, when it runs a turnout set against it (a derailment), reaches a bumper, runs off an open end, or meets another train. Up to four trains run at once, each placed at its own feeder. Trains on parallel tracks and on different levels pass each other. Exceeding a car's minimum radius is not modeled.
- **Direction** follows the rails, as on a real DC layout: a train moves so that the positive rail is on its right, whichever way the locomotive faces.
- The cars are placed by walking back along the track from the locomotive. They do not yet have trucks of their own; that comes with the 3D view.

### Cameras

- Overhead, trackside (a camera that circles the table, turned by dragging or by buttons) and cab (at the front of the locomotive, at the engineer's eye height; the locomotive itself is hidden from its own cab).
- The 2D plan stays the default run view. The 3D views are never needed to do anything, only to look.
- Readouts: track volts, amps, scale mph.
- Phase 4 has the overhead view only, drawn in 2D: live track solid, dead track thin and broken, turnouts as rings with the route shown.

### Data

Measured performance figures are scattered across magazine reviews and hobbyist tests. The catalog ships with generic prototypes (four-axle diesel, six-axle diesel, steam) and a documented format so the community can contribute measured models.

## 9. Rendering tiers

No game engine is required. All three tiers build from the same layout document.

1. **Editor:** fast Three.js rasterization, simple materials. Runs on a laptop with integrated graphics. *Built:* the table as a slab of foam, roadbed, rails and ties built as meshes from the same paths the 2D views draw, and box vehicles. Always lit as daytime.
2. **Run mode:** physically based materials, an HDR environment for lighting, shadows, ambient occlusion. Real time.
3. **Photo:** *Built.* "Render a photo" on the scenery view, and on the run screen's 3D views with the trains in it, path-traces the 3D view as it is aimed, with three-gpu-pathtracer, refining pass by pass (24, 96 or 400 passes), then offers a PNG. The path tracer is a separate download fetched the first time a photo is asked for. It is given a plain copy of the scene, because it does not draw instanced meshes or meshes with several materials. Light is the scene's sun and a gradient sky. Stills only; the picture is the size of the view on screen.

Fallback for maximum quality: export glTF and render in Blender.

The limit on realism is asset quality (models, textures, ballast and foliage detail), not the engine. Unity or Unreal would break the static-site, open source, no-install goals and are not planned.

## 10. Accessibility

- All panels, lists and dialogs meet WCAG 2.1 AA.
- The parts list, cut list and layout checks are ordinary tables and lists, usable without the canvas.
- Block line styles are never the only signal; blocks are also labeled.
- 3D views respect reduced-motion settings and are not required for any task except viewing.
- CI runs axe-core on every app screen in both themes, and a Playwright test that builds, saves and exports a layout with the keyboard alone.

### Keyboard model for the 2D editor

- The canvas is **one tab stop.** Inside it, focus moves with the arrow keys (roving focus), not with Tab, so a plan with 300 pieces does not put 300 stops in the page.
- Every piece is an SVG element with a name that says what it is and how it is joined: "11 inch radius curve, 2520, joined both ends".
- **Left and Right** move along the track to the previous or next piece. At a turnout, **Up and Down** choose the branch before continuing. **Home and End** jump to the open ends in turn.
- **Adding a piece:** with an open end selected, choosing a part from the palette shows a ghost piece attached to it. **F** cycles how it attaches: which connection point meets the open end, which for a curve means bending left or right and for a turnout means entering by the points, the straight leg or the diverging leg. **Enter** places it and moves the selection to the new open end; the part stays chosen, so Enter again lays the next one, until **Escape** cancels. When a piece closes a gap the selection moves to the next open end in the plan. The mouse path is the same: click a part, see the ghost, click or press F to cycle, click to place.
- **Flex:** with flex chosen, **F** aims the run at the next open end in reach, then back to a free end; **Alt** with the arrow keys moves a free end and **R** turns it. On a laid run, select its open end and the same keys reshape it.
- **R** rotates a free piece by 15° (Shift for 1°), **Delete** removes, arrow keys with **Alt** nudge a free piece, **Ctrl/Cmd+Z** and **Shift+Ctrl/Cmd+Z** undo and redo.
- A pieces table beside the canvas lists every piece with its part number and joins, as a second way to reach and select anything.

### Settings and About

Two buttons at the foot of the index column, modeled on Drafter's. **Settings** is a dialog for what belongs to the browser and not to a layout: units, theme, and where "where to buy" links go. **About** is a menu: about railjoiner, report a problem, suggest an idea, copy technical details, and the source on GitHub. The About dialog shows the version (from `apps/web/package.json`), the build's commit and date, the system, the browser, the license and who made it.

Both report forms carry the **technical details** automatically, and show them before anything is sent: the version and build, the system and browser, the screen size, units and theme, and the size of the open layout as counts (pieces, flex runs, hills, trains, catalog versions). Never the layout's name or its contents. A reply address is optional.

### Right-click menus

Right-clicking something on a drawing opens a menu of what can be done with it, in place of the browser's own menu: a piece of track on the plan (feed power, swap wires, gap a joint, where to buy, delete), a hill, lake, road or structure on the scenery drawing (add or remove a layer, turn, move, remove), open ground there (add a hill, lake, trees or structure where the pointer is), the nearest edge of the table on the benchwork drawing (whether you can stand at it), and a turnout or the layout on the run view. On the plan the menu key and Shift+F10 open the menu for the selected piece. Beside each of the other drawings a button opens the same menu, for the keyboard and for touch. The menu follows the menu pattern: arrow keys, Enter, Escape, focus returned. Nothing is only in a menu: every action is also in the panel beside the drawing.

## 10a. UI direction: Line diagram (chosen)

The chosen look is Option C on the view concepts canvas. Its principles, tokens, focus style and the mapping onto Nuxt UI are specified in `docs/UI.md`, and only there. Standalone reference screens are in `ui/`.

Two rules that touch the design as a whole:

- Blocks differ by line style (heavy, thin, dashed), never by color alone. Until wiring exists (before the run-mode phase) all track is drawn in the heavy style.
- Dark is the default theme and light is a full peer. The cab scene is always rendered in daylight inside the themed chrome.

## 11. Licensing and risk

- **License:** MIT, for code and catalog data.
- **XTrackCAD parameter files are not used.** They are GPL, which is incompatible with shipping the catalog under MIT. Track geometry is entered from the makers' published dimensions and verified by the closed-loop tests.
- **Trademarks:** maker names and part numbers are used to identify compatible products. No maker logos. Locomotive and car models ship in generic paint; railroad liveries are user-supplied.
- **Fonts:** Inter Tight is self-hosted under the SIL Open Font License; its license file ships with it.
- **Not legal advice:** review before a public launch.

## 12. Phases

1. **Track editor, 2D, sectional track.** *Built.* Engine geometry and track graph, Atlas Code 80 and Kato Unitrack catalogs, snap and join, undo, save and load, parts list with part numbers, packs and buy links. No flex, no elevation editing, no blocks.
2. **Flex track and elevations.** *Built.* Flex chains with easements, heights on connection points, grades, over-and-under crossings, the layout checks list.
3. **Premade layouts and benchwork.** *Built.* Layout library with the 22 layouts and thirteen more by board size, each with suggested scenery; benchwork view, cut list, print.
4. **Run mode, 2D top-down.** *Built.* Strict wiring schema, gaps, blocks, feeders, one DC pack, one locomotive, turnout control, shorts. Proves the electrical and physics core before any 3D.
5. **3D and cab view.** *Built at the first rendering tier.* Scene builder, three cameras, extruded track and roadbed.
6. **Foam terrain and scenery.** *Built.* Layer editor, templates, tunnels, bridges, roads, structures, trees, hills made from numbers or drawn by hand, inclines and piers under raised track.
7. **Photo render, DCC, second pack, Atlas Code 55, Peco.** *Built, with the two new catalogs unverified.* Signals and sound after that.

## 13. Decisions

1. License: MIT.
2. Name: Railjoiner, at railjoiner.com (registered 2026-11-28). The wordmark is lowercase "railjoiner".
3. Units: millimeters stored, inches shown by default with a millimeter switch (section 3).
4. Buying: a web search per line by default, plus shops the user adds as URL templates. No "buy everything" action (section 4).
5. Visual direction: Option C, "Line diagram" (`docs/UI.md`). The cab view chrome follows the theme (dark by default) around a daylight scene.
6. Benchwork is a view of its own, not only a layer of the plan (section 6).
7. No automatic conversion between track systems in version 1 (sections 1 and 5).
8. Phones are for browsing and the parts list, not for editing (section 1).

No questions are open. New ones go here.
