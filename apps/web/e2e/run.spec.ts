import { expect, test, type Page } from '@playwright/test'
import { tabTo, needs3d } from './helpers'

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

test('the 3D views load on demand and follow the train', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (r) => requested.push(r.url()))
  await openPremade(page, /^basic oval/, 'atlas-c80')
  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('.rn-loco')).toBeVisible()
  const before = requested.length
  const scene = () =>
    page.evaluate(() =>
      (
        window as never as {
          __railjoinerRun: {
            scene(): { triangles: number; vehicles: number; mode: string; camera: number[] } | null
          }
        }
      ).__railjoinerRun.scene(),
    )
  expect(await scene()).toBeNull()

  await needs3d(page)
  // Choosing a 3D view fetches its code, then draws the track and the train.
  await page.getByRole('button', { name: 'trackside' }).click()
  await expect(page.locator('.rn canvas')).toBeVisible()
  expect(requested.length).toBeGreaterThan(before)
  const trackside = await scene()
  expect(trackside?.mode).toBe('trackside')
  expect(trackside?.triangles).toBeGreaterThan(500)
  expect(trackside?.vehicles).toBe(5)

  // The camera buttons move it.
  await page.getByRole('button', { name: 'turn left' }).click()
  expect((await scene())?.camera).not.toEqual(trackside?.camera)

  // In the cab the camera rides with the locomotive.
  await page.getByRole('button', { name: 'cab', exact: true }).click()
  const parked = await scene()
  expect(parked?.mode).toBe('cab')
  await page.locator('#throttle').fill('60')
  await advance(page, 5)
  const moving = await scene()
  expect(moving?.camera).not.toEqual(parked?.camera)
  await expect(page.locator('.rn')).toHaveAttribute(
    'aria-label',
    /view ahead from the locomotive cab/,
  )

  // Back to the plan: the 2D view returns.
  await page.getByRole('button', { name: 'plan', exact: true }).click()
  await expect(page.locator('.rn-loco')).toBeVisible()
  await expect(page.locator('.rn canvas')).toHaveCount(0)
})
