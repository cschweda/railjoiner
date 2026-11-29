# Progress

## Done: Phase 1, the 2D track editor (sectional track)

| Step | State |
|---|---|
| 1. Workspace, lint, format, Vitest, Playwright with axe-core, CI | Done |
| 2. Engine geometry and tolerances | Done |
| 3. Plain-data piece model and constructors | Done |
| 4. Track graph: attach, derived joints, open ends, loops, slack joints | Done |
| 5. Layout document: schema, migration runner, undo and redo | Done |
| 6. Catalogs: Atlas Code 80 and Kato Unitrack | Done, with unverified entries (below) |
| 7. Parts list in the engine | Done |
| 8. Editor: palette, ghost, F, Enter, drag with snapping, keyboard model, pieces table | Done |
| 9. Parts list panel | Done |
| 10. Save and load | Done |

## Done: Phase 2, flex track and elevations

| Part | State |
|---|---|
| Clothoid (spiral) segments in the geometry, drawn, measured and reversible | Done |
| Flex fitting: three clothoids, zero curvature at both ends, minimum radius enforced | Done |
| Laying flex to an open end or a free end; reshaping a laid run by its open end | Done |
| Flex in the parts list, cut from whole sections with offcuts | Done |
| Heights per connection point, edited in the side panel; joined ends move together | Done |
| Even grades between two ends, along the track | Done |
| Crossings: over-and-under drawn with a gap, clearance checked | Done |
| Limits per layout: minimum radius, steepest grade, clearance | Done |
| Layout checks list from the engine | Done |
| Catalog update notice when a layout opens against a newer catalog | Done |

## Done: Phase 3, premade layouts and benchwork

| Part | State |
|---|---|
| Benchwork styles with defaults and tips from `docs/BENCHWORK.md` (seven; modules are later) | Done |
| Frame layout: rails, cross members, legs or brackets, for rectangles, L and U | Done |
| Cut list, 8 ft board count, foam and plywood sheets, hardware | Done |
| Benchwork view: top view with dimensions, side view, track as a ghost, print | Done |
| Reach overlay, edges you can stand at, fit check against a space | Done |
| Checks: track off the table, turnout out of reach, turnout over a cross member | Done |
| Layout library: tiles by shape, filters, preview with parts, open as a copy | Done |
| Premade layouts | **All 22, and 28 more by board size or system**, in 58 files |
| Suggested scenery that comes along with a premade layout | Done, by rule |

Each layout is generated from a list of steps and tested to close and to pass every check on its own tabletop.

- **In both systems (6):** basic oval, oval with passing siding, oval with spur, double-track main, shelf with one spur, shelf with runaround.
- **Atlas Code 80 only (14):** door layout with yard, oval with reversing loop, double-track elevated loop, twice around, figure 8 over and under, dogbone, all five L plans, switching puzzle, both U plans.
- **Kato Unitrack only (2):** double-track with crossovers, figure 8 with crossing.

- **By board size (13):** 30 × 60 in and 3 × 6 ft oval with yard, and 3 × 6, 4 × 6 and 5 × 9 ft double-track main with yard (Atlas); 3 × 6 and 4 × 8 ft double-track with crossover (Kato); coffee table, oval with spur (Atlas) and coffee table, oval (Kato), both 24 × 48 in; 4 × 8 ft twice around with yard and 4 × 8 ft double-track main with yard (Atlas); 2 × 4 ft oval with two spurs (Atlas) and 2 × 4 ft oval with spur (Kato).

Why some are in one system only:

- **Figure 8 with crossing** is Kato only because Atlas does not publish the size of its Code 80 crossings and I would not guess it.
- **Double-track with crossovers** is Kato only: Kato sells a double crossover that drops into the double-track main. With Atlas turnouts a crossover puts the two tracks 1.295 in apart where the curves need 1.25 in, and no fitter makes up the difference.
- **The elevated and over-and-under plans** are Atlas only, on Atlas piers whose heights retailers list. Kato's viaduct and pier parts are not in the catalog.
- **The dogbone, the L and U plans and the reversing loop** have not been worked through in Unitrack.

## Done: Phase 4, run mode in 2D

