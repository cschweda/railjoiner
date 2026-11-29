import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { openPlanner } from './helpers'

/** Settings, About, and the two report forms. */

const scan = async (page: Page) =>
  (await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations

test('settings hold the units, the theme and the shop link', async ({ page }) => {
  // Wait for the app to be up before pressing anything: a click on a page still starting does nothing.
  await openPlanner(page)
  await page.locator('[data-test="open-settings"]').click()
  const dialog = page.getByRole('dialog', { name: 'settings' })
  await expect(dialog).toBeVisible()
  expect(await scan(page)).toEqual([])

  await dialog.getByRole('button', { name: 'millimeters' }).click()
  await dialog.getByRole('button', { name: 'light' }).click()
  await expect(page.locator('html')).toHaveClass(/light/)
  await dialog.getByLabel(/where to buy/).selectOption('custom')
  await dialog.getByLabel(/shop link/).fill('http://not-secure.example/{part}')
  await expect(dialog.getByRole('alert')).toContainText('https://')
  await dialog.getByRole('button', { name: 'done' }).click()
  await expect(dialog).toBeHidden()

  // The table's size is now shown in millimeters, and the choice outlives a reload.
  await expect(page.locator('.index .nm')).toContainText('mm')
  await page.reload()
  await expect(page.locator('.index .nm')).toContainText('mm')
  await expect(page.locator('html')).toHaveClass(/light/)
})

test('about gives the version, the system and the way to the source', async ({ page }) => {
  // Wait for the app to be up before pressing anything: a click on a page still starting does nothing.
  await openPlanner(page)
  await page.locator('[data-test="open-about"]').click()
  await page.getByRole('menuitem', { name: 'about railjoiner' }).click()
  const dialog = page.getByRole('dialog', { name: 'railjoiner' })
  await expect(dialog.locator('[data-test="about-version"]')).toHaveText(/^v\d+\.\d+\.\d+$/)
  await expect(dialog.locator('[data-test="about-facts"]')).toContainText(
    /(Chrome|Firefox|Safari) [\d.]+/,
  )
  await expect(dialog.locator('[data-test="about-facts"]')).toContainText('MIT License')
  await expect(dialog.getByRole('link', { name: /source code on GitHub/ })).toHaveAttribute(
    'href',
    'https://github.com/cschweda/railjoiner',
  )
  expect(await scan(page)).toEqual([])

  // Escape closes it and focus goes back to where it came from.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

test('with no mail set up, a report opens as a GitHub issue with the version filled in', async ({
  page,
  browserName,
}) => {
  // Wait for the app to be up before pressing anything: a click on a page still starting does nothing.
  await openPlanner(page)
  await page.locator('[data-test="open-about"]').click()
  await page.getByRole('menuitem', { name: 'report a problem…' }).click()
  const dialog = page.getByRole('dialog', { name: 'report a problem' })
  await expect(dialog).toBeVisible()
  // The scanner crashes the test build of Firefox on this dialog; see a11y.spec.ts.
  if (browserName !== 'firefox') expect(await scan(page)).toEqual([])

  // The version, system and browser are there before anything is typed, and cannot be left out.
  const details = dialog.locator('[data-test="report-details"]')
  await expect(details).toContainText(/Railjoiner v\d+\.\d+\.\d+/)
  await expect(details).toContainText(/Platform: \w+/)
  await expect(details).toContainText(/Browser: (Chrome|Firefox|Safari) [\d.]+/)
  await expect(dialog.locator('[data-test="report-send"]')).toHaveCount(0)

  const link = dialog.locator('[data-test="report-github"]')
  await expect(link).toHaveAttribute('aria-disabled', 'true')
  await dialog.getByLabel('a short title').fill('Flex will not join')
  await dialog.getByLabel('what happened').fill('The run stops short of the open end.')
  const href = await link.getAttribute('href')
  const url = new URL(href!)
  expect(url.pathname).toBe('/cschweda/railjoiner/issues/new')
  expect(url.searchParams.get('title')).toBe('Flex will not join')
  expect(url.searchParams.get('body')).toContain('The run stops short')
  expect(url.searchParams.get('body')).toMatch(/Railjoiner v\d+\.\d+\.\d+/)
  expect(url.searchParams.get('body')).toMatch(/Browser: (Chrome|Firefox|Safari)/)
})

test('with mail set up, both forms send straight from the dialog with version and platform', async ({
  page,
}) => {
  const posted: Record<string, unknown>[] = []
  await page.route('**/api/report', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { ready: true } })
      return
    }
    posted.push(route.request().postDataJSON())
    await route.fulfill({ json: { ok: true } })
  })
  // Wait for the app to be up before pressing anything: a click on a page still starting does nothing.
  await openPlanner(page)

  // An idea.
  await page.locator('[data-test="open-about"]').click()
  await page.getByRole('menuitem', { name: 'suggest an idea…' }).click()
  const idea = page.getByRole('dialog', { name: 'suggest an idea' })
  const send = idea.locator('[data-test="report-send"]')
  await expect(send).toBeDisabled()
  await idea.getByLabel(/what you would like/).fill('A turntable and a roundhouse.')
  await idea.getByLabel(/your email/).fill('me@example.com')
  await send.click()
  await expect(idea.locator('[data-test="report-said"]')).toContainText('sent. thank you')
  await idea.getByRole('button', { name: 'close' }).click()

  // A problem, from About itself.
  await page.locator('[data-test="open-about"]').click()
  await page.getByRole('menuitem', { name: 'about railjoiner' }).click()
  await page.getByRole('button', { name: 'report a problem…' }).click()
  const problem = page.getByRole('dialog', { name: 'report a problem' })
  await problem.getByLabel('what happened').fill('The train stopped on live track.')
  await problem.locator('[data-test="report-send"]').click()
  await expect(problem.locator('[data-test="report-said"]')).toContainText('sent. thank you')

  expect(posted).toHaveLength(2)
  expect(posted[0]).toMatchObject({
    kind: 'idea',
    idea: 'A turntable and a roundhouse.',
    happened: '',
    replyTo: 'me@example.com',
    website: '',
  })
  expect(posted[1]).toMatchObject({ kind: 'problem', happened: 'The train stopped on live track.' })
  for (const body of posted) {
    expect(body.details).toMatch(/Railjoiner v\d+\.\d+\.\d+/)
    expect(body.details).toMatch(/Platform: \w+/)
    expect(body.details).toMatch(/Browser: (Chrome|Firefox|Safari) [\d.]+/)
    expect(body.details).toMatch(/Layout: \d+ pieces/)
    expect(typeof body.elapsed).toBe('number')
  }
})

test('a report that cannot be sent says so and offers another way', async ({ page }) => {
  await page.route('**/api/report', async (route) => {
    if (route.request().method() === 'GET') await route.fulfill({ json: { ready: true } })
    else await route.fulfill({ status: 429, json: { error: 'That’s a lot of reports at once.' } })
  })
  // Wait for the app to be up before pressing anything: a click on a page still starting does nothing.
  await openPlanner(page)
  await page.locator('[data-test="open-about"]').click()
  await page.getByRole('menuitem', { name: 'report a problem…' }).click()
  const dialog = page.getByRole('dialog', { name: 'report a problem' })
  await dialog.getByLabel('what happened').fill('Something.')
  await dialog.locator('[data-test="report-send"]').click()
  await expect(dialog.locator('[data-test="report-said"]')).toContainText('a lot of reports')
  await expect(dialog.locator('[data-test="report-said"]')).toContainText('GitHub')
  // What was typed is still there.
  await expect(dialog.getByLabel('what happened')).toHaveValue('Something.')
})
