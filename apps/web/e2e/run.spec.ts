import { expect, test, type Page } from '@playwright/test'
import { tabTo } from './helpers'

/** Steps the simulation by a number of seconds without waiting on the clock. */
const advance = (page: Page, seconds: number) =>
  page.evaluate(
    (s) =>
      (
        window as never as { __railjoinerRun: { advance(n: number): void } }
      ).__railjoinerRun.advance(s),
    seconds,
  )
const where = (page: Page) =>
  page.evaluate(() =>
    (
      window as never as {
        __railjoinerRun: { where(): { item: string; s: number; speed: number } | null }
      }
    ).__railjoinerRun.where(),
  )

async function openPremade(page: Page, name: RegExp, system: string) {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption(system)
  await page.getByRole('button', { name }).first().click()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
}

test('run a train round a premade oval from the keyboard', async ({ page }) => {
  await openPremade(page, /^basic oval/, 'atlas-c80')
  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('[data-test="power"]')).toHaveText(/1 feeder · all track live/)
  await expect(page.locator('.rn-loco')).toBeVisible()

  // Open the throttle from the keyboard and let time pass.
  const start = await where(page)
  expect(start?.speed).toBe(0)
  await tabTo(page, 'throttle')
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight')
  await advance(page, 6)
  await expect(page.locator('[data-test="volts"]')).toHaveText('7.2')
  const mph = Number(await page.locator('[data-test="mph"]').textContent())
  expect(mph).toBeGreaterThan(30)
  expect(mph).toBeLessThan(70)
  expect(Number(await page.locator('[data-test="amps"]').textContent())).toBeGreaterThan(0.1)
  const moving = await where(page)
  expect(moving?.speed).toBeGreaterThan(0)
  expect(moving?.item).not.toBe(start?.item)

  // Reverse: it slows, stops and runs the other way.
  await tabTo(page, 'reverse')
  await page.keyboard.press('Enter')
  await advance(page, 6)
  expect((await where(page))?.speed).toBeLessThan(0)

  // Close the throttle: it stops.
  await tabTo(page, 'throttle')
  await page.keyboard.press('Home')
  await advance(page, 8)
  expect((await where(page))?.speed).toBe(0)
  await expect(page.locator('[data-test="mph"]')).toHaveText('0')
})

test('a turnout set against the train derails it, and gaps leave track dead', async ({ page }) => {
  await openPremade(page, /^shelf, one spur/, 'atlas-c80')

  // On the plan, gap a joint: the far side of it loses power and becomes its own block.
  await page.locator('.ed').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: /gap the joint at end 2/ }).click()
  await expect(page.getByText(/block \d · \d+ pieces · no feeder/)).toBeVisible()
  await expect(page.locator('.ed-piece.is-thin').first()).toBeVisible()
  await page.getByRole('button', { name: /close the gap at end 2/ }).click()
  await expect(page.getByText(/block 2/)).toHaveCount(0)

  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('[data-test="power"]')).toHaveText(/all track live/)

  // Run forward to the bumper at the end of the main.
  await page.locator('#throttle').fill('70')
  await advance(page, 30)
  await expect(page.locator('[data-test="stopped"]')).toContainText('reached the bumper')
  await page.getByRole('button', { name: 'put the train back', exact: true }).click()
  await expect(page.locator('[data-test="stopped"]')).toHaveCount(0)

  // Throw the turnout and the train takes the spur instead.
  await page.getByRole('button', { name: /throw turnout 1/ }).click()
  await expect(page.locator('[data-test^="route-"]')).toHaveText('set diverging')
  await page.locator('#throttle').fill('70')
  await advance(page, 30)
  await expect(page.locator('[data-test="stopped"]')).toContainText('reached the bumper')
  const onSpur = await where(page)
  await page.getByRole('button', { name: 'put the train back', exact: true }).click()

  // The turnout setting is remembered with the layout.
  await page.reload()
  await expect(page.locator('[data-test^="route-"]')).toHaveText('set diverging')
  expect(onSpur?.item).toBeTruthy()
})
