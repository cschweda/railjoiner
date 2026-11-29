<script setup lang="ts">
import { saveSettings, session, start } from '~/lib/session'
import { formatFootprint, type Units } from '~/lib/units'

const colorMode = useColorMode()
const route = useRoute()
// Each app screen names its own address, with the trailing slash the site serves it at.
useHead({
  link: [
    {
      rel: 'canonical',
      href: () => `https://railjoiner.com${route.path.replace(/\/?$/, '/')}`,
    },
  ],
})
const parts = useParts()

onMounted(() => {
  // A status line left over from another page would be misleading here.
  session.status.value = ''
  void start()
})

const footprint = computed(() =>
  formatFootprint(session.doc.value.benchwork.outline, session.settings.units),
)

function setUnits(units: Units) {
  session.settings.units = units
  saveSettings()
}
</script>

<template>
  <a class="skip" href="#main">skip to content</a>
  <div class="frame">
    <header class="index">
      <NuxtLink to="/" class="wordmark">railjoiner</NuxtLink>
      <p class="lb">
        {{ session.doc.value.name }}<br />
        <span class="nm">{{ footprint }}</span>
      </p>
      <nav aria-label="views">
        <NuxtLink class="nv" to="/app/layouts">layouts</NuxtLink>
        <NuxtLink class="nv" to="/app/plan">plan</NuxtLink>
        <NuxtLink class="nv" to="/app/benchwork">benchwork</NuxtLink>
        <NuxtLink class="nv" to="/app/scenery">scenery</NuxtLink>
        <NuxtLink class="nv" to="/app/run">run</NuxtLink>
        <NuxtLink class="nv" to="/app/parts">
          parts list, {{ parts.lines.length }} {{ parts.lines.length === 1 ? 'item' : 'items' }}
        </NuxtLink>
      </nav>
      <div class="index-foot">
        <div role="group" aria-labelledby="units-label">
          <span id="units-label" class="lb">units</span>
          <button
            type="button"
            class="nv"
            :aria-pressed="session.settings.units === 'in'"
            @click="setUnits('in')"
          >
            inches
          </button>
          <button
            type="button"
            class="nv"
            :aria-pressed="session.settings.units === 'mm'"
            @click="setUnits('mm')"
          >
            millimeters
          </button>
        </div>
        <div role="group" aria-labelledby="theme-label" style="margin-top: 16px">
          <span id="theme-label" class="lb">theme</span>
          <ClientOnly>
            <button
              type="button"
              class="nv"
              :aria-pressed="colorMode.value === 'dark'"
              @click="colorMode.preference = 'dark'"
            >
              dark
            </button>
            <button
              type="button"
              class="nv"
              :aria-pressed="colorMode.value === 'light'"
              @click="colorMode.preference = 'light'"
            >
              light
            </button>
          </ClientOnly>
        </div>
      </div>
    </header>
    <main id="main" class="content" tabindex="-1">
      <slot />
      <ContextMenu />
      <p class="status no-print" role="status">{{ session.status.value }}</p>
    </main>
  </div>
</template>
