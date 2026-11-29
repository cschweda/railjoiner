<script setup lang="ts">
import {
  ABOUT_DESCRIPTION,
  ABOUT_LICENSE,
  ABOUT_LINKS,
  MAKER,
  buildLine,
  currentAbout,
  detailsText,
  versionLine,
  type AboutInfo,
} from '~/lib/about'
import { aboutOpen, reportOpen, type ReportKind } from '~/lib/report'
import { currentSetup } from '~/lib/setup'

const colorMode = useColorMode()
const info = ref<AboutInfo | null>(null)
const copied = ref('')

watch(aboutOpen, (open) => {
  if (!open) return
  info.value = currentAbout()
  copied.value = ''
})

async function copy() {
  if (!info.value) return
  try {
    await navigator.clipboard.writeText(detailsText(info.value, currentSetup(colorMode.value)))
    copied.value = 'copied the technical details.'
  } catch {
    copied.value = 'could not copy. report a problem shows the details, to select and copy.'
  }
}

/** About closes and the report dialog opens in its place. */
function report(kind: ReportKind) {
  aboutOpen.value = false
  reportOpen.value = kind
}
</script>

<template>
  <AppDialog :open="aboutOpen" title="railjoiner" @close="aboutOpen = false">
    <template v-if="info">
      <p class="big" style="font-size: 40px; margin: 0" data-test="about-version">
        {{ versionLine(info) }}
      </p>
      <p style="margin: 8px 0 0; font-size: 15px">{{ ABOUT_DESCRIPTION }}</p>
      <dl class="facts" data-test="about-facts">
        <template v-if="buildLine(info)">
          <dt class="lb">build</dt>
          <dd>{{ buildLine(info) }}</dd>
        </template>
        <dt class="lb">system</dt>
        <dd>{{ info.platform }}</dd>
        <dt class="lb">browser</dt>
        <dd>{{ info.browser }}</dd>
        <dt class="lb">license</dt>
        <dd>{{ ABOUT_LICENSE }}</dd>
        <dt class="lb">made by</dt>
        <dd>
          {{ MAKER.name }} (<a :href="MAKER.handle.href" target="_blank" rel="noopener noreferrer"
            >{{ MAKER.handle.label }}<span class="sr-only"> on GitHub (opens a new tab)</span></a
          >) ·
          <a :href="MAKER.site.href" target="_blank" rel="noopener noreferrer"
            >{{ MAKER.site.label }}<span class="sr-only"> (opens a new tab)</span></a
          >
        </dd>
      </dl>
      <div class="row">
        <button type="button" class="tx" @click="report('problem')">report a problem…</button>
        <button type="button" class="tx" @click="report('idea')">suggest an idea…</button>
        <button type="button" class="tx" @click="copy">copy technical details</button>
      </div>
      <p class="lb" role="status" style="min-height: 1.4em; margin: 0">{{ copied }}</p>
      <h3 class="lb" style="margin: 12px 0 4px">links</h3>
      <ul class="plain">
        <li v-for="link in ABOUT_LINKS" :key="link.href">
          <a
            class="tx"
            style="min-height: 32px"
            :href="link.href"
            target="_blank"
            rel="noopener noreferrer"
            >{{ link.label }}<span class="sr-only"> (opens a new tab)</span></a
          >
        </li>
      </ul>
      <div class="dlg-foot">
        <button type="button" class="primary" autofocus @click="aboutOpen = false">close</button>
      </div>
    </template>
  </AppDialog>
</template>
