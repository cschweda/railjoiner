# UI direction: Line diagram

This is the chosen look for Railjoiner, and the only place its tokens are written down. The wordmark is lowercase "railjoiner". Reference screens are in `ui/`: open `layouts.html`, `plan.html`, `scenery.html` and `run.html` in a browser. Each has a working dark and light switch, and the run screen has working throttles. They are static mockups with sample data.

**Precedence:** `docs/DESIGN.md` wins over this file, and this file wins over the mockups.

## Principles

- Track is drawn as a line diagram. Blocks differ by line style (heavy, thin, dashed), never by color alone. Turnouts are rings. Until wiring exists, all track is heavy.
- One accent, used sparingly: the current selection, the active navigation item, one marker on the primary action, and the locomotive on the run view. Nothing else. The accent is for marks, never for text (see Contrast).
- One typeface, lowercase interface text, very large tabular numerals for part numbers and counts. No monospace. Lowercase is written in the strings, not applied with `text-transform`; proper names (Atlas, Kato) keep their capitals.
- Square corners, hairline rules, flat color. No cards, shadows or gradients.
- Layout: a narrow index column on the left (name, views, parts list, theme), a wide content column with an oversized view title, data columns on the right, a part strip along the bottom.
- Dark is the default theme. Light is a full peer. In the cab view the chrome follows the theme like every other view, and the scene through the windshield is always rendered in daylight.
- Scenery and the cab scene use natural color; the chrome around them stays monochrome.

## Tokens

Keep them in one stylesheet as CSS custom properties; nothing hard-coded in components.

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--bg` | `#111315` | `#F3F2EE` | Page |
| `--fg` | `#F5F5F2` | `#111315` | Text, track, focus ring |
| `--mu` | `#9DA1A6` | `#5A5E63` | Secondary text, control borders, benchwork outline |
| `--ru` | `#2E3237` | `#CFCDC6` | Dividing rules only |
| `--ac` | `#FF4A1C` | `#D93A0E` | Accent marks |

- Type: Inter Tight 400, 500, 600, self-hosted; fallback Helvetica, Arial, sans-serif.
- Scale: view title 96px / 0.85, weight 600, tracking -0.05em. Big numerals 72px / 0.9, weight 600. Body 15 to 17px. Labels 13px in `--mu`. Below 1024 px wide the view title steps down to 64px and big numerals to 56px.
- Controls: 44px minimum target. Primary action is a `--fg` block with `--bg` text.

## Contrast

Measured ratios against `--bg`:

| Pair | Dark | Light | Good for |
|---|---|---|---|
| `--fg` | 17.1 | 16.6 | Any text |
| `--mu` | 7.2 | 5.8 | Any text, control borders |
| `--ac` | 5.5 | 4.1 | Graphics and marks (3:1). Not text: light fails 4.5:1. |
| `--ru` | 1.4 | 1.4 | Decoration only |

- `--ru` is for hairlines that separate things already separated by space. Anything a user must see to operate the page (the edge of a select or input, an unchecked checkbox, the benchwork outline, a ruler) uses `--mu` or `--fg`.
- Every text pair is 4.5:1 or better and every meaningful graphic 3:1, in both themes. The light accent is darker for that reason.
- Selection is never shown by the accent alone: a selected piece also gets square end markers, a pressed toggle also gets weight 600 and a filled square.

## Focus

- Every focusable element shows `outline: 2px solid var(--fg); outline-offset: 2px` on `:focus-visible`. Square, like everything else.
- The focus ring is `--fg`, not the accent, so focus and selection stay distinguishable.
- In the SVG editor the focused piece gets the same ring drawn as a 2px `--fg` outline offset from the track line.

## Nuxt UI

Nuxt UI supplies behavior (dialogs, selects, menus, tooltips, focus trapping). Its default look is not used.

- Map Nuxt UI's theme variables onto the tokens above in the one token stylesheet (background, text, muted text, border, primary), and set its radius variable to 0. Check the Nuxt UI v4 theming docs for the current variable names.
- Remove shadows and rings from the component theme in `app.config.ts`.
- Color mode uses the `dark` and `light` classes, with dark as the default rather than following the system setting.
- If a Nuxt UI component cannot be made to match, build a small one on its headless primitive instead of bending the look.

## Screens

| File | View | What to take from it |
|---|---|---|
| `ui/layouts.html` | Layouts | 22 premade layouts as line-diagram tiles grouped by benchwork shape (table, L, shelf, U); the selected layout with suggested scenery and elevations; the shopping list with part numbers. |
| `ui/plan.html` | Plan | Track as a line diagram, ruler, benchwork layer, selected piece with part number, blocks by line style, layers list, part strip. |
| `ui/scenery.html` | Scenery | Tilted 3D stand-in, foam layer table and side profile, counts strip, "render a photo". |
| `ui/run.html` | Run | Daylight cab scene framed by the themed chrome (dark by default), two power packs with large scale-mph numerals, direction and view switches. |

## Where the mockups differ from the design

The design wins in each case.

- **Navigation:** the app's index column has five views: layouts, plan, benchwork, scenery, run. The mockups show four because benchwork is not mocked yet.
- **Parts list:** in the app it is its own panel, opened from the index column in any view. In the mockups the link goes to the layouts screen, where the list is drawn.
- **Units:** the mockups show inches, which is the default display. The document stores millimeters.
- **Blocks and flex:** the plan mockup shows three blocks and flex track. Phase 1 has neither: all track is heavy and the palette holds sectional pieces only.
- **Signals:** "signal clear" on the run screen is not in version 1.
- The mockups load Inter Tight from Google Fonts. The app self-hosts it.
- The mockups use inline styles and a few utility classes. Build real components on the tokens instead.
- The 3D view in `scenery.html` is a flat drawing tilted with CSS. The app renders it with Three.js.
- Part numbers and quantities in the mockups are samples.

## Not mocked up yet

The benchwork drawing with cut list, the standalone parts list panel, the layout checks list, the foam template print view, the landing page, and the phone views (library, read-only plan, parts list). All of these are now built without a mockup, following the principles above; they have not had a design pass.
