import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/** Right-clicking something on a drawing opens a menu of what can be done with it. */

async function openOval(page: Page, scenery = true) {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^basic oval/ })
    .first()
    .click()
  if (!scenery) await page.locator('[data-test="with-scenery"]').uncheck()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
}
const menu = (page: Page) => page.locator('[data-test="menu"]')

test('right-click a piece of track to wire it or delete it', async ({ page }) => {
  await openOval(page)
  const pieces = page.locator('.ed [data-piece]')
  await expect(pieces).toHaveCount(20)

  // The browser's own menu does not open; ours does, for the piece under the pointer.
  await pieces.nth(5).click({ button: 'right' })
  await expect(menu(page)).toBeVisible()
  await expect(menu(page)).toHaveAttribute('aria-label', /^2520, 11 in radius curve/)
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  expect(
    (await new AxeBuilder({ page }).include('[data-test="menu"]').analyze()).violations,
  ).toEqual([])

  // Arrow keys move through it and Escape closes it, putting focus back on the plan.
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem').nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)

  // Feed power from the menu, then delete the piece from it.
  await pieces.nth(5).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'feed power here' }).click()
  await expect(page.getByRole('button', { name: 'remove the feeder' })).toBeVisible()
  await pieces.nth(5).click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: "swap the feeder's wires" })).toBeVisible()
  await page.getByRole('menuitem', { name: 'delete this piece' }).click()
  await expect(pieces).toHaveCount(19)

  // On the empty table the menu is about the plan, and undo is in it.
  await page.locator('.ed-svg').click({ button: 'right', position: { x: 5, y: 5 } })
  await expect(menu(page)).toHaveAttribute('aria-label', 'the plan')
  await page.getByRole('menuitem', { name: 'undo' }).click()
  await expect(pieces).toHaveCount(20)

  // From the keyboard, the menu key opens the menu for the selected piece.
  await page.locator('.ed').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+F10')
  await expect(menu(page)).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'delete this piece' })).toBeVisible()
  await page.keyboard.press('Escape')
})

test('right-click the scenery, the benchwork and the run view', async ({ page }) => {
  await openOval(page)

  // The suggested scenery came along: right-click its hill to add a layer or remove it.
  await page.getByRole('link', { name: 'scenery', exact: true }).click()
  const hills = page.locator('[data-test="counts"] .pc').filter({ hasText: 'hills' }).locator('dd')
  await expect(hills).toHaveText('1')
  const before = await page.locator('.sc-hill polygon').count()
  await page.locator('.sc-hill polygon').first().click({ button: 'right', force: true })
  await expect(menu(page)).toHaveAttribute('aria-label', 'hill 1')
  await page.getByRole('menuitem', { name: 'add a layer of foam' }).click()
  await expect(page.locator('.sc-hill polygon')).toHaveCount(before + 1)
  await page.locator('.sc-hill polygon').first().click({ button: 'right', force: true })
  await page.getByRole('menuitem', { name: 'remove it' }).click()
  await expect(hills).toHaveText('0')

  // On open ground the menu adds things where the pointer is.
  await page.locator('svg.bw').click({ button: 'right', position: { x: 30, y: 30 } })
  await expect(menu(page)).toHaveAttribute('aria-label', 'add here')
  await page.getByRole('menuitem', { name: 'add a hill here' }).click()
  await expect(hills).toHaveText('1')

  // The same menus open from a button, for the keyboard and for touch.
  await page.locator('[data-test="drawing-menu"]').focus()
  await page.keyboard.press('Enter')
  await expect(menu(page)).toHaveAttribute('aria-label', 'hill 1')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-test="drawing-menu"]')).toBeFocused()

  // Benchwork: an edge of the table can be marked as one you cannot stand at.
  await page.getByRole('link', { name: 'benchwork', exact: true }).click()
  await page.locator('[data-test="drawing-menu"]').click()
  await expect(menu(page)).toHaveAttribute('aria-label', 'the benchwork')
  await expect(page.getByRole('menuitem', { name: 'print' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page
    .locator('svg.bw')
    .first()
    .click({ button: 'right', position: { x: 300, y: 12 } })
  await expect(menu(page)).toHaveAttribute('aria-label', /^edge \d of the table/)
  await page.getByRole('menuitem', { name: 'I cannot stand at this edge' }).click()
  await page
    .locator('svg.bw')
    .first()
    .click({ button: 'right', position: { x: 300, y: 12 } })
  await expect(page.getByRole('menuitem', { name: 'I can stand at this edge' })).toBeVisible()
  await page.keyboard.press('Escape')

  // Run: the menu puts the train back and switches views.
  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('.rn-loco')).toBeVisible()
  await page.locator('.rn').click({ button: 'right', position: { x: 40, y: 40 } })
  await expect(
    page.getByRole('menuitem', { name: 'put the train back at the start' }),
  ).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'cab view' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await page.locator('[data-test="drawing-menu"]').click()
  await expect(page.getByRole('menuitem', { name: 'trackside view' })).toBeVisible()
  await page.keyboard.press('Escape')
})

test('a premade layout can be opened without its suggested scenery', async ({ page }) => {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^4 × 8, double-track main with yard/ })
    .first()
    .click()
  // The preview shows the scenery that would come along.
  await expect(page.locator('.preview .sc-hill')).toHaveCount(1)
  await page.locator('[data-test="with-scenery"]').uncheck()
  await expect(page.locator('.preview .sc-hill')).toHaveCount(0)
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'scenery', exact: true }).click()
  await expect(
    page.locator('[data-test="counts"] .pc').filter({ hasText: 'hills' }).locator('dd'),
  ).toHaveText('0')
})

