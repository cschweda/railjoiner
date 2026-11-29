<script setup lang="ts">
import { EMPTY_TERRAIN, templateTiles, type Point } from '@railjoiner/engine'
import { session } from '~/lib/session'
import { formatLength } from '~/lib/units'

useHead({ title: 'cutting templates · railjoiner' })

/** The part of a page that every printer can reach, in millimeters. Fits Letter and A4. */
const PAGE = { width: 180, height: 250 }

const terrain = computed(() => session.doc.value.terrain ?? EMPTY_TERRAIN)
const fmt = (mm: number) => formatLength(mm, session.settings.units)
const pts = (outline: readonly Point[]) => outline.map((p) => p.join(',')).join(' ')

/** The most pages laid out. Past this the list stops and says so. */
const MAX_PAGES = 400

/** Every page to print: each hill, each layer, tiled. */
const laidOut = computed(() => {
  const out: {
    key: string
    hill: number
    layer: number
    of: number
    tile: ReturnType<typeof templateTiles>[number]
    tiles: number
    outline: Point[]
    above: Point[] | null
  }[] = []
  let complete = true
  Object.values(terrain.value.hills).forEach((hill, h) => {
    hill.layers.forEach((outline, k) => {
      const tiles = templateTiles(outline, PAGE)
      for (const tile of tiles) {
        if (out.length >= MAX_PAGES) {
          complete = false
          return
        }
        out.push({
          key: `${h}-${k}-${tile.name}`,
          hill: h + 1,
          layer: k + 1,
          of: hill.layers.length,
          tile,
          tiles: tiles.length,
          outline,
          // The layer above, as a guide for where to glue it.
          above: hill.layers[k + 1] ?? null,
        })
      }
    })
  })
  return { pages: out, complete }
})
const pages = computed(() => laidOut.value.pages)

function print() {
  window.print()
}
</script>

<template>
  <AppFrame>
    <div class="head no-print">
      <h1 class="title">templates</h1>
      <div class="head-side">
        <p class="lb">
          {{ pages.length }} {{ pages.length === 1 ? 'page' : 'pages' }}<br />
          {{ fmt(terrain.sheet) }} foam board
        </p>
      </div>
    </div>

    <div class="no-print" style="max-width: 62ch; margin-top: 20px">
      <p v-if="pages.length === 0" style="font-size: 17px; margin: 0">
        There are no hills to cut yet. <NuxtLink to="/app/scenery">Add one in scenery</NuxtLink>.
      </p>
      <template v-else>
        <p v-if="!laidOut.complete" class="notice" role="alert">
          These hills need more than {{ MAX_PAGES }} pages, so only the first {{ MAX_PAGES }} are
          shown. Make the hills smaller, or use thicker foam for fewer layers.
        </p>
        <p style="font-size: 17px; margin: 0">
          Each page is one part of one foam layer at full size. Print at 100%, with no "fit to page"
          scaling. Then measure the two bars on any page: they must be 100 mm and 4 in. If they are
          not, the printer has scaled the page and the pieces will not fit.
        </p>
        <p class="lb" style="margin-top: 8px">
          Tape a layer's pages together on the corner marks, in the order of their names: a letter
          for the column, a number for the row. Cut on the solid line. The broken line shows where
          the next layer up sits.
        </p>
        <button
          type="button"
          class="primary"
          style="max-width: 320px; margin-top: 12px"
          @click="print"
        >
          print the templates
        </button>
      </template>
    </div>

    <div class="sheets">
      <section
        v-for="p in pages"
        :key="p.key"
        class="sheet"
        :aria-label="`hill ${p.hill}, layer ${p.layer}, page ${p.tile.name}`"
      >
        <svg
          :viewBox="`${p.tile.x} ${p.tile.y} ${p.tile.width} ${p.tile.height}`"
          :style="{ width: `${p.tile.width}mm`, height: `${p.tile.height}mm` }"
          role="img"
          :aria-label="`cutting line for hill ${p.hill}, layer ${p.layer} of ${p.of}, page ${p.tile.name} of ${p.tiles}`"
        >
          <rect
            :x="p.tile.x"
            :y="p.tile.y"
            :width="p.tile.width"
            :height="p.tile.height"
            class="tp-edge"
          />
          <polygon v-if="p.above" :points="pts(p.above)" class="tp-above" />
          <polygon :points="pts(p.outline)" class="tp-cut" />
          <!-- Registration marks: a cross a set distance in from each corner, shared with the next page. -->
          <g class="tp-mark">
            <path
              v-for="(c, i) in [
                [p.tile.x + 5, p.tile.y + 5],
                [p.tile.x + p.tile.width - 5, p.tile.y + 5],
                [p.tile.x + 5, p.tile.y + p.tile.height - 5],
                [p.tile.x + p.tile.width - 5, p.tile.y + p.tile.height - 5],
              ]"
              :key="i"
              :d="`M${c[0]! - 4} ${c[1]}H${c[0]! + 4}M${c[0]} ${c[1]! - 4}V${c[1]! + 4}`"
            />
          </g>
          <g :transform="`translate(${p.tile.x + 14} ${p.tile.y + p.tile.height - 22})`">
            <text class="tp-text" y="-6">
              hill {{ p.hill }} · layer {{ p.layer }} of {{ p.of }} · page {{ p.tile.name }} of
              {{ p.tiles }}
            </text>
            <path d="M0 0H100M0 -2V2M100 -2V2" class="tp-bar" />
            <text class="tp-small" x="103" y="1.2">100 mm</text>
            <path d="M0 8H101.6M0 6V10M101.6 6V10" class="tp-bar" />
            <text class="tp-small" x="104.6" y="9.2">4 in</text>
          </g>
        </svg>
      </section>
    </div>
  </AppFrame>
</template>