| Part | State |
|---|---|
| Per-rail electrical solver: feeders, gaps in one or both rails, derived blocks | Done |
| Shorts: an ungapped reverse loop, a feeder on backwards; the pack's breaker | Done |
| Power-routing turnouts (Kato #6) against ordinary ones (Atlas) | Done |
| Train physics at a fixed 120 steps a second: starting voltage, response, coasting, grade and train load | Done |
| Moving through joints and turnouts; derailing against a turnout; stopping at bumpers and open ends | Done |
| Wiring on the plan: feed power here, swap its wires, gap a joint; blocks by line style | Done |
| Run view: overhead, live and dead track, throttle, direction, volts, amps, scale mph, turnout list | Done |
| Three generic locomotives and one generic power pack | Done |
| Premade layouts come with a feeder and a short train | Done |

## Done: Phase 5, 3D and the cab view (first rendering tier)

| Part | State |
|---|---|
| `packages/render3d`: Three.js used directly, no Vue | Done |
| Track meshes from the plan's own paths: roadbed, two rails, ties; heights and grades followed | Done |
| The table as a slab of foam in the benchwork outline | Done |
| Train as box vehicles that follow the simulation | Done |
| Cameras: overhead, trackside (drag, wheel or buttons), cab | Done |
| Loaded on demand; left out of the first-load budget; no prefetch | Done |
| Fallback to the plan view if 3D cannot start | Done |

## Done: Phase 6, foam terrain and scenery

| Part | State |
|---|---|
| Hills as stacked foam layers, one outline per layer, made and reshaped from a few numbers | Done |
| Foam layer table and side profile for a hill; sheet thickness; sheets to buy | Done |
| Full-size cutting templates, tiled across pages, with registration marks and calibration bars | Done |
| Tunnels and open cuts, derived from hills over the track, with a check | Done |
| Lakes, and bridges derived from track over water | Done |
| Six generic structures with a clearance check against the track | Done |
| Trees in clumps, clear of the track and the water | Done |
| Scenery in 3D: bare stepped foam or a smooth finished surface, water, buildings, trees, tunnel mouths | Done |
| Roads, made from a sketch of marked points; grade crossings worked out | Done |
| A hill drawn by hand from a sketch of its outline | Done |
| Raised track on a foam incline or on piers, drawn in 3D | Done |
| Brushing a hill; roads that climb; the incline in the foam count and templates | Not done |

## Done: Phase 7, photo render, DCC, more packs, two more catalogs

| Part | State |
|---|---|
| Up to four power packs; a feeder chooses its pack | Done |
| Block switches (a pack, or off) and reversing switches, set on the run screen | Done |
| Two packs feeding one block trip each other; common-rail wiring does not | Done |
| DCC mode: constant track power, a throttle, direction and momentum per train | Done, as the idea of DCC and not an emulation |
| Up to four trains, each at its own feeder; trains that meet stop | Done |
| "Render a photo": a path-traced PNG of the 3D view | Done |
| Atlas Code 55 and Peco Code 55 catalogs | Done as short lists, **every entry unverified** |
| Signals, sound | Not in version 1 |

## How it is checked

610 unit tests and 36 browser tests, each run in Chromium, Firefox and WebKit: axe-core on every screen in both themes, and a walkthrough for each phase. The newest ones run a train through the reversing loop while throwing its switch, run two trains from two packs and then in DCC, put a feeder through a block switch, draw a road and a hill by hand, and render a photo and check it is a real picture. First-load JavaScript and CSS are 300 KB of the 400 KB budget. The 3D view, the photo renderer and the 58 premade layout files are fetched only when asked for and are not counted; the check fails if any page loads one up front. CI runs all of it on every push to `staging`.

**Deployed:** production is live at railjoiner.netlify.app from `main` as of the first merge (2026-11-29), and `staging` deploys to staging--railjoiner.netlify.app on every push. The landing page scores 100 in all four Lighthouse categories on desktop. The custom domain is not set up yet.

**Other browsers:** every browser test now also runs in Firefox and in WebKit, the engine Safari uses, on each push. That found one real fault, fixed: in Firefox the first save waited for the "allow persistent storage" question, so opening a premade layout hung until it was answered. Two things are still open there. In the test build of Firefox the accessibility scanner itself crashes the page now and then (steadily on the benchwork screen with reach shading on and on the report dialog, occasionally elsewhere). The screens work in ordinary use in the same browser. I did not find the cause, so the scans run in Chromium and WebKit only; the rules they check are about the page's markup, which is the same in every browser. On the CI machine Firefox has no WebGL, so the 3D tests are skipped there and the app's 2D fallback is what it shows. And WebKit in a test harness is not Safari on a real Mac or iPhone, which nobody has tried.

**Not yet checked:** The 3D view and the photo have been seen only in a headless software renderer: I have looked at one photo, of the figure 8 at 12 passes, and it is correct but grainy. How long a photo takes on a real graphics card, and how it looks at 400 passes, I have not seen. **The cutting templates have not been printed.** Nobody has built a frame from the cut list, or a layout from one of the twelve new plans. The locomotive figures are invented. The browser tests step the simulation directly instead of waiting on the clock.

## Next

1. Set `RESEND_API_KEY`, `REPORT_TO` and `REPORT_FROM` in Netlify so reports can be emailed, and send one to see it arrive.
2. You verify the catalog facts listed below. The two new catalogs most of all: their turnout shapes are stand-ins.
2. Connect the repository to Netlify with `staging` as a branch deploy, and look at the result.
3. Try the app in real Safari, on a tablet, and with a screen reader. (Firefox and WebKit now run in the tests.)
4. Print a cutting template and measure the calibration bar.
5. Set up DNS for railjoiner.com.
6. What is left of the design: Kato versions of the Atlas-only plans, more layouts by board size, and a design pass on the screens that were built without a mockup.

## Catalog facts to verify

Entries carry `"verified": false` until checked, and the parts list says so on each line.

**Atlas Code 80.** The 2700/2701 turnouts are verified: you confirmed the diverging route (19 in radius, 15°) on 2026-11-28. Checked against Atlas's own catalog pages: part numbers, lengths and pack sizes for 2501, 2509 (and its contents), 2510, 2511, 2520, 2521, 2526; radii of the curves; that 2700 replaces a 5 in straight and ships with one 19 in radius section.

Still to verify:

- The arc angle of each curve (entered as 30° for full sections of 9 3/4 in and 11 in, 15° for half sections and for the 19 in radius). The catalog does not print angles.
- 2536 bumper: the part number is in Atlas's catalog; its length (entered as 1 3/4 in) and pack size (2) are not checked.
- 2535 rail joiners: part number and pack size (entered as 48) are from memory.
- 2500 Super-Flex: the part number is in Atlas's catalog; the 30 in section length and whether it is sold singly are not checked.

- 2541 over-and-under pier set and 2543 bridge piers: the part numbers and the pier heights (9/64 in steps up to 1 11/16 in) are as retailers list them, not checked against Atlas. The elevated layouts depend on the 1 11/16 in figure.

**Atlas Code 55 (new, all unverified).** 2000 flex, 2002 6 in straight, 2010 10 in radius curve, 2050 and 2052 turnouts: the part numbers are as retailers list them. 2051, 2053 and the 2090 joiners are from memory. **The #5 and #7 turnouts' shapes are worked out from the frog number, and their lengths (5 in and 6 in) are from memory.** A plan that depends on where a turnout's diverging leg ends should not be trusted until these are measured.

**Peco Code 55 (new, all unverified).** The medium radius Unifrog turnouts (SL-U395F, SL-U396F) are entered as retailers list them: 137 mm, 10 degrees, 457 mm radius. The small and large turnouts (124 mm and 305 mm radius; 162 mm and 914 mm radius), the SL-300F flex (914 mm) and the SL-310 joiners are from memory. Where the curve starts and ends inside each turnout is a stand-in.

**Looked up on 2026-11-29, against retailer listings (not the makers' own catalogs, so still marked unverified):**

- **Corrected:** Atlas 2500 Super-Flex is 29 1/2 in, not 30 in. Atlas 2536 bumper is 2 3/8 in, not 1 3/4 in. The Atlas catalog is now version 4, and every layout with a bumper or flex was regenerated and still fits its board.
- **Confirmed as entered:** Atlas 2535 joiners (48); Kato 20-000 (248 mm, 4), 20-010 (186 mm), 20-020 (124 mm), 20-040 (62 mm, 4), 20-110 (R282-45, 4), 20-030 (64 mm), the 718 mm radius of the #6 turnout, and the 310 mm length of the 20-210 double crossover.
- **Still from memory:** the #6 turnout's 186 mm length and 15 degree angle; the double crossover's 33 mm spacing; the 20-091 (45.5 mm) straight; the Kato bumper's length; whether the double crossover isolates its two tracks (one seller says it needs no special wiring, which fits, but is not proof).

**Kato Unitrack.** New this round: the 20-320 crossing (124 mm and 90 degrees are as retailers list it), the 20-210 double crossover (310 mm long, 33 mm between tracks, from memory; the shape of its diagonals is a stand-in), and the 20-030 (64 mm) and 20-091 (45.5 mm) straights, from memory. Everything else is from memory of the Kato range and needs checking against the current catalog: 20-000 (248 mm), 20-010 (186), 20-020 (124), 20-040 (62), 20-100 (R249-45), 20-110 (R282-45), 20-120 (R315-45), 20-150 (R718-15), 20-202 and 20-203 (#6 turnouts, 186 mm straight, 718 mm radius 15° diverging), all straights and curves in packs of 4, and the 20-048 bumper (50 mm, pack of 2).

## Decisions the design did not cover

Each of these is now written into `docs/DESIGN.md` (draft 7) where it changes the design.

- **Join slack is 1 mm, not 0.5 mm.** A Unitrack passing siding on #6 turnouts is 0.67 mm out by its own geometry (the turnout's straight is 186 mm, its curved route advances 185.83 mm). At 0.5 mm a correct, buildable siding would have shown as open.
- **The Atlas passing siding uses fitter straights.** With the turnout as entered, a siding does not come back to the main line on standard lengths. Stepping out through 2 1/2 in, 1 1/4 in and 5/8 in fitters on each diagonal brings it back within 0.08 mm. The main oval closes exactly. The plan is in `packages/catalogs/src/plans.ts` and is what the browser walkthrough builds. If the real turnout geometry differs, this plan changes.
- **Assortment-only pieces are their own catalog entries** (`atlas-c80:2509-2.5` and so on), and the parts list buys them as assortment packs.
- **The Kato siding uses #6 turnouts**, not #4, which need trimmed fitter pieces.
- **Kato #4 turnouts are in, without the 60 mm fitter piece.** The 20-220 and 20-221 are entered as 126 mm long (from memory; one retailer gives 124 mm) with a 481 mm radius, 15° diverging route (as a T-TRAK guide lists them), power-routing as they leave the factory. The 60 mm straight that comes in the box is not in the catalog, so a loop with a #4 in it is made 2 mm longer on both sides with a 64 mm straight instead. A #4 passing siding is 0.03 mm out by its own geometry and shows as a slack joint.
- **A chosen part stays chosen.** After Enter places a piece the same part is ready on the new open end, so Enter lays the next one. Escape stops. When a piece closes a gap the selection jumps to the next open end.
- **Delete walks back along the line:** after deleting a piece the selection lands on the end it was joined to.
- **R and Alt+arrows only move a piece that is joined to nothing.** A joined piece is moved by dragging it free or deleting it.
- **Owned inventory is counted in pieces** (packs, for an assortment), entered as a number, not ticked.
- **The default buy link is a DuckDuckGo search** for maker, line and part number. A custom shop link must start with `https://`.
- **An imported layout never overwrites one already in the browser.** If its id is taken it arrives as a copy.
- **Draft 5 documents migrate.** The migration runner's one step turns the draft 5 shape (inches, arrays, stored joints) into version 1. No such files exist in the wild; it exercises the runner with a real change.
- **Touch:** tap selects, drag moves a piece or pans the table, two fingers pinch to zoom.
- **Nuxt UI is installed and mapped onto the tokens, but Phase 1 uses native controls** (select, input, button), which already match the look and are accessible. Nuxt UI earns its place when dialogs and menus arrive.
- **The landing page** is built from the README text; it has not had a design pass.
- **The bundle check counts every script and stylesheet the build emits**, not only the first page's, because nothing heavy exists yet.

## Decisions made in Phase 2

- **Flex is three clothoids, not arcs with easements bolted on.** One shape covers bends, S-bends and half turns, and curvature is continuous throughout. The cost: the tightest point of a bend is tighter than a plain arc through the same ends, because the ends are eased.
- **A flex end is always straight (zero curvature).** Joined to a curved sectional piece, that is an easement into the curve.
- **A free flex end bends evenly toward where it is put**, as a single arc would; R turns it from there.
- **A flex run joined at both ends cannot be edited**, only deleted and laid again.
- **Limits live in the layout** (`rules`), so a plan carries its own minimum radius. This is an optional field added to version 1 of the document; nothing has been released, so there is no version bump.
- **Layout files are bounded.** A security review of the first Phase 2 commit pointed out that extreme numbers in an imported file could stall the tab. Positions, lengths, curvatures and counts are now limited in the schema, and the two loops involved are capped.
- **The Atlas catalog is now version 2** (flex added). A layout saved against version 1 shows a notice when opened and is then recorded against version 2.
- **A turnout's off-route leg is left alone by an even grade.** It keeps its height and shows up in the checks if that makes it too steep.

## Decisions made in Phase 3

- **Benchwork came first.** The Atlas turnout geometry was unconfirmed when this phase started; once you confirmed it, the turnout layouts followed.
- **Bumpers are a piece type of their own**: one connection point and a stub of rail. They end spurs and shelf layouts so that a finished plan has no open ends.
- **A turnout over a cross member does not fail a premade layout.** It is advice about the frame, which the builder can shift, and several premade layouts show it.
- **Shelf layouts are 12 in deep on wall-shelf benchwork**, with only the front edge reachable. The door layout is on a 36 × 80 in door.
- **Premade layouts are generated, not hand-edited.** Change `defs.ts` or a catalog, run `pnpm --filter @railjoiner/layouts generate`, and commit the files. The test fails if they are stale.
- **Opening a premade layout makes a copy.** It gets a new id and is saved as the user's own.
- **The L loop uses two radii**: 11 in for its five right-hand turns and 19 in for the one left-hand turn. With those the straights are whole 5 in sections and the loop closes exactly.
- **Benchwork is strict in the document now.** Only the seven styles and four lumber sizes are accepted.
- **The frame is a starting drawing, not a structural design.** Rails on the long way are full length and the others fit between; legs go at corners and every 6 ft. Leg length is rail height less the foam, ignoring roadbed and rail.
- **A door has no frame drawn**, since the door is the frame. Its list is the foam and a set of folding legs.
- **Changing the tabletop shape resets which edges can be stood at**, because the edges are renumbered.
- **The fit check is on the bounding rectangle**, turned either way.

## Decisions made in Phase 4

- **Rails are followed separately**, with the rule for which rail meets which at a joint taken from which way each piece's paths run. A reverse loop shorts because of that rule, not because loops are detected.
- **A power-routing turnout is modeled by leaving the unselected route's frog rail unfed.** That gives dead sidings correctly. It does not model the short you get by feeding a power-routing turnout from its frog end, which needs the frog's polarity.
- **Kato #6 turnouts are entered as power-routing; Atlas turnouts as not.** Unverified for Kato.
- **Turnout positions are saved with the layout in the browser** but are not in the layout file and are not undone.
- **The train is a point at the front of the locomotive** with the cars walked back from it. Vehicles have no trucks or overhang yet.
- **A train that hits a bumper, runs off an open end or derails stops until it is put back.** Nothing is damaged and nothing bounces.
- **"Forward" on the pack** drives a train from the start of the feeder's piece toward its end. Swapping the feeder's wires reverses it, as it would.
- **Blocks are drawn by line style in order of size**: the largest heavy, the next thin, the next dashed. Named blocks with chosen styles wait for block switches.
- **The locomotive is drawn in the accent color** on the run view, as the mockup does. That is a fourth use of the accent beyond the three in `docs/UI.md`.
- **Draft 5 wiring and roster are dropped by the migration** rather than carried over; they were sketches in a different shape.

## Decisions made in Phase 5

- **3D is a choice on the run screen, not a screen of its own.** The 2D plan is the default; overhead, trackside and cab are switches beside it.
- **Track meshes are generated, not modeled.** Roadbed, rails and ties are built from the same line, arc and spiral segments everything else uses, so flex and grades need nothing extra.
- **Vehicles are boxes.** A dark locomotive with a bright hood, cars in a few muted colors. Real models, trucks and overhang wait for assets.
- **The cab camera hides the locomotive** and sits at its front, about 9 scale feet above the rail.
- **The 3D views cannot throw a turnout by clicking**; the turnout list does it in every view.
- **Prefetch hints are off for the whole site**, so catalogs and premade layouts are also fetched only when chosen.
- **No shadows, no environment map, no physically based lighting yet.** That is the second rendering tier.

## Decisions made in Phase 6

- **Hills are generated shapes, not drawn ones.** A rounded outline with a gentle wobble, repeated a step smaller for each layer. The stored data is still one polygon per layer, so freehand hills can be added without changing the file.
- **A hill is a tunnel if it is deep enough anywhere along the track**, and then all of the track under it is tunnel. Three layers of 1 in foam over ground-level track is exactly enough with the default 2 in clearance.
- **Things are placed at a marked point**, set by clicking the drawing or typing its position, so everything can be done from the keyboard. Nothing is dragged.
- **Lakes cannot be resized**, only moved or removed, because only their outline is stored.
- **A change that would make the layout unreadable is undone on the spot.** Every change is checked against the same rules a file is checked against when opened; one that fails (a 31st hill, a tabletop 100 km wide) is reverted and never saved. Before this, the screens could save a layout that the next open would refuse.
- **Scenery sizes are capped** (30 hills, 30 lakes, 300 structures, 2,000 trees) after a security review showed many large hills could make the tunnel search slow. The search also has a work budget and says when it cannot finish.
- **Templates are sized for a 180 × 250 mm printable area**, which fits both Letter and A4 with 12 mm margins.
- **Draft 5 terrain and scenery are dropped by the migration.**
- **The 3D hill does not have a hole through it.** The track runs inside the solid hill and a dark frame marks each mouth; from the cab, inside a tunnel, you see the inside of the hill.

## Decisions made in finishing phases 3 and 6, and in phase 7

- **A premade layout is only offered in a track system I can stand behind.** That is why two are Kato only and fourteen are Atlas only. See the list under Phase 3.
- **The elevated plans carry their own clearance limit**, 1 11/16 in instead of the default 2 in, because that is what an Atlas pier gives.
- **Over-and-under tracks cross in the middle of a section, never at a joint**, and the upper track is level there.
- **L and U tabletops are cut by rule**: the largest corner or slot that keeps 2 1/2 in clear of the track.
- **Double-track layouts come with two packs and two trains.** The Kato double crossover is entered as isolating, so the two tracks stay on their own packs until it is set to cross.
- **Switch positions are kept like turnout positions**: with the layout in the browser, not in the layout file, and not undone.
- **A block switch sits where its feeder was wired until it is moved.**
- **Each train stands at its own feeder**, in the order the feeders were added. A train with nowhere clear to stand is left off, with a message.
- **DCC is the idea, not the protocol.** Addresses are labels. There is no programming track, no functions and no sound.
- **Collisions are by shape**: each vehicle is a bar along the track, so trains pass on parallel tracks and on different levels.
- **Roads lie flat on the table.** A road under raised track is not a grade crossing.
- **A drawn hill's upper layers are its outline drawn in toward the middle.** A deeply notched outline can overhang.
- **The photo is the size of the view on screen**, lit by the scene's sun and a plain sky. The path tracer gets a plain copy of the scene because it cannot draw instanced meshes or several materials on one mesh; I found that by looking at the first photo, which had a red hill and no trees.
- **A layout is stored as a plain copy, and a failed save is shown.** A reactive array left inside a layout made the browser's database refuse the whole thing, silently. My own test found it.
- **The grade-crossing search has a work budget**, after a security review pointed out that a file with many long roads could stall the page.

## Decisions made after the first release to production

- **Suggested scenery is worked out by rule, not drawn by hand**, so every layout has some and a test can check it. It keeps clear of the track, so it never makes a tunnel.
- **A premade layout's scenery can be left behind** with a switch in the library; it is on by default.
- **The 2 × 4 ft layouts have 2 in of clear table at the edge**, not 2 1/2 in, because the tightest standard curves leave no more.
- **The 4 × 8 ft twice-around's yard is short** (three tracks of one to three cars). The level side of the main line is the only place a yard can leave it without switching on a grade, and that leaves little length.
- **A coffee table is a shadow box built from scratch**: sides round the frame, a ledge, and a glass top, with 5 to 8 in clear under the glass. Its default height puts the glass 18 in from the floor. The sizes are worked out for a rectangular top only. Nobody has built one from this list.
- **Settings and About follow Drafter's.** Units and theme moved from the index column into Settings. About shows the version, now 0.1.0, with the build's commit.
- **Reports are the one thing that is not a static file.** A Netlify Function, taken from Drafter's, emails a report through Resend. Without its three environment variables the forms open a GitHub issue instead, so nothing depends on it. **The function has not sent a real email yet**: its logic is tested with a stand-in for Resend, and the forms are tested with a stand-in for the function.
- **Every report carries the version, system and browser**, shown in the form before it is sent. It cannot be switched off, because a report without them is hard to act on. Layout names and contents are never included.
- **The maker is named** in About and in the page's author tags, as Drafter names him.
- **A change made just before leaving the page is kept.** Autosave waits 0.3 s, and the save started as a page closes does not always finish. So on the way out the unsaved layout is also written to the browser's simpler store, which cannot be cut short, and used the next time that layout opens if it is newer. A test of mine that happened to leave a page quickly found this.
- **A new project starts on the layouts screen.** The landing page, the app's bare address and "new layout" on the plan all lead there. A deep link straight to another screen still opens that screen.
- **Selecting a piece no longer moves the plan.** The details panel made the row taller and wider, the drawing stretched with it, and the plan re-fitted itself lower down; a right-click showed it because it selects the piece. The drawing now takes its height from the window, and keeps its scale and top left corner when its width changes. Focus moving into and out of a menu no longer scrolls the page, a control-click (a right-click on a Mac) no longer starts a drag, and Escape closes a menu wherever focus is.
- **Three more coffee-table layouts**: a figure 8 through a crossing and a two-train double-track with crossover in Kato, on 216 mm radius curves (a part added for them), and an Atlas oval with a yard.
- **Eleven more layouts, some of them more complex.** By board: a hollow-core door, 3 × 5 ft and 4 × 4 ft double-track mains with a yard, a 3 × 5 ft oval with yard, and Kato double-track plans for 30 × 60 in and 5 × 9 ft. More complex: a 4 × 8 ft twice-around with both a yard and a passing siding; double-track mains with a yard at each end for 4 × 8 and 5 × 9 ft; and Kato double-track plans with a crossover and two sidings for 4 × 8 and 5 × 9 ft. They are built from the same checked parts (the ladder, the siding, the crossover), put together in more ways.
- **Every premade layout is now checked for power**: no shorts, every piece of track reachable by some setting of the turnouts, and each pack feeding its own track. Sidings behind Kato's power-routing turnouts are dead until thrown, which is correct.
- **Number fields on the run screen keep what is typed.** They were redrawn with their old value whenever the speed readout changed, so typing while a train moved could wipe the digits. A flaky test led to it.
- **The drawing menus also open from a button** beside each drawing, for the keyboard and for touch.
- **A photo can be made from the run screen**, with the trains in it; they hold still while it renders.
- **Three more designs:** a folded dogbone for 4 × 8 ft, and the L continuous loop and L loop with spur in Kato, which close exactly once three 64 mm straights make up twice the curve radius.
- **Right-click opens the app's menu, not the browser's**, on the four drawings. Everything in a menu is also in the side panel, so nothing depends on a right mouse button.

## Known gaps

- No way to delete a saved layout from the browser.
- One piece is selected at a time; there is no multi-select or group move.
- No ruler on the plan (the mockup has one). The benchwork outline is drawn.
- Heights are edited as numbers in the side panel; they are not labelled on the plan itself.
- Track lying on top of other track along its length is not flagged; only crossings are.
- Kato Unitrack has no flex part in the catalog.
- Foam for the hills is counted on the scenery view, not in the parts list.
- Scenery is not shown on the plan or the 2D run view.
- No sound, no signals. A wheelset bridging a gap between two packs is not modeled.
- Roads do not appear in the cutting templates or the parts list, and cannot be reshaped after they are made, only moved, widened or removed.
- Kato Unitrack, Atlas Code 55 and Peco Code 55 have no pier parts, so their raised track is not counted in the parts list.
- A stall drawing extra current is not modeled.
- The 2D run view cannot pan or zoom. The cab camera looks straight ahead and does not lean into curves or grades.
- Turnout points are not shown moving in 3D, and dead track looks the same as live track there.
- A custom tabletop outline (not a rectangle, L or U) cannot be resized in the benchwork view.
- Lumber and sheets are listed on the benchwork view, not in the parts list with the track.
- No PDF export; printing uses the browser.
- The engine could move to a Web Worker later; today it runs on the main thread.
