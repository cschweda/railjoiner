<script setup lang="ts">
import { catalogIdOf, endpointId } from '@railjoiner/engine'
import { joinText } from '~/editor/names'
import {
  EXPORT_NUDGE,
  buyTemplate,
  catalogChoices,
  createLayout,
  exportLayout,
  importLayout,
  openLayout,
  rename,
  restoreVersion,
  selectCatalog,
  session,
} from '~/lib/session'
import { buyUrl } from '@railjoiner/engine'

useHead({ title: 'plan · railjoiner' })

const doc = session.doc
const graph = session.graph
const index = session.index
const editor = session.editor

const catalogName = computed(
  () => catalogChoices.find((c) => c.id === session.catalogId.value)?.name ?? '',
)
const palette = computed(
  () =>
    index.value.catalogs.get(session.catalogId.value)?.parts.filter((p) => p.kind === 'track') ??
    [],
)
const pieceCount = computed(() => Object.keys(doc.value.track.pieces).length)

const loopText = computed(() => {
  if (pieceCount.value === 0) return 'empty plan'
  if (graph.value.openEnds.length === 0 && graph.value.loops > 0) return 'closed loop'
  return graph.value.loops > 0 ? 'loop with open ends' : 'no closed loop yet'
})

/** Every piece with what it is and how it is joined, for the pieces table. */
const rows = computed(() =>
  Object.entries(doc.value.track.pieces).map(([id, placement]) => {
    const part = index.value.part(placement.part)
    const def = index.value.def(placement.part)
    const total = def?.connections.length ?? 0
    const joined = def
      ? def.connections.filter((_, k) => graph.value.partner.has(endpointId(id, k))).length
      : 0
    return { id, part, placement, joins: def ? joinText(joined, total) : 'unknown part' }
  }),
)

const selected = computed(() => {
  const id = session.selection.value.piece
  const placement = id ? doc.value.track.pieces[id] : undefined
  const part = placement && index.value.part(placement.part)
  if (!id || !placement || !part) return null
  const used = Object.values(doc.value.track.pieces).filter((p) => p.part === part.id).length
  const packOf = 'packOf' in part.soldAs ? part.soldAs.packOf : null
  const packs = packOf ? Math.ceil(used / packOf) : null
  const system = index.value.catalogs.get(catalogIdOf(part.id))?.name ?? part.maker
  return { id, part, used, packOf, packs, system, url: buyUrl(buyTemplate(), part) }
})

const slack = computed(() =>
  graph.value.slackJoints.map((j) => ({
    key: `${j.a}-${j.b}`,
    piece: j.a.slice(0, j.a.lastIndexOf('.')),
    text: `${j.a} to ${j.b}: ${j.gap < 0.01 ? 'under 0.01' : j.gap.toFixed(2)}`,
    gap: j.gap,
  })),
)

const name = ref(doc.value.name)
watch(doc, (d) => (name.value = d.name))

const fileInput = ref<HTMLInputElement | null>(null)
async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) await importLayout(file)
  input.value = ''
}

function undo() {
  session.store.undo()
}
function redo() {
  session.store.redo()
}
// The store has no reactive flags, so read them whenever the document changes.
const canUndo = computed(() => (doc.value, session.store.canUndo))
const canRedo = computed(() => (doc.value, session.store.canRedo))

const exported = computed(() =>
  session.exportedAt.value
    ? `last exported ${new Date(session.exportedAt.value).toLocaleString()}`
    : 'never exported',
)
const when = (t: number) => new Date(t).toLocaleString()
</script>

