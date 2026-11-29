<script setup lang="ts">
import { settingsOpen } from '~/lib/report'
import { saveSettings, session } from '~/lib/session'
import type { Units } from '~/lib/units'

/** Settings belong to this browser, not to a layout: units, theme, and where "buy" links go. */
const colorMode = useColorMode()
const templateOk = computed(
  () =>
    session.settings.shop !== 'custom' || /^https:\/\/\S+$/.test(session.settings.customTemplate),
)
function setUnits(units: Units) {
  session.settings.units = units
  saveSettings()
}
</script>

<template>
  <AppDialog :open="settingsOpen" title="settings" @close="settingsOpen = false">
    <div role="group" aria-labelledby="set-units" class="dlg-group">
      <span id="set-units" class="lb">units</span>
      <div class="row">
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
      <p class="lb">layouts are stored in millimeters either way; this is only what you see.</p>
    </div>
    <div role="group" aria-labelledby="set-theme" class="dlg-group">
      <span id="set-theme" class="lb">theme</span>
      <div class="row">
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
      </div>
    </div>
    <div class="dlg-group">
      <div class="field">
        <label class="lb" for="set-shop">"where to buy" links go to</label>
        <select id="set-shop" v-model="session.settings.shop" @change="saveSettings()">
          <option value="search">a web search for the part</option>
          <option value="custom">my own shop link</option>
        </select>
      </div>
      <div v-if="session.settings.shop === 'custom'" class="field">
        <label class="lb" for="set-template">
          shop link, with {part} where the part number goes
        </label>
        <input
          id="set-template"
          v-model.trim="session.settings.customTemplate"
          type="url"
          placeholder="https://shop.example/search?q={maker}+{part}"
          :aria-invalid="!templateOk"
          @change="saveSettings()"
        />
        <p v-if="!templateOk" class="lb" role="alert">
          the link must start with https://. until it does, the web search is used.
        </p>
      </div>
    </div>
    <p class="lb">
      settings are kept in this browser. your layouts are too: export a copy from the plan screen to
      keep one safe.
    </p>
    <div class="dlg-foot">
      <button type="button" class="primary" autofocus @click="settingsOpen = false">done</button>
    </div>
  </AppDialog>
</template>
