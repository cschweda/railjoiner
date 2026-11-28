const title = 'railjoiner'
const description =
  'Plan an N-scale layout, build the benchwork, run the trains. Free and open source, in your browser.'
const site = 'https://railjoiner.com'

export default defineNuxtConfig({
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
    prerender: { routes: ['/', '/app/plan', '/app/parts'], crawlLinks: false },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title,
      meta: [
        { name: 'description', content: description },
        { name: 'color-scheme', content: 'dark light' },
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
  typescript: { strict: true },
  devtools: { enabled: false },
  telemetry: false,
})
