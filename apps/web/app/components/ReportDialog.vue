<script setup lang="ts">
import { currentAbout, detailsText } from '~/lib/about'
import {
  canSend,
  emailReady,
  emptyDraft,
  issueUrl,
  reportBody,
  reportOpen,
  reportPayload,
  sendReport,
  type ReportDraft,
} from '~/lib/report'
import { currentSetup } from '~/lib/setup'

/**
 * Report a problem / Suggest an idea. The version, system and browser are added to every
 * report and shown here before anything is sent. On railjoiner.com the report is emailed
 * straight to the maintainer; otherwise it opens as a GitHub issue to review and submit.
 */
const colorMode = useColorMode()
const draft = reactive<ReportDraft>(emptyDraft('problem'))
const replyTo = ref('')
/** The honeypot: hidden from people, filled by bots. */
const website = ref('')
const details = ref('')
const byEmail = ref(false)
const sending = ref(false)
const said = ref('')
const sent = ref(false)
let openedAt = 0

watch(reportOpen, async (kind) => {
  if (!kind) return
  if (draft.kind !== kind || sent.value) Object.assign(draft, emptyDraft(kind))
  sent.value = false
  said.value = ''
  website.value = ''
  openedAt = Date.now()
  details.value = detailsText(currentAbout(), currentSetup(colorMode.value))
  byEmail.value = await emailReady()
})

const problem = computed(() => draft.kind === 'problem')
const ready = computed(() => canSend(draft))
const github = computed(() => issueUrl(draft, details.value))

async function send() {
  if (!ready.value || sending.value) return
  sending.value = true
  said.value = 'sending…'
  const result = await sendReport(
    reportPayload(draft, details.value, replyTo.value, website.value, Date.now() - openedAt),
  )
  sending.value = false
  if (result.ok) {
    sent.value = true
    said.value = problem.value
      ? 'sent. thank you: the report has gone to the maintainer.'
      : 'sent. thank you: the idea has gone to the maintainer.'
  } else {
    said.value = `${result.error} you can open it on GitHub instead, or copy it.`
  }
}

async function copy() {
  const text = [draft.title && `Title: ${draft.title}`, reportBody(draft, details.value)]
    .filter(Boolean)
    .join('\n\n')
  try {
    await navigator.clipboard.writeText(text)
    said.value = 'copied the report.'
  } catch {
    said.value = 'could not copy. select the text and copy it by hand.'
  }
}
</script>

<template>
  <AppDialog
    :open="reportOpen !== null"
    :title="problem ? 'report a problem' : 'suggest an idea'"
    wide
    @close="reportOpen = null"
  >
    <form novalidate @submit.prevent="byEmail ? send() : undefined">
      <div class="field">
        <label class="lb" for="rp-title">a short title</label>
        <input id="rp-title" v-model="draft.title" type="text" maxlength="256" autocomplete="off" />
      </div>
      <template v-if="problem">
        <div class="field">
          <label class="lb" for="rp-happened">what happened</label>
          <textarea id="rp-happened" v-model="draft.happened" rows="5" maxlength="8000" required />
        </div>
        <div class="field">
          <label class="lb" for="rp-expected">what you expected instead</label>
          <textarea id="rp-expected" v-model="draft.expected" rows="3" maxlength="4000" />
        </div>
      </template>
      <div v-else class="field">
        <label class="lb" for="rp-idea">what you would like railjoiner to do</label>
        <textarea id="rp-idea" v-model="draft.idea" rows="6" maxlength="8000" required />
      </div>
      <div v-if="byEmail" class="field">
        <label class="lb" for="rp-reply">your email, if you would like a reply (optional)</label>
        <input id="rp-reply" v-model="replyTo" type="email" maxlength="254" autocomplete="email" />
      </div>
      <!-- Not for people: left empty by anyone who can see the form. -->
      <div class="hp" aria-hidden="true">
        <label for="rp-website">website</label>
        <input id="rp-website" v-model="website" type="text" tabindex="-1" autocomplete="off" />
      </div>
      <div class="field">
        <span id="rp-details-h" class="lb">
          sent with it, so the problem can be found: your version, system and browser
        </span>
        <pre
          class="details"
          aria-labelledby="rp-details-h"
          tabindex="0"
          data-test="report-details"
          >{{ details }}</pre>
        <p class="lb">
          nothing else is sent: not your layout, not its name.
          {{
            byEmail
              ? 'the report goes by email to the maintainer.'
              : 'the report opens as a GitHub issue for you to review and submit, which needs a free GitHub account.'
          }}
        </p>
      </div>
      <p
        role="status"
        style="min-height: 1.4em; margin: 0; font-size: 15px"
        data-test="report-said"
      >
        {{ said }}
      </p>
      <div class="dlg-foot">
        <button
          v-if="byEmail && !sent"
          type="submit"
          class="primary"
          :disabled="!ready || sending"
          data-test="report-send"
        >
          {{ problem ? 'send the report' : 'send the idea' }}
        </button>
        <a
          v-if="!sent"
          class="tx"
          :class="{ primary: !byEmail }"
          :href="ready ? github : undefined"
          :aria-disabled="!ready"
          target="_blank"
          rel="noopener noreferrer"
          data-test="report-github"
        >
          open it on GitHub<span class="sr-only"> (opens a new tab)</span>
        </a>
        <button v-if="!sent" type="button" class="tx" :disabled="!ready" @click="copy">
          copy it
        </button>
        <button type="button" class="tx" @click="reportOpen = null">
          {{ sent ? 'close' : 'cancel' }}
        </button>
      </div>
    </form>
  </AppDialog>
</template>
