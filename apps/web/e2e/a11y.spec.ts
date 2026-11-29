import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { add, openPlanner } from './helpers'

const scan = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze())
    .violations

/** Stores the theme before any page script runs, so the first paint already uses it. */
async function setTheme(page: Page, theme: 'dark' | 'light'): Promise<void> {
  await page.addInitScript((t) => localStorage.setItem('railjoiner-theme', t), theme)
}

const expectTheme = (page: Page, theme: string) =>
  expect(page.locator('html')).toHaveClass(new RegExp(theme))

for (const theme of ['dark', 'light'] as const) {
  test.describe(`${theme} theme`, () => {
    test('landing page has no accessibility violations', async ({ page }) => {
      await setTheme(page, theme)
      await page.goto('/')
      await expectTheme(page, theme)
      expect(await scan(page)).toEqual([])
    })

    test('plan has no accessibility violations, empty and with track', async ({ page }) => {
      await setTheme(page, theme)
      await openPlanner(page)
      await expectTheme(page, theme)
      expect(await scan(page)).toEqual([])
      await add(page, '2701')
      await add(page, '2501', 2)
      await add(page, '2520', 2)
      await expect(page.locator('.ed-piece')).toHaveCount(5)
      expect(await scan(page)).toEqual([])
    })

    test('parts list has no accessibility violations', async ({ page }) => {
      await setTheme(page, theme)
      await openPlanner(page)
      await expectTheme(page, theme)
      await add(page, '2501', 3)
      await page.getByRole('link', { name: /parts list/ }).click()
      await expect(page.getByRole('table')).toBeVisible()
      expect(await scan(page)).toEqual([])
    })
  })
}

test('the canvas is a single tab stop', async ({ page }) => {
  await openPlanner(page)
  await add(page, '2501', 5)
  const stops = await page.locator('.ed [tabindex="0"], .ed[tabindex="0"]').count()
  expect(stops).toBe(1)
})

test('on a phone the editor steps aside and the parts list still works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/app/plan')
  await expect(page.locator('.phone-note')).toBeVisible()
  await expect(page.locator('.ed')).toBeHidden()
  await page.locator('.phone-note').getByRole('link', { name: 'parts list' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'parts list' })).toBeVisible()
})

for (const theme of ['dark', 'light'] as const) {
  test(`${theme} theme: layouts, benchwork, scenery, templates and run have no accessibility violations`, async ({
    page,
    browserName,
  }) => {
    // In the test build of Firefox the scanner crashes the page on the benchwork screen with
    // reach shading on. The screen itself works there; the cause is not known. Chromium and
    // WebKit scan it.
    test.skip(browserName === 'firefox', 'the accessibility scanner crashes Firefox on this page')
    await setTheme(page, theme)
    await page.goto('/app/layouts')
    await expect(page.getByRole('button', { name: /^basic oval/ }).first()).toBeVisible()
    await expect(page.getByRole('table')).toBeVisible()
    expect(await scan(page)).toEqual([])
    await page.goto('/app/benchwork')
    await expect(page.locator('[data-test="cuts"]')).toBeVisible()
    await page.getByLabel('shade what is hard to reach').check()
    expect(await scan(page)).toEqual([])
    await page.goto('/app/scenery')
    await page.getByRole('button', { name: 'add a hill' }).click()
    await expect(page.locator('[data-test="layer-table"]')).toBeVisible()
    expect(await scan(page)).toEqual([])
    await page.goto('/app/templates')
    await expect(page.locator('.sheet').first()).toBeVisible()
    expect(await scan(page)).toEqual([])
    await page.goto('/app/run')
    await expect(page.locator('#throttle')).toBeVisible()
    expect(await scan(page)).toEqual([])
  })
}
