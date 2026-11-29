import { expect, test } from '@playwright/test'
import { add, openPlanner, tabTo, nextControl } from './helpers'

/** Phase 2 from the keyboard alone: flex track to a free end and to an open end, then a grade. */
test('lay flex track and set an even grade using only the keyboard', async ({ page }) => {
  await openPlanner(page)
  const summary = page.locator('[data-test="summary"]')
  const status = page.getByRole('status')
  const checks = page.locator('[data-test="checks"]')

  // Two straights, a run of flex to a free end, and a straight on the end of the flex.
  await add(page, '2501', 2)
  await add(page, '2500')
  await expect(status).toContainText('added flex 2500')
  await expect(page.locator('.ed-piece[aria-label^="flex track, 2500"]')).toHaveCount(1)
  await add(page, '2501')
  await expect(summary).toHaveText(/4 pieces · 2 open ends/)

  // Take the flex out, leaving a gap, and run new flex across it to the open end beyond.
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.ed-piece:focus')).toHaveAttribute('aria-label', /^flex track/)
  await page.keyboard.press('Delete')
  await expect(summary).toHaveText(/3 pieces · 4 open ends/)
  await tabTo(page, '2500')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('to the open end of 5 inch straight')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('joined')
  await expect(summary).toHaveText(/4 pieces · 2 open ends/)
  await page.keyboard.press('Escape')

  // Raise the far end: on its own that is far too steep, and the checks say so.
  await tabTo(page, 'open end of')
  await page.keyboard.press('End')
  await page.keyboard.press('End')
  const far = await page.locator('.ed-end:focus').getAttribute('data-end')
  await tabTo(page, `end ${Number(far!.split('.')[1]) + 1}, open`)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('0.5')
  await page.keyboard.press('Tab')
  await expect(checks).toContainText('grade on 2501, over the 4% limit')

  // Start a grade at the other open end and end it here: the slope is spread along the line.
  await tabTo(page, 'open end of')
  await page.keyboard.press('End')
  const near = await page.locator('.ed-end:focus').getAttribute('data-end')
  expect(near).not.toBe(far)
  await tabTo(page, `end ${Number(near!.split('.')[1]) + 1}, open`)
  await nextControl(page)
  await page.keyboard.press('Enter')
  await expect(status).toContainText('grade starts here')
  await tabTo(page, 'open end of')
  await page.keyboard.press('End')
  await expect(page.locator('.ed-end:focus')).toHaveAttribute('data-end', far!)
  await tabTo(page, 'end the grade here')
  await page.keyboard.press('Enter')
  await expect(status).toContainText(/even grade of 2\.0%/)
  await expect(page.locator('[data-test="grade"]')).toHaveText('2.0% grade')
  await expect(checks).not.toContainText('grade on')

  // Flex is bought by the section.
  await tabTo(page, 'parts list')
  await page.keyboard.press('Enter')
  const flex = page
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: '2500', exact: true }) })
  await expect(flex).toContainText('1 run')
  await expect(flex).toContainText('offcuts')
})
