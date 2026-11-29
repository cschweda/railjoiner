import { defineConfig, devices } from '@playwright/test'

/** End-to-end checks run against the generated static site, the same files Netlify serves. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  // Chromium always. Firefox and WebKit (Safari's engine) when asked for with
  // RAILJOINER_BROWSERS=all: they need their own browser downloads and take longer.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    ...(process.env.RAILJOINER_BROWSERS === 'all'
      ? [
          {
            name: 'firefox',
            use: {
              ...devices['Desktop Firefox'],
              viewport: { width: 1440, height: 900 },
              // On a Mac, Firefox tabs only to text boxes unless the system's keyboard
              // navigation is on. This turns it on for the tests, as a keyboard user has it.
              launchOptions: { firefoxUserPrefs: { 'accessibility.tabfocus': 7 } },
            },
          },
          {
            name: 'webkit',
            use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
          },
        ]
      : []),
  ],
  webServer: {
    command: 'pnpm preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
})
