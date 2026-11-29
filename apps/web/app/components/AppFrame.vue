<script setup lang="ts">
import { REPO_URL, currentAbout, detailsText } from '~/lib/about'
import { openMenu } from '~/lib/menu'
import { aboutOpen, reportOpen, settingsOpen } from '~/lib/report'
import { announce, session, start } from '~/lib/session'
import { currentSetup } from '~/lib/setup'
import { formatFootprint } from '~/lib/units'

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

const aboutButton = ref<HTMLElement | null>(null)

/** The About menu: about railjoiner, the two reports, the technical details, and the source. */
function aboutMenu() {
  const box = aboutButton.value?.getBoundingClientRect()
  openMenu({ x: box?.left ?? 16, y: box?.top ?? 16 }, 'about', [
    { label: 'about railjoiner', run: () => (aboutOpen.value = true) },
    { label: 'report a problem…', run: () => (reportOpen.value = 'problem') },
    { label: 'suggest an idea…', run: () => (reportOpen.value = 'idea') },
    {
      label: 'copy technical details',
      run: () =>
        void navigator.clipboard
          .writeText(detailsText(currentAbout(), currentSetup(colorMode.value)))
          .then(
            () => announce('copied the technical details.'),
            () => announce('could not copy. about railjoiner shows the details.'),
          ),
    },
    {
      label: 'source code on GitHub (opens a new tab)',
      run: () => window.open(REPO_URL, '_blank', 'noopener'),
    },
  ])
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
        <button type="button" class="nv" data-test="open-settings" @click="settingsOpen = true">
          settings
        </button>
        <button
          ref="aboutButton"
          type="button"
          class="nv"
          aria-haspopup="menu"
          data-test="open-about"
          @click="aboutMenu"
        >
          about
        </button>
      </div>
    </header>
    <main id="main" class="content" tabindex="-1">
      <slot />
      <ContextMenu />
      <AboutDialog />
      <SettingsDialog />
      <ReportDialog />
      <p class="status no-print" role="status">{{ session.status.value }}</p>
    </main>
  </div>
</template>
