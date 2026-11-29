import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { buildAtlasOvalWithSiding, openPlanner, tabTo } from './helpers'

/**
 * The "Done means" walkthrough from docs/KICKOFF_PROMPT.md, with the keyboard alone:
 * build an oval with a passing siding in Atlas Code 80, reload and find it still there,
 * and export a parts list with part numbers and buy links. No mouse is used anywhere.
 */
test('build, save and export an oval with a passing siding using only the keyboard', async ({
  page,
}) => {
  await openPlanner(page)
  const summary = page.locator('[data-test="summary"]')
  const loop = page.locator('[data-test="loop"]')
  await expect(summary).toHaveText(/0 pieces/)

  await buildAtlasOvalWithSiding(page)
  await expect(summary).toHaveText(/37 pieces · 0 open ends/)
  await expect(loop).toHaveText('closed loop')
  // The siding returns to the main line within join slack, and the checks list says so.
  await expect(page.locator('[data-test="checks"]')).toContainText('of slack')
  await expect(page.getByRole('status')).toContainText('the loop is closed')

  // Undo and redo from the keyboard.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(summary).toHaveText(/36 pieces · 2 open ends/)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(summary).toHaveText(/37 pieces · 0 open ends/)

  // Travel along the track: the focused piece is announced with its part number.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.ed-piece:focus')).toHaveAttribute('aria-label', /joined at/)
  await expect(page.locator('[data-test="selected-number"]')).not.toBeEmpty()

  // Reload: the layout is still there.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.locator('.ed-svg')).toBeVisible()
  await expect(summary).toHaveText(/37 pieces · 0 open ends/)
  await expect(page.locator('.ed-piece')).toHaveCount(37)

  // Export the layout file.
  await tabTo(page, 'export a copy')
  const layoutDownload = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  const layoutFile = await layoutDownload
  expect(layoutFile.suggestedFilename()).toBe('my-first-layout.layout.json')
  const layout = JSON.parse(await readFile(await layoutFile.path(), 'utf8'))
  expect(layout.version).toBe(1)
  expect(Object.keys(layout.track.pieces)).toHaveLength(37)
  expect(layout.catalogs).toEqual({ 'atlas-c80': 4 })
  expect(layout).not.toHaveProperty('track.joints')

  // The parts list: a real table with part numbers, packs and buy links.
  await tabTo(page, 'parts list')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'parts list' })).toBeVisible()
  const row = (partNumber: string) =>
    page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: partNumber, exact: true }) })
  await expect(row('2501')).toContainText('2 × pack of 6')
  await expect(row('2520')).toContainText('2 × pack of 6')
  await expect(row('2526')).toContainText('1 × pack of 6')
  await expect(row('2509')).toContainText('4 × 2 1/2 in straight')
  await expect(row('2535')).toContainText('counted from the joints')
  await expect(row('2520').getByRole('link', { name: /buy/ })).toHaveAttribute(
    'href',
    /Atlas\+Code%2080\+2520$/,
  )

  // Owning a pack of curves takes one pack off the list.
  await tabTo(page, 'pieces of 2520 you own')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('6')
  await page.keyboard.press('Tab')
  await expect(row('2520')).toContainText('1 × pack of 6')

  // Export the parts list as CSV.
  await tabTo(page, 'export csv')
  const csvDownload = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  const csv = await readFile(await (await csvDownload).path(), 'utf8')
  expect(csv.split('\r\n')[0]).toBe(
    'maker,line,part number,name,used,owned,pack size,packs to buy,buy link',
  )
  expect(csv).toMatch(/Atlas,Code 80,2520,11 in radius curve,12,6,6,1,https:\/\//)
})

test('a change made just before leaving the page is not lost', async ({ page }) => {
  await page.goto('/app/scenery')
  await expect(page.locator('#mark-x')).toBeEnabled()
  await page.getByRole('button', { name: 'add a hill' }).click()
  await expect(page.locator('[data-test="layer-table"]')).toBeVisible()
  // Leave at once, before the autosave has had its 300 ms.
  await page.goto('/app/templates')
  await expect(page.locator('.sheet').first()).toBeVisible()

  // And again by reloading: the hill is still there, and so is a second one added just before.
  await page.goto('/app/scenery')
  await page.getByRole('button', { name: 'add a hill' }).click()
  await expect(page.getByText('hill 2, 3 layers')).toBeVisible()
  await page.reload()
  await expect(page.getByText('hill 2, 3 layers')).toBeVisible()
})