test('a right-click moves nothing: not the page, not the drawing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 620 })
  await openOval(page)
  // Where the page is scrolled to, where the drawing sits in it, where the plan's top left
  // corner is, and its scale. (How much of the plan shows to the right may change, as the
  // panel beside the drawing fills in; nothing on the table moves when it does.)
  const state = () =>
    page.evaluate(() => {
      const svg = document.querySelector('.ed-svg')!
      const [x, y, w] = svg.getAttribute('viewBox')!.split(' ').map(Number) as [
        number,
        number,
        number,
      ]
      const box = document.querySelector('.ed')!.getBoundingClientRect()
      return {
        scroll: Math.round(scrollY),
        top: Math.round(box.top),
        left: Math.round(box.left),
        x: Math.round(x * 100),
        y: Math.round(y * 100),
        scale: Math.round((w / box.width) * 10000),
      }
    })
  // A piece that is on screen, right-clicked with the mouse itself, so the test's own
  // "scroll into view" plays no part.
  const boxes = await page.locator('.ed [data-piece]').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }),
  )
  const at = boxes.find((b) => b.y > 200 && b.y < 560)!
  // Let the page finish laying itself out (fonts, the fitted plan) before measuring.
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  const before = await state()
  // The editor hears of a change in its width a moment after the browser lays the page out,
  // so the comparison waits for the two to agree, as the eye does.
  const same = () =>
    expect(async () => expect(await state()).toEqual(before)).toPass({ timeout: 3000 })

  for (const modifiers of [[], ['Control']] as const) {
    // A right-click, and a control-click, which is a right-click on a Mac.
    if (modifiers.length) {
      await page.keyboard.down('Control')
      await page.mouse.move(at.x, at.y)
      await page.mouse.down()
      await page
        .locator('.ed')
        .dispatchEvent('contextmenu', { clientX: at.x, clientY: at.y, button: 0 })
      await page.mouse.up()
      await page.keyboard.up('Control')
    } else {
      await page.mouse.click(at.x, at.y, { button: 'right' })
    }
    await expect(menu(page)).toBeVisible()
    await same()
    // Moving the pointer with the menu open, and after it closes, drags nothing.
    await page.mouse.move(at.x + 80, at.y - 60)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await page.mouse.move(at.x + 160, at.y - 120)
    await same()
  }
})
