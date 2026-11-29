import { expect, test, type Page } from '@playwright/test'
import { needs3d } from './helpers'

const count = (page: Page, name: string) =>
  page.locator('[data-test="counts"] .pc').filter({ hasText: name }).locator('dd')

async function markAt(page: Page, left: string, back: string) {
  await page.locator('#mark-x').fill(left)
  await page.locator('#mark-x').press('Tab')
  await page.locator('#mark-y').fill(back)
  await page.locator('#mark-y').press('Tab')
}

/** Phase 6: hills, a tunnel, a bridge, structures, trees, foam and cutting templates. */
test('shape foam terrain over a premade oval and print its templates', async ({ page }) => {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^basic oval/ })
    .first()
    .click()
  // Start from bare ground: leave the suggested scenery behind.
  await page.locator('[data-test="with-scenery"]').uncheck()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'scenery', exact: true }).click()
  await expect(count(page, 'hills')).toHaveText('0')

  // A hill on the top straight: three layers of 1 in foam is just enough for a tunnel.
  await markAt(page, '23.5', '2.5')
  await page.getByRole('button', { name: 'add a hill' }).click()
  await expect(count(page, 'hills')).toHaveText('1')
  await expect(count(page, 'tunnels')).toHaveText('1')
  await expect(page.locator('[data-test="layers"]')).toHaveText('3')
  await expect(page.locator('[data-test="layer-table"]').getByRole('row')).toHaveCount(4)
  await expect(page.locator('[data-test="scenery-checks"]')).toHaveText('no problems found')
  await expect(page.locator('[data-test="foam"]')).toContainText('1 sheet of 1 in foam')

  // Two layers is not: the hill becomes an open cut and the checks say what a tunnel needs.
  await page.locator('#h-layers').fill('2')
  await page.locator('#h-layers').press('Tab')
  await expect(count(page, 'tunnels')).toHaveText('0')
  await expect(page.locator('[data-test="scenery-checks"]')).toContainText('a tunnel needs 3 in')
  await page.locator('#h-layers').fill('4')
  await page.locator('#h-layers').press('Tab')
  await expect(count(page, 'tunnels')).toHaveText('1')

  // A lake under the lower straight makes a bridge.
  await markAt(page, '23.5', '24.5')
  await page.getByRole('button', { name: 'add a lake' }).click()
  await expect(count(page, 'bridges')).toHaveText('1')

  // A depot in the middle is clear of the track; moved onto the track it is not.
  await markAt(page, '23.5', '13.5')
  await page.getByRole('button', { name: 'add this structure' }).click()
  await expect(count(page, 'structures')).toHaveText('1')
  await expect(page.locator('[data-test="scenery-checks"]')).toHaveText('no problems found')
  await markAt(page, '8', '13.5')
  await page.getByRole('button', { name: 'add trees' }).click()
  expect(Number(await count(page, 'trees').textContent())).toBeGreaterThan(0)
  await markAt(page, '23.5', '24.2')
  await page.getByRole('button', { name: 'depot' }).click()
  await page.getByRole('button', { name: 'move it to the marked point' }).click()
  await expect(page.locator('[data-test="scenery-checks"]')).toContainText('too close to the track')
  await page.getByRole('button', { name: 'remove it' }).click()
  await expect(count(page, 'structures')).toHaveText('0')

  // In 3D, on demand.
  await needs3d(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(page.locator('.rn canvas')).toBeVisible()
  const stats = await page.evaluate(() =>
    (
      window as never as { __railjoinerScenery: { scene(): { triangles: number } | null } }
    ).__railjoinerScenery.scene(),
  )
  expect(stats?.triangles).toBeGreaterThan(500)
  await page.getByRole('button', { name: 'bare foam' }).click()
  await page.getByRole('button', { name: 'drawing' }).click()

  // The cutting templates: every layer, full size, with the calibration bars.
  await page.getByRole('link', { name: 'print cutting templates' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'templates' })).toBeVisible()
  const sheets = page.locator('.sheet')
  expect(await sheets.count()).toBeGreaterThanOrEqual(4)
  await expect(sheets.first()).toContainText('hill 1 · layer 1 of 4')
  await expect(sheets.first()).toContainText('100 mm')
  await expect(sheets.first()).toContainText('4 in')
  // A page is drawn at true size: 180 mm wide.
  const width = await sheets
    .first()
    .locator('svg')
    .evaluate((el) => (el as SVGSVGElement).style.width)
  expect(width).toBe('180mm')
  // In the print layout the calibration bars are the lengths they claim, at the browser's own
  // 96 units to the inch: 100 mm and 4 in. What a printer then does to the page is the one
  // thing this cannot check; that is what the bars are for.
  await page.emulateMedia({ media: 'print' })
  const bars = await sheets
    .first()
    .locator('.tp-bar')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width))
  await page.emulateMedia({ media: 'screen' })
  const MM = 96 / 25.4
  expect(bars[0]! / MM).toBeGreaterThan(99.5)
  expect(bars[0]! / MM).toBeLessThan(101.5)
  expect(bars[1]! / MM).toBeGreaterThan(101.1)
  expect(bars[1]! / MM).toBeLessThan(103.1)

  // The scenery is saved with the layout.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.locator('.sheet').first()).toContainText('hill 1 · layer 1 of 4')
})

