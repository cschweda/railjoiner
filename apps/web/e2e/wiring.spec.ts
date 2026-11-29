import { expect, test, type Page } from '@playwright/test'

/** Phase 7 wiring: a reversing loop with its switch, two packs with two trains, and DCC. */

type Where = { item: string; s: number; speed: number } | null
const advance = (page: Page, seconds: number) =>
  page.evaluate(
    (s) =>
      (
        window as never as { __railjoinerRun: { advance(n: number): void } }
      ).__railjoinerRun.advance(s),
    seconds,
  )
const where = (page: Page, n = 0): Promise<Where> =>
  page.evaluate(
    (k) =>
      (window as never as { __railjoinerRun: { where(n: number): Where } }).__railjoinerRun.where(
        k,
      ),
    n,
  )

async function runPremade(page: Page, name: RegExp, system: string) {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption(system)
  await page.getByRole('button', { name }).first().click()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('.rn-loco').first()).toBeVisible()
}

test('a train turns round through the reversing loop', async ({ page }) => {
  await runPremade(page, /^oval with reversing loop/, 'atlas-c80')
  // Gapped and fed through its own switch, the cut-off does not short the pack.
  await expect(page.locator('[data-test="short"]')).toHaveCount(0)
  await expect(page.locator('[data-test="power"]')).toHaveText(/2 feeders · all track live/)

  // Set the first turnout for the cut-off and run round the oval to it.
  await page.getByRole('button', { name: /throw turnout 1/ }).click()
  await page.locator('#throttle').fill('60')
  let at: Where = null
  for (let i = 0; i < 80 && at?.item !== 'f1'; i++) {
    await advance(page, 0.5)
    at = await where(page)
  }
  expect(at?.item).toBe('f1')

  // While it is on the cut-off, set the far turnout for it, and reverse the main line and
  // the cut-off's switch together.
  await page.getByRole('button', { name: /throw turnout 2/ }).click()
  await page.getByRole('button', { name: 'reverse', exact: true }).click()
  await page.getByLabel('reversing switch, cut-off').selectOption('reversed')
  const seen = new Set<string>()
  for (let i = 0; i < 24; i++) {
    await advance(page, 0.5)
    const now = await where(page)
    if (now) seen.add(now.item)
    expect(now?.speed).toBeGreaterThan(0)
  }
  // It left the cut-off through the second turnout and is now going round the other way.
  expect(seen.has('p15')).toBe(true)
  expect(seen.has('p14')).toBe(true)
  await expect(page.locator('[data-test="stopped"]')).toHaveCount(0)
  await expect(page.locator('[data-test="tripped"]')).toHaveCount(0)
})

test('two packs run two trains, and DCC gives each train its own throttle', async ({ page }) => {
  await runPremade(page, /^double-track main/, 'atlas-c80')
  await expect(page.locator('.rn-loco')).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'power pack A' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'power pack B' })).toBeVisible()

  // Pack A moves the first train only.
  await page.getByLabel('throttle, pack A').fill('60')
  await advance(page, 5)
  expect((await where(page, 0))?.speed).toBeGreaterThan(0)
  expect((await where(page, 1))?.speed).toBe(0)
  // Pack B moves the second, the other way.
  await page.getByRole('button', { name: /reverse\s*, pack B/ }).click()
  await page.getByLabel('throttle, pack B').fill('60')
  await advance(page, 5)
  expect((await where(page, 1))?.speed).toBeLessThan(0)
  expect(Number(await page.locator('[data-test="amps-1"]').textContent())).toBeGreaterThan(0.1)

  // DCC: the packs give way to a throttle for each train.
  await page.getByRole('button', { name: 'DCC', exact: true }).click()
  await page.getByRole('button', { name: /put the trains back/ }).click()
  await expect(page.getByRole('heading', { name: /train 1, address 3/ })).toBeVisible()
  await page.getByLabel(/throttle, train 2/).fill('50')
  await advance(page, 5)
  expect((await where(page, 0))?.speed).toBe(0)
  expect((await where(page, 1))?.speed).toBeGreaterThan(0)
  expect(Number(await page.locator('[data-test="dcc-amps"]').textContent())).toBeGreaterThan(0.05)

  // A slow decoder takes longer to get going.
  // Typed while the other train is moving and the readouts are redrawing: what is typed must
  // stay in the field until it is left.
  await page.locator('#accel-r1').fill('20')
  await advance(page, 0.5)
  await expect(page.locator('#accel-r1')).toHaveValue('20')
  await page.locator('#accel-r1').press('Enter')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const input = document.querySelector<HTMLInputElement>('#accel-r1')!
        input.blur()
        return input.value
      }),
    )
    .toBe('20')
  await page.getByLabel(/throttle, train 1/).fill('100')
  await advance(page, 2)
  const slow = (await where(page, 0))?.speed ?? 0
  expect(slow).toBeGreaterThan(0)
  expect(slow).toBeLessThan(40)

  // The choice of DCC and the roster are part of the layout.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.getByRole('button', { name: 'DCC', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('a feeder can be put through a new block switch from the plan', async ({ page }) => {
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^basic oval/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.locator('.ed').focus()
  await page.keyboard.press('ArrowRight')
  await page.getByLabel('through a switch').selectOption('new-block')
  await expect(page.getByLabel('through a switch')).toHaveValue('sw1')

  // On the run screen the switch can turn the track off.
  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('[data-test="power"]')).toHaveText(/all track live/)
  await page.getByLabel('block switch 1').selectOption('off')
  await expect(page.locator('[data-test="power"]')).toHaveText(/pieces with no power/)
})
