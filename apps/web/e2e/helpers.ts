import { expect, test, type Page } from '@playwright/test'

/** Opens the planner and waits until the catalog and the saved layout are loaded. */
export async function openPlanner(page: Page): Promise<void> {
  await page.goto('/app/plan')
  await expect(page.getByRole('button', { name: /^2501/ })).toBeVisible()
  await expect(page.locator('.ed-svg')).toBeVisible()
}

const isWebkit = (page: Page): boolean =>
  page.context().browser()?.browserType().name() === 'webkit'

/**
 * Moves focus to the next control, as a keyboard user does. Safari moves through every
 * control with Option+Tab; plain Tab there skips buttons and links unless "press Tab to
 * highlight each item" is on in its settings.
 */
export async function nextControl(page: Page): Promise<void> {
  await page.keyboard.press(isWebkit(page) ? 'Alt+Tab' : 'Tab')
}

/**
 * Moves focus with the Tab key alone until it lands on the element whose accessible text
 * starts with `text`. Fails if a full trip round the page does not find it.
 */
export async function tabTo(page: Page, text: string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      // Past the last control Firefox hands focus to the browser's own toolbar, which the
      // test cannot see. A person would Tab on into the page again: start it from the top.
      if (el === document.body) {
        document.querySelector<HTMLElement>('a.skip')?.focus()
        return ''
      }
      const label = (el as HTMLInputElement | null)?.labels?.[0]?.textContent
      return (el?.getAttribute('aria-label') ?? label ?? el?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim()
    })
    if (focused.startsWith(text)) return
    await nextControl(page)
  }
  throw new Error(`Tab never reached "${text}"`)
}

/** Chooses a part from the part strip and places it, all from the keyboard. */
export async function add(page: Page, part: string, count = 1, turns = 0): Promise<void> {
  await tabTo(page, part)
  await page.keyboard.press('Enter')
  for (let i = 0; i < turns; i++) await page.keyboard.press('f')
  for (let i = 0; i < count; i++) await page.keyboard.press('Enter')
}

/** The Atlas Code 80 oval with a passing siding, built the way a keyboard user would. */
export async function buildAtlasOvalWithSiding(page: Page): Promise<void> {
  const straight = '2501'
  const fit25 = '2509 2 1/2'
  const fit125 = '2509 1 1/4'
  const fit06 = '2509 5/8'
  const curve = '2520'
  const wide = '2526'
  // Main line: right-hand turnout, the top straight, left-hand turnout entered by its straight leg.
  await add(page, '2701')
  await add(page, straight, 4)
  await add(page, fit25)
  await add(page, fit06)
  await add(page, '2700', 1, 1)
  await add(page, curve, 6)
  await add(page, straight, 6)
  await add(page, fit25)
  await add(page, fit06)
  await add(page, curve, 6)
  // The main line is closed, so the editor has moved to the first turnout's diverging leg.
  await add(page, fit25)
  await add(page, fit125)
  await add(page, fit06)
  await add(page, wide, 1, 1)
  await add(page, straight)
  await add(page, wide, 1, 1)
  await add(page, fit06)
  await add(page, fit125)
  await add(page, fit25)
}

/**
 * Skips a test of the 3D view where the browser has no WebGL 2, as headless Firefox on a
 * machine with no graphics card has not. The app itself falls back to the 2D views there and
 * says so; that fallback is what a person would see, and it is not what these tests are about.
 */
export async function needs3d(page: Page): Promise<void> {
  const has = await page.evaluate(() => {
    try {
      return Boolean(document.createElement('canvas').getContext('webgl2'))
    } catch {
      return false
    }
  })
  test.skip(!has, 'this browser has no WebGL 2 here, so the app shows its 2D fallback')
}