test('a change that would make the layout unreadable is not made', async ({ page }) => {
  await page.goto('/app/benchwork')
  // Wait for the saved layout to open; until then the page shows a blank table.
  await expect(page.getByText('my first layout')).toBeVisible()
  const size = page.locator('[data-test="size"]')
  await expect(size).toHaveText('80 in × 36 in')
  // A tabletop wider than any layout file may hold.
  await page.locator('#bw-w').fill('9000000')
  await page.locator('#bw-w').press('Tab')
  await expect(page.getByRole('status')).toContainText('it was not made')
  await expect(size).toHaveText('80 in × 36 in')
  // A sensible change still goes through, and survives a reload.
  await page.locator('#bw-w').fill('72')
  await page.locator('#bw-w').press('Tab')
  await expect(size).toHaveText('72 in × 36 in')
  await page.waitForTimeout(700)
  await page.reload()
  await expect(size).toHaveText('72 in × 36 in')
})

test('draw a road across the track and a hill by hand, and see raised track held up', async ({
  page,
}) => {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^figure 8 over and under/ })
    .first()
    .click()
  // Start from bare ground: leave the suggested scenery behind.
  await page.locator('[data-test="with-scenery"]').uncheck()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'scenery', exact: true }).click()
  await expect(count(page, 'roads')).toHaveText('0')

  // A premade over-and-under stands on the maker's piers; a foam incline is the other choice.
  await expect(page.locator('[data-test="raised"]')).toContainText('up to 1.69 in high')
  await expect(page.locator('#support')).toHaveValue('piers')

  // A road from the back edge to the front, by typing two points.
  await markAt(page, '8', '1')
  await page.getByRole('button', { name: 'add the marked point' }).click()
  await markAt(page, '8', '28')
  await page.getByRole('button', { name: 'add the marked point' }).click()
  await expect(page.locator('[data-test="sketch"]')).toHaveText('2 points in the sketch')
  await page.getByRole('button', { name: 'make it a road' }).click()
  await expect(count(page, 'roads')).toHaveText('1')
  // Here the track is on its way down from the bridge, so the road passes under it: no
  // grade crossing. (Crossings on the level are covered by the engine's own tests.)
  await expect(count(page, 'grade crossings')).toHaveText('0')
  await expect(page.locator('.sc-road')).toHaveCount(1)
  await page.locator('#rd-width').fill('2.5')
  await page.locator('#rd-width').press('Tab')
  await expect(page.locator('.sc-road')).toHaveAttribute('stroke-width', '63.5')

  // A hill from four points drawn by hand: three layers, and its own layer count.
  for (const [left, back] of [
    ['40', '10'],
    ['50', '10'],
    ['52', '18'],
    ['40', '19'],
  ]) {
    await markAt(page, left!, back!)
    await page.getByRole('button', { name: 'add the marked point' }).click()
  }
  await page.getByRole('button', { name: 'make it a hill' }).click()
  await expect(count(page, 'hills')).toHaveText('1')
  await expect(page.locator('[data-test="layers"]')).toHaveText('3')
  await page.locator('#drawn-layers').fill('5')
  await page.locator('#drawn-layers').press('Tab')
  await expect(page.locator('[data-test="layers"]')).toHaveText('5')
  await expect(page.locator('.sc-hill polygon')).toHaveCount(5)

  // In 3D the raised track has piers under it, and a foam incline when that is chosen.
  await needs3d(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(page.locator('.rn canvas')).toBeVisible()
  await page.getByRole('button', { name: 'drawing', exact: true }).click()
  await page.locator('#support').selectOption('foam')
  await expect(page.locator('#support')).toHaveValue('foam')

  // Roads and the drawn hill are saved with the layout.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(count(page, 'roads')).toHaveText('1')
  await expect(count(page, 'hills')).toHaveText('1')
})
