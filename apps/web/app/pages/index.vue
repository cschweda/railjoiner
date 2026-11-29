<script setup lang="ts">
import { buildInfo } from '~/lib/about'

const site = 'https://railjoiner.com'
const builtAt = useRuntimeConfig().public.builtAt
const version = buildInfo().version
const published = '2026-11-29'
const description =
  'Plan an N-scale layout, build the benchwork, run the trains. Free and open source, in your browser.'

// What the site is, in a form search engines and AI systems read directly.
const structured = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Railjoiner',
  url: `${site}/`,
  description,
  applicationCategory: 'DesignApplication',
  operatingSystem: 'Any, in a web browser',
  browserRequirements: 'A current browser with JavaScript. WebGL 2 for the 3D views.',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://opensource.org/license/mit',
  codeRepository: 'https://github.com/cschweda/railjoiner',
  image: `${site}/og-image.png`,
  inLanguage: 'en',
  datePublished: published,
  dateModified: builtAt,
  softwareVersion: version,
  author: {
    '@type': 'Person',
    name: 'Christopher Schweda',
    url: 'https://metaincognita.com',
  },
  featureList: [
    'Track planning in Atlas Code 80 and Kato Unitrack, with flex track, grades and layout checks',
    'Parts list with part numbers and packs to buy',
    'Benchwork frame drawing and cut list',
    'Premade layouts from 2 x 4 ft to 5 x 9 ft, and L and U shapes',
    'Wiring and running trains in DC or DCC, in 2D, 3D and from the cab',
    'Foam terrain, scenery, printable cutting templates and a rendered photo',
  ],
}

useHead({
  title: 'railjoiner: plan an N-scale layout in your browser',
  // The one address this page should be known by, whichever way it was reached.
  link: [{ rel: 'canonical', href: `${site}/` }],
  meta: [
    { property: 'article:published_time', content: published },
    { property: 'article:modified_time', content: builtAt },
  ],
  script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(structured) }],
})
</script>

<template>
  <main class="landing">
    <div class="landing-top">
      <span>railjoiner.com</span>
      <span class="lb" style="font-size: 17px">N scale · 1:160</span>
    </div>
    <h1>railjoiner</h1>
    <p class="tag">
      plan the layout.<br />
      build the benchwork.<br />
      <span style="color: var(--mu)">run the trains.</span>
    </p>
    <p>
      Railjoiner is a free, open source planner for N-scale model railroad layouts. It runs in your
      browser: there is no account, nothing to install, and your layouts stay on your own computer.
    </p>
    <NuxtLink class="primary" to="/app/layouts">choose a layout to start</NuxtLink>

    <h2>what works today</h2>
    <p>
      The track editor. Lay sectional track from Atlas Code 80 or Kato Unitrack, piece by piece,
      with the mouse or entirely from the keyboard. Pieces join where their ends meet. Flex track
      bends to fit, with easements, and track can climb and cross over itself with the grade and
      clearance checked. The parts list counts what the plan uses, turns it into packs to buy with
      the makers' part numbers, and subtracts what you already own. Start from one of 41 premade
      layouts, and get a frame drawing and a cut list for the table underneath. Then wire it and run
      trains on it: one power pack or several with block switches, or DCC. Gaps, dead track,
      reversing loops and short circuits behave as they would on the real thing. Watch from above,
      from trackside in 3D, or from the cab. Add foam hills, lakes, roads, buildings and trees;
      tunnels, bridges and grade crossings are worked out for you, each foam layer prints as a
      full-size cutting template, and the finished scene can be rendered as a photo.
    </p>
    <h2>what is planned</h2>
    <p>
      Better-looking trains and buildings, more premade layouts in more sizes, signals and sound.
    </p>
    <h2>good to know</h2>
    <p>
      Layouts are saved in this browser only. Export a copy from the planner to keep one safe or to
      move it to another computer. Part numbers and dimensions are still being checked against the
      makers' catalogs; the parts list marks the ones not yet verified. Atlas Code 55 and Peco Code
      55 are short lists and wholly unverified.
    </p>
    <p>
      The site counts page views with Plausible, which uses no cookies and collects no personal
      data. Nothing about your layouts is sent anywhere. If you report a problem or suggest an idea
      from the app, what you type is sent to the maintainer along with your version of railjoiner,
      your system and your browser, and nothing else.
    </p>
    <p class="lb" style="font-size: 15px">
      free and open source under the MIT license ·
      <a href="https://github.com/cschweda/railjoiner">source on GitHub</a>
    </p>
  </main>
</template>
