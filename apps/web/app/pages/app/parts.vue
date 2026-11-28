<script setup lang="ts">
import { partsListCsv, partsListText } from '@railjoiner/engine'
import { announce, downloadText, saveSettings, session, setOwned, slug } from '~/lib/session'
import { formatLength } from '~/lib/units'

useHead({ title: 'parts list · railjoiner' })

const parts = useParts()
const doc = session.doc

const templateOk = computed(
  () =>
    session.settings.shop !== 'custom' || /^https:\/\/\S+$/.test(session.settings.customTemplate),
)

async function copy() {
  const text = partsListText(parts.value, `${doc.value.name}, parts list`)
  try {
    await navigator.clipboard.writeText(text)
    announce('copied the parts list')
  } catch {
    announce('could not copy. use export csv or print instead.')
  }
}

function csv() {
  downloadText(`${slug(doc.value.name)}-parts.csv`, partsListCsv(parts.value), 'text/csv')
  announce('exported the parts list as csv')
}

function print() {
  window.print()
}

function packsText(line: (typeof parts.value.lines)[number]): string {
  if (line.packs === 0) return 'own'
  return line.packOf > 1 ? `${line.packs} × pack of ${line.packOf}` : `${line.packs}`
}
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">parts list</h1>
      <div class="head-side">
        <p class="lb">
          {{ doc.name }}<br />
          <span data-test="to-buy">
            {{ parts.toBuy }} {{ parts.toBuy === 1 ? 'item' : 'items' }} to buy
          </span>
        </p>
      </div>
    </div>

    <p v-if="parts.lines.length === 0" style="margin: 24px 0; font-size: 17px">
      The list is empty. <NuxtLink to="/app/plan">Lay some track on the plan</NuxtLink> and every
      piece appears here with its part number.
    </p>

    <template v-else>
      <div class="table-wrap" style="margin-top: 20px">
        <table class="tbl">
          <caption class="lb">
            what this plan needs, with maker part numbers. enter what you already own and the list
            subtracts it.
          </caption>
          <thead>
            <tr>
              <th scope="col">part number</th>
              <th scope="col">name</th>
              <th scope="col" class="num">used</th>
              <th scope="col" class="num">own</th>
              <th scope="col" class="num">to buy</th>
              <th scope="col" class="no-print">buy</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="line in parts.lines" :key="line.partId">
              <th scope="row" class="pn">
                {{ line.partNumber }}
              </th>
              <td>
                {{ line.maker }} {{ line.name }}
                <span v-if="line.contents" class="lb">
                  <br />
                  <template v-for="(c, i) in line.contents" :key="c.name">
                    {{ i > 0 ? ', ' : '' }}{{ c.used }} × {{ c.name }}
                  </template>
                </span>
                <span v-if="line.flex" class="lb">
                  <br />
                  {{ line.flex.runs.length }} {{ line.flex.runs.length === 1 ? 'run' : 'runs' }},
                  {{
                    formatLength(
                      line.flex.runs.reduce((a, b) => a + b, 0),
                      session.settings.units,
                    )
                  }}
                  in all
                  <template v-if="line.flex.offcuts.length > 0">
                    · offcuts
                    {{
                      line.flex.offcuts
                        .map((o) => formatLength(o, session.settings.units))
                        .join(', ')
                    }}
                  </template>
                </span>
                <span v-if="line.derived" class="lb"><br />counted from the joints</span>
                <span v-if="!line.verified" class="lb"
                  ><br />not yet verified against the maker</span
                >
              </td>
              <td class="num">{{ line.used }}</td>
              <td class="num">
                <input
                  :aria-label="`${line.ownedUnit} of ${line.partNumber} you own`"
                  type="number"
                  min="0"
                  step="1"
                  inputmode="numeric"
                  :value="line.owned"
                  @change="setOwned(line.partId, Number(($event.target as HTMLInputElement).value))"
                />
              </td>
              <td class="num">{{ packsText(line) }}</td>
              <td class="no-print">
                <a class="tx" :href="line.buyUrl" target="_blank" rel="noopener noreferrer">
                  buy<span class="sr-only">
                    {{ line.maker }} {{ line.partNumber }} (opens a new tab)</span
                  >
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="parts.unknown.length > 0" class="notice">
        {{ parts.unknown.length }} pieces use a part that is not in a loaded catalog and are not
        counted.
      </p>

      <div
        class="no-print"
        style="max-width: 420px; margin-top: 20px; display: flex; flex-direction: column; gap: 12px"
      >
        <div class="field">
          <label class="lb" for="shop">shop at</label>
          <select id="shop" v-model="session.settings.shop" @change="saveSettings()">
            <option value="search">search the web by part number</option>
            <option value="custom">my own shop link</option>
          </select>
        </div>
        <div v-if="session.settings.shop === 'custom'" class="field">
          <label class="lb" for="template">shop link, with {part} where the part number goes</label>
          <input
            id="template"
            v-model.trim="session.settings.customTemplate"
            type="url"
            placeholder="https://shop.example/search?q={maker}+{part}"
            aria-describedby="template-help"
            autocomplete="off"
            @change="saveSettings()"
          />
          <p id="template-help" class="lb">
            {maker}, {line} and {part} are filled in for each line.
            <template v-if="!templateOk">
              the link must start with https://, so the web search is used for now.
            </template>
          </p>
        </div>
        <button type="button" class="primary" @click="copy">
          copy the {{ parts.toBuy }} {{ parts.toBuy === 1 ? 'item' : 'items' }} I need
        </button>
        <div class="row">
          <button type="button" class="tx" @click="csv">export csv</button>
          <button type="button" class="tx" @click="print">print</button>
        </div>
        <p class="lb">prices and stock come from the shop you choose. railjoiner stores neither.</p>
      </div>
    </template>
  </AppFrame>
</template>
