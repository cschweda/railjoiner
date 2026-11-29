import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const title = 'railjoiner'
const description =
  'Plan an N-scale layout, build the benchwork, run the trains. Free and open source, in your browser.'
const site = 'https://railjoiner.com'

// Privacy-friendly analytics by Plausible: no cookies, no personal data. Loaded only on the
// production site (Netlify sets CONTEXT), so local work, CI and the staging deploy send nothing.
// Set RAILJOINER_ANALYTICS=1 to include it in another build when checking that it works.
const analytics = process.env.CONTEXT === 'production' || process.env.RAILJOINER_ANALYTICS === '1'
const plausible = analytics
  ? [
      { src: 'https://plausible.io/js/pa-XXdNUHszD1rbO9hdr26WF.js', async: true },
      {
        innerHTML:
          'window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};plausible.init()',
      },
    ]
  : []

// The version About shows, and the commit it was built from. Netlify gives the commit in
// COMMIT_REF; elsewhere git is asked, and a build outside a checkout simply has none.
const version = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string
  }
).version
function git(args: string): string {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return ''
  }
}
const commit = (process.env.COMMIT_REF ?? '').slice(0, 7) || git('rev-parse --short=7 HEAD')
const commitDate = git('log -1 --format=%cs')

// A deploy that is not the production site (the staging branch, a pull request preview) asks
// search engines to leave it alone, so only railjoiner.com is indexed.
const preview = Boolean(process.env.CONTEXT) && process.env.CONTEXT !== 'production'

export default defineNuxtConfig({
  runtimeConfig: {
    // When this build was made: the "last changed" date the landing page declares.
    public: { builtAt: new Date().toISOString() },
  },
  compatibilityDate: '2026-11-01',
  modules: ['@nuxt/ui'],
  css: [
    '@fontsource/inter-tight/400.css',
    '@fontsource/inter-tight/500.css',
    '@fontsource/inter-tight/600.css',
    '~/assets/css/main.css',
  ],
  // Inter Tight is self-hosted from the package above, so the font module has nothing to fetch.
  ui: { fonts: false },
  colorMode: {
    preference: 'dark',
    fallback: 'dark',
    classSuffix: '',
    storageKey: 'railjoiner-theme',
  },
  // The landing page is prerendered HTML. The app itself is client-only.
  routeRules: {
    '/': { prerender: true },
    '/app/**': { ssr: false },
  },
  nitro: {
    preset: 'static',
    prerender: {
      routes: [
        '/',
        '/app',
        '/app/layouts',
        '/app/plan',
        '/app/benchwork',
        '/app/scenery',
        '/app/templates',
        '/app/run',
        '/app/parts',
      ],
      crawlLinks: false,
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title,
      script: plausible,
      meta: [
        { name: 'description', content: description },
        { name: 'color-scheme', content: 'dark light' },
        { name: 'author', content: 'Christopher Schweda' },
        ...(preview ? [{ name: 'robots', content: 'noindex, nofollow' }] : []),
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: `${site}/` },
        { property: 'og:image', content: `${site}/og-image.png` },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        {
          property: 'og:image:alt',
          content:
            'railjoiner: plan the layout, build the benchwork, run the trains. A track plan drawn as a line diagram.',
        },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
    },
  },
  hooks: {
    // Nuxt adds a prefetch hint for every chunk a page might import later. That would
    // fetch the 3D view, the catalogs and the premade layouts in the background on pages
    // that may never use them. Heavy things are fetched when first needed, so drop the hints.
    'build:manifest': (manifest) => {
      for (const entry of Object.values(manifest)) entry.dynamicImports = []
    },
  },
  vite: {
    define: {
      __RAILJOINER_VERSION__: JSON.stringify(version),
      __RAILJOINER_COMMIT__: JSON.stringify(commit),
      __RAILJOINER_COMMIT_DATE__: JSON.stringify(commitDate),
    },
  },
  typescript: { strict: true },
  devtools: { enabled: false },
  telemetry: false,
})