<template>
  <AppFrame>
    <div class="head">
      <h1 class="title">plan</h1>
      <div class="head-side editor-only">
        <p class="lb">
          <span data-test="summary">
            {{ pieceCount }} {{ pieceCount === 1 ? 'piece' : 'pieces' }} ·
            {{ graph.openEnds.length }} open {{ graph.openEnds.length === 1 ? 'end' : 'ends' }}
          </span>
          <br />
          <span data-test="loop">{{ loopText }}</span>
        </p>
        <div class="field">
          <label class="lb" for="system">track system</label>
          <select
            id="system"
            :value="session.catalogId.value"
            @change="selectCatalog(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="c in catalogChoices" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </div>
      </div>
    </div>

    <p v-if="session.problem.value" class="notice" role="alert">{{ session.problem.value }}</p>
    <p v-if="session.readOnly.value" class="notice">
      This layout is open in another tab, so it is read-only here. Close the other tab to edit it in
      this one.
    </p>

    <p class="phone-note">
      The track editor needs a larger screen: a tablet or a computer, 768 pixels wide or more. Your
      <NuxtLink to="/app/parts">parts list</NuxtLink> works here.
    </p>

    <div class="work editor-only">
      <div class="stage">
        <div class="row no-print">
          <button type="button" class="tx" :disabled="!canUndo" @click="undo">undo</button>
          <button type="button" class="tx" :disabled="!canRedo" @click="redo">redo</button>
          <button type="button" class="tx" @click="editor?.zoomBy(0.8)">zoom in</button>
          <button type="button" class="tx" @click="editor?.zoomBy(1.25)">zoom out</button>
          <button type="button" class="tx" @click="editor?.fit()">fit</button>
        </div>
        <EditorCanvas />
      </div>

      <div class="side">
        <section class="section" aria-labelledby="sel-h">
          <h2 id="sel-h" class="lb">selected</h2>
          <template v-if="selected">
            <span class="big" data-test="selected-number">{{ selected.part.partNumber }}</span>
            <span style="font-size: 17px; margin-top: 8px">{{ selected.part.name }}</span>
            <p class="lb">
              {{ selected.system }}
              <template v-if="selected.packOf && selected.packOf > 1">
                · sold in packs of {{ selected.packOf }}
              </template>
              <template v-else-if="!selected.packOf"> · sold in the straight assortment</template>
              <br />
              this plan uses {{ selected.used }}
              <template v-if="selected.packs !== null && selected.packOf! > 1">
                , so {{ selected.packs }} {{ selected.packs === 1 ? 'pack' : 'packs' }}
              </template>
              <template v-if="!selected.part.verified"><br />dimensions not yet verified</template>
            </p>
            <a class="tx" :href="selected.url" target="_blank" rel="noopener noreferrer">
              where to buy<span class="sr-only">
                {{ selected.part.partNumber }} (opens a new tab)</span
              >
            </a>
          </template>
          <p v-else class="lb">
            nothing selected. choose a part below to start, or select a piece on the plan.
          </p>
        </section>

        <section class="section" aria-labelledby="chk-h">
          <h2 id="chk-h" class="lb">checks</h2>
          <ul class="plain" data-test="checks">
            <li v-if="pieceCount > 0 && graph.openEnds.length > 0">
              {{ graph.openEnds.length }} open {{ graph.openEnds.length === 1 ? 'end' : 'ends' }}.
              press End in the plan to step through them.
            </li>
            <li v-for="s in slack" :key="s.key">
              joint {{ s.text }} mm of slack
              <button
                type="button"
                class="tx"
                style="min-height: 24px"
                @click="editor?.select(s.piece)"
              >
                show<span class="sr-only"> the piece at {{ s.key }}</span>
              </button>
            </li>
            <li v-if="graph.unknownPieces.length > 0">
              {{ graph.unknownPieces.length }} pieces use a part that is not in a loaded catalog
            </li>
            <li
              v-if="
                pieceCount > 0 &&
                graph.openEnds.length === 0 &&
                slack.length === 0 &&
                graph.unknownPieces.length === 0
              "
            >
              no problems found
            </li>
            <li v-if="pieceCount === 0" class="lb">nothing to check yet</li>
          </ul>
        </section>

        <section class="section no-print" aria-labelledby="lay-h">
          <h2 id="lay-h" class="lb">layout</h2>
          <div class="field">
            <label class="lb" for="layout-name">name</label>
            <input
              id="layout-name"
              v-model="name"
              type="text"
              maxlength="120"
              autocomplete="off"
              :disabled="session.readOnly.value"
              @change="rename(name)"
            />
          </div>
          <div class="row">
            <button type="button" class="tx" @click="exportLayout()">export a copy</button>
            <button type="button" class="tx" @click="fileInput?.click()">import</button>
            <button type="button" class="tx" @click="createLayout()">new layout</button>
          </div>
          <input
            ref="fileInput"
            class="sr-only"
            type="file"
            accept=".json,application/json"
            tabindex="-1"
            aria-label="import a layout file"
            @change="onFile"
          />
          <p class="lb" data-test="export-state">
            saved in this browser · {{ exported }}
            <template v-if="session.changesSinceExport.value >= EXPORT_NUDGE">
              <br />{{ session.changesSinceExport.value }} changes since then. export a copy to keep
              them safe.
            </template>
          </p>
          <div v-if="session.layouts.value.length > 1" class="field">
            <label class="lb" for="open-layout">open another layout</label>
            <select
              id="open-layout"
              :value="doc.id"
              @change="openLayout(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="l in session.layouts.value" :key="l.id" :value="l.id">
                {{ l.name }}
              </option>
            </select>
          </div>
          <div v-if="session.versions.value.length > 0 && !session.readOnly.value" class="field">
            <label class="lb" for="restore">restore an earlier version</label>
            <select
              id="restore"
              value=""
              @change="
                (e) => {
                  const el = e.target as HTMLSelectElement
                  if (el.value) restoreVersion(Number(el.value))
                  el.value = ''
                }
              "
            >
              <option value="">choose a version</option>
              <option v-for="v in session.versions.value" :key="v.key" :value="v.key">
                {{ when(v.savedAt) }}
              </option>
            </select>
          </div>
        </section>

        <section class="section" aria-labelledby="keys-h">
          <h2 id="keys-h" class="lb">keyboard</h2>
          <p id="editor-keys" class="lb">
            choose a part, then Enter places it and F turns it. Left and Right move along the track,
            Up and Down pick a route at a turnout, Home and End step through open ends. R turns a
            loose piece, Alt with arrows nudges it, Delete removes, Escape cancels. Ctrl or Command
            Z undoes. Plus, minus and 0 zoom.
          </p>
        </section>
      </div>
    </div>

    <div class="strip editor-only no-print" role="group" :aria-label="`parts, ${catalogName}`">
      <button
        v-for="part in palette"
        :key="part.id"
        type="button"
        class="pc"
        :aria-pressed="session.selection.value.armed === part.id"
        :disabled="session.readOnly.value"
        @click="editor?.arm(part.id)"
      >
        <b>{{ part.partNumber }}</b>{{ ' ' }}<span class="lb">{{ part.name }}</span>
      </button>
    </div>

    <section class="editor-only" style="margin-top: 20px" aria-labelledby="pieces-h">
      <div class="table-wrap">
        <table class="tbl">
          <caption id="pieces-h" class="lb">
            pieces,
            {{
              pieceCount
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">part number</th>
              <th scope="col">name</th>
              <th scope="col">joined</th>
              <th scope="col"><span class="sr-only">select</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="pn">{{ row.part?.partNumber ?? '?' }}</td>
              <td>{{ row.part?.name ?? row.placement.part }}</td>
              <td>{{ row.joins }}</td>
              <td>
                <button
                  type="button"
                  class="tx"
                  :aria-pressed="session.selection.value.piece === row.id"
                  @click="editor?.select(row.id)"
                >
                  select<span class="sr-only"> {{ row.part?.partNumber }}, piece {{ row.id }}</span>
                </button>
              </td>
            </tr>
            <tr v-if="rows.length === 0">
              <td colspan="4" class="lb">no pieces yet</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AppFrame>
</template>
