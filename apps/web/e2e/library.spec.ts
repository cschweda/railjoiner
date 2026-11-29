import { expect, test } from '@playwright/test'
import { tabTo } from './helpers'

/** Phase 3: choose a premade layout, open it as a plan, and read its benchwork cut list. */
test('open a premade layout and get a cut list for its benchwork', async ({ page }) => {
  await page.goto('/app/layouts')
  await expect(page.locator('[data-test="count"]')).toHaveText('47 of 47 layouts')

  // Filters narrow the library.
  await page.locator('#f-system').selectOption('kato-unitrack')
  await expect(page.locator('[data-test="count"]')).toHaveText('16 of 47 layouts')
  await page.locator('#f-space').selectOption('coffee')
  await expect(page.locator('[data-test="count"]')).toHaveText('4 of 47 layouts')
  await page.locator('#f-space').selectOption('any')
  await page.locator('#f-shape').selectOption('L')
  await expect(page.locator('[data-test="count"]')).toHaveText('2 of 47 layouts')
  await page.locator('#f-system').selectOption('any')
  await expect(page.locator('[data-test="count"]')).toHaveText('7 of 47 layouts')
  await page.locator('#f-shape').selectOption('any')

  // Choose the Kato passing siding from the keyboard and open it.
  await tabTo(page, 'oval with passing siding')
  await page.keyboard.press('Enter')
  const row = page
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: '20-203', exact: true }) })
  await expect(row).toContainText('#6 turnout, right')
  await tabTo(page, 'open in planner')
  await page.keyboard.press('Enter')

  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await expect(page.locator('[data-test="summary"]')).toHaveText(/20 pieces · 0 open ends/)
  await expect(page.locator('[data-test="loop"]')).toHaveText('closed loop')
  await expect(page.locator('.ed-piece')).toHaveCount(20)
  await expect(page.locator('#layout-name')).toHaveValue('oval with passing siding')

  // Its benchwork: a 67 by 28 in open grid table.
  await page.getByRole('link', { name: 'benchwork' }).click()
  await expect(page.locator('[data-test="size"]')).toHaveText('67 in × 28 in')
  const cuts = page.locator('[data-test="cuts"]')
  await expect(cuts.getByRole('row').filter({ hasText: 'rail' }).first()).toContainText('67 in')
  await expect(cuts.getByRole('row').filter({ hasText: 'cross member' })).toContainText('26.5 in')
  await expect(page.locator('[data-test="buy"]')).toContainText('1 × 4, 8 ft board')

  // Change the style and the list follows; say what space it must fit.
  await page.locator('#bw-style').selectOption('door')
  await expect(cuts).toContainText('nothing to cut for this style')
  await expect(page.locator('[data-test="buy"]')).toContainText('folding banquet-table legs')
  await page.locator('#bw-style').selectOption('open-grid')
  await page.locator('#bw-sw').fill('60')
  await page.locator('#bw-sw').press('Tab')
  await page.locator('#bw-sd').fill('30')
  await page.locator('#bw-sd').press('Tab')
  await expect(page.locator('[data-test="fit"]')).toContainText('does not fit')

  // The change is saved with the layout.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.locator('[data-test="fit"]')).toContainText('does not fit')
})

test('a coffee table layout comes with its case and glass top', async ({ page }) => {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^coffee table, oval with spur/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'benchwork', exact: true }).click()

  // A shadow box: sides, a ledge, and tempered glass a little under 24 x 48 in.
  const box = page.locator('[data-test="shadow-box"]')
  await expect(box.getByRole('row')).toHaveCount(5)
  await expect(page.locator('[data-test="glass"]')).toHaveText(/47[. ].* × 23[. ]/)
  await expect(page.locator('[data-test="box-how"]')).toContainText('6 in from the ground')
  await expect(page.locator('[data-test="box-how"]')).toContainText('18 in from the floor')

  // The clear height can be anything from 5 to 8 in; more is brought back to 8.
  await page.locator('#clear-h').fill('12')
  await page.locator('#clear-h').press('Tab')
  await expect(page.locator('#clear-h')).toHaveValue('8')
  await expect(page.locator('[data-test="box-how"]')).toContainText('20 in from the floor')
  await expect(page.locator('[data-test="too-tall"]')).toHaveCount(0)
})

test('a new project starts on the layouts screen', async ({ page }) => {
  // From the landing page.
  await page.goto('/')
  await page.getByRole('link', { name: 'choose a layout to start' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'layouts' })).toBeVisible()
  // From the bare address of the app.
  await page.goto('/app')
  await expect(page.getByRole('heading', { level: 1, name: 'layouts' })).toBeVisible()
  // And "new layout" on the plan leads there too, where a layout or a blank table is chosen.
  await page.goto('/app/plan')
  await page.getByRole('link', { name: 'new layout' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'layouts' })).toBeVisible()
  await page.getByRole('button', { name: 'start blank' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
})
