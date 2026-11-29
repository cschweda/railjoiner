import { expect, test } from '@playwright/test'
import { needs3d } from './helpers'

/** Phase 7: "render a photo" path-traces the 3D view and hands back a PNG. */
test('render a photo of a layout with scenery', async ({ page }) => {
  test.setTimeout(180_000)
  const requested: string[] = []
  page.on('request', (r) => requested.push(r.url()))
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^basic oval/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'scenery', exact: true }).click()
  await page.getByRole('button', { name: 'add a hill' }).click()
  await page.getByRole('button', { name: 'add trees' }).click()
  await needs3d(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(page.locator('.rn canvas')).toBeVisible()

  // The photo renderer is fetched only when a photo is asked for.
  const before = requested.length
  await page.evaluate(() =>
    (
      window as never as { __railjoinerScenery: { photo(n: number): Promise<void> } }
    ).__railjoinerScenery.photo(2),
  )
  expect(requested.length).toBeGreaterThan(before)
  await expect(page.locator('[data-test="photo-status"]')).toHaveText('the photo is ready.')

  // The picture is a real PNG the size of the view, and not one flat color.
  const info = await page.locator('[data-test="photo"]').evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const seen = new Set<number>()
    for (let i = 0; i < data.length; i += 4 * 97) {
      seen.add(((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4))
    }
    return { width: img.naturalWidth, height: img.naturalHeight, colors: seen.size }
  })
  expect(info.width).toBeGreaterThan(200)
  expect(info.height).toBeGreaterThan(100)
  expect(info.colors).toBeGreaterThan(20)
  await expect(page.locator('[data-test="photo-link"]')).toHaveAttribute(
    'download',
    'basic-oval-photo.png',
  )

  // The ordinary 3D view is back afterwards.
  await page.getByRole('button', { name: 'turn left' }).click()
  await expect(page.locator('.rn canvas')).toBeVisible()
})

test('render a photo from the run screen, with the train in it', async ({ page, browserName }) => {
  // Path tracing in a software renderer is slow; one browser is enough to show it works here.
  test.skip(browserName !== 'chromium', 'the run-screen photo is checked in Chromium')
  test.setTimeout(180_000)
  await page.goto('/app/layouts')
  await page.locator('#f-system').selectOption('atlas-c80')
  await page
    .getByRole('button', { name: /^basic oval/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'open in planner' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'plan' })).toBeVisible()
  await page.getByRole('link', { name: 'run', exact: true }).click()
  await expect(page.locator('.rn-loco')).toBeVisible()
  // The plan view has no photo; the 3D views do.
  await expect(page.getByRole('button', { name: 'render a photo' })).toHaveCount(0)
  await needs3d(page)
  await page.getByRole('button', { name: 'trackside' }).click()
  await expect(page.locator('.rn canvas')).toBeVisible()
  await expect(page.getByRole('button', { name: 'render a photo' })).toBeVisible()
  await page.locator('#throttle').fill('60')

  await page.evaluate(() =>
    (
      window as never as { __railjoinerRun: { photo(n: number): Promise<void> } }
    ).__railjoinerRun.photo(1),
  )
  await expect(page.locator('[data-test="photo-status"]')).toHaveText('the photo is ready.')
  await expect(page.locator('[data-test="photo"]')).toBeVisible()
  await expect(page.locator('[data-test="photo-link"]')).toHaveAttribute(
    'download',
    'basic-oval-photo.png',
  )

  // The train held still for the picture and carries on afterwards.
  const where = () =>
    page.evaluate(() =>
      (
        window as never as { __railjoinerRun: { where(): { s: number; item: string } | null } }
      ).__railjoinerRun.where(),
    )
  const before = await where()
  await page.waitForTimeout(800)
  expect(await where()).not.toEqual(before)
})
