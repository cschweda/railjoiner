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

Checked by: 59 unit tests, 9 browser tests (axe-core on the landing page, plan and parts list in both themes; the keyboard-only "done means" walkthrough; single tab stop; phone view). Built JavaScript and CSS total about 220 KB gzip against the 400 KB budget.

CI passes on GitHub for the `staging` branch.

**Not yet checked:** nothing has been deployed to Netlify, so `netlify.toml` is untested. Tested in Chromium only; Firefox and Safari have not been tried, and neither has a real touch screen or a screen reader.

## Next

1. You verify the catalog facts listed below.
2. Connect the repository to Netlify with `staging` as a branch deploy, and look at the result.
3. Try the editor in Safari and Firefox, on a tablet, and with a screen reader.
4. Phase 2: flex track and elevations.

## Catalog facts to verify

Entries carry `"verified": false` until checked, and the parts list says so on each line.

**Atlas Code 80.** Checked against Atlas's own catalog pages: part numbers, lengths and pack sizes for 2501, 2509 (and its contents), 2510, 2511, 2520, 2521, 2526; radii of the curves; that 2700 replaces a 5 in straight and ships with one 19 in radius section.

Still to verify:

- The arc angle of each curve (entered as 30° for full sections of 9 3/4 in and 11 in, 15° for half sections and for the 19 in radius). The catalog does not print angles.
- **The 2700/2701 diverging route.** Entered as a 19 in radius, 15° arc. Atlas's catalog gives the turnout angle as 14° 15', so the real route may differ. This decides whether the passing siding below is right. Needs a measurement or a maker drawing.
- 2535 rail joiners: part number and pack size (entered as 48) are from memory.

**Kato Unitrack.** Everything is from memory of the Kato range and needs checking against the current catalog: 20-000 (248 mm), 20-010 (186), 20-020 (124), 20-040 (62), 20-100 (R249-45), 20-110 (R282-45), 20-120 (R315-45), 20-150 (R718-15), 20-202 and 20-203 (#6 turnouts, 186 mm straight, 718 mm radius 15° diverging), all straights and curves in packs of 4.

## Decisions the design did not cover

Each of these is now written into `docs/DESIGN.md` (draft 7) where it changes the design.

- **Join slack is 1 mm, not 0.5 mm.** A Unitrack passing siding on #6 turnouts is 0.67 mm out by its own geometry (the turnout's straight is 186 mm, its curved route advances 185.83 mm). At 0.5 mm a correct, buildable siding would have shown as open.
- **The Atlas passing siding uses fitter straights.** With the turnout as entered, a siding does not come back to the main line on standard lengths. Stepping out through 2 1/2 in, 1 1/4 in and 5/8 in fitters on each diagonal brings it back within 0.08 mm. The main oval closes exactly. The plan is in `packages/catalogs/src/plans.ts` and is what the browser walkthrough builds. If the real turnout geometry differs, this plan changes.
- **Assortment-only pieces are their own catalog entries** (`atlas-c80:2509-2.5` and so on), and the parts list buys them as assortment packs.
- **The Kato siding uses #6 turnouts**, not #4, which need trimmed fitter pieces.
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

## Known gaps in Phase 1

- No way to delete a saved layout from the browser.
- One piece is selected at a time; there is no multi-select or group move.
- No ruler on the plan (the mockup has one). The benchwork outline is drawn.
- The index column shows plan and parts list only; the other four views appear as they are built.
- The engine could move to a Web Worker later; today it runs on the main thread.
