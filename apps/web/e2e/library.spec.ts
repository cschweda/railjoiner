import { expect, test } from '@playwright/test'
import { tabTo } from './helpers'

/** Phase 3: choose a premade layout, open it as a plan, and read its benchwork cut list. */
test('open a premade layout and get a cut list for its benchwork', async ({ page }) => {
  await page.goto('/app/layouts')
  await expect(page.locator('[data-test="count"]')).toHaveText('16 of 16 layouts')

  // Filters narrow the library.
  await page.locator('#f-system').selectOption('kato-unitrack')
  await expect(page.locator('[data-test="count"]')).toHaveText('6 of 16 layouts')
  await page.locator('#f-space').selectOption('coffee')
  await expect(page.locator('[data-test="count"]')).toHaveText('0 of 16 layouts')
  await page.locator('#f-space').selectOption('any')
  await page.locator('#f-shape').selectOption('L')
  await expect(page.locator('[data-test="count"]')).toHaveText('0 of 16 layouts')
  await page.locator('#f-system').selectOption('any')
  await expect(page.locator('[data-test="count"]')).toHaveText('2 of 16 layouts')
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
