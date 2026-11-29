import { ref } from 'vue'
import { REPO_URL } from './about'

/**
 * Report a problem and Suggest an idea. On railjoiner.com the report can be sent straight
 * from the dialog, through the site's own function (netlify/report.mjs) and Resend. Anywhere
 * else, or if that is not set up, the dialog opens a GitHub issue with the text filled in.
 * Nothing is sent until Send is pressed, and what goes is what the dialog shows.
 */

export type ReportKind = 'problem' | 'idea'

/** Which dialogs are open. One at a time. */
export const aboutOpen = ref(false)
export const settingsOpen = ref(false)
export const reportOpen = ref<ReportKind | null>(null)

export const REPORT_ENDPOINT = '/api/report'
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new`
/** A new-issue link stays under this, which every browser and GitHub take. */
export const MAX_ISSUE_URL = 7500

export interface ReportDraft {
  kind: ReportKind
  title: string
  /** A problem's: what happened, and what was expected. */
  happened: string
  expected: string
  /** An idea's: what the person would like. */
  idea: string
}

export const emptyDraft = (kind: ReportKind): ReportDraft => ({
  kind,
  title: '',
  happened: '',
  expected: '',
  idea: '',
})

/** Line ends made plain and control characters removed, so the text is safe in a link. */
export function clean(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
}

/**
 * The report as text: each part under its heading, the technical details last. The details
 * go in a code block, so nothing in them is read as formatting or turned into a link.
 */
export function reportBody(draft: ReportDraft, details: string): string {
  const parts: [string, string][] =
    draft.kind === 'problem'
      ? [
          ['What happened', draft.happened],
          ['What you expected', draft.expected],
        ]
      : [["What you'd like", draft.idea]]
  const shown = clean(details).trim().replaceAll('`', "'")
  if (shown) parts.push(['Technical details', '```\n' + shown + '\n```'])
  return parts
    .map(
      ([heading, value]) =>
        [heading, heading === 'Technical details' ? value : clean(value).trim()] as const,
    )
    .filter(([, value]) => value)
    .map(([heading, value]) => `### ${heading}\n\n${value}`)
    .join('\n\n')
}

/** Whether there is enough to send: the one field each kind needs. */
export const canSend = (draft: ReportDraft): boolean =>
  (draft.kind === 'problem' ? draft.happened : draft.idea).trim() !== ''

/** A GitHub new-issue link with the report filled in, cut short if it would be too long. */
export function issueUrl(draft: ReportDraft, details: string): string {
  const title = clean(draft.title).replace(/\s+/g, ' ').trim().slice(0, 256)
  const label = draft.kind === 'problem' ? 'bug' : 'enhancement'
  const make = (body: string) =>
    `${NEW_ISSUE_URL}?labels=${label}` +
    (title ? `&title=${encodeURIComponent(title)}` : '') +
    `&body=${encodeURIComponent(body)}`
  let body = reportBody(draft, details)
  const note = '\n\n[Cut short to fit the link. Paste the rest here.]'
  while (make(body).length > MAX_ISSUE_URL && body.length > 200) {
    body = body.slice(0, Math.floor(body.length * 0.9) - note.length) + note
  }
  return make(body)
}

/**
 * Asks the site's function whether sending is set up. False on any failure: a copy of
 * Railjoiner hosted somewhere without the function simply has no such address, and the dialog
 * keeps to GitHub.
 */
export async function emailReady(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(REPORT_ENDPOINT, { method: 'GET', cache: 'no-store' })
    if (!res.ok) return false
    return ((await res.json()) as { ready?: unknown }).ready === true
  } catch {
    return false
  }
}

export interface ReportPayload extends ReportDraft {
  /** The technical details: always sent, and always shown in the dialog first. */
  details: string
  replyTo: string
  /** The honeypot: always empty from a person. */
  website: string
  /** How long the dialog was open, in milliseconds: a bot fills it at once. */
  elapsed: number
}

export function reportPayload(
  draft: ReportDraft,
  details: string,
  replyTo: string,
  website: string,
  elapsed: number,
): ReportPayload {
  const problem = draft.kind === 'problem'
  return {
    kind: draft.kind,
    title: clean(draft.title).trim(),
    happened: problem ? clean(draft.happened).trim() : '',
    expected: problem ? clean(draft.expected).trim() : '',
    idea: problem ? '' : clean(draft.idea).trim(),
    details: clean(details).trim(),
    replyTo: replyTo.trim(),
    website,
    elapsed,
  }
}

export type SendResult = { ok: true } | { ok: false; error: string }

/** Posts the report; a failure says why, in the function's words or plainly. */
export async function sendReport(
  payload: ReportPayload,
  fetcher: typeof fetch = fetch,
): Promise<SendResult> {
  try {
    const res = await fetcher(REPORT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) return { ok: true }
    const body = (await res.json().catch(() => ({}))) as { error?: unknown }
    return {
      ok: false,
      error: typeof body.error === 'string' ? body.error : 'The report could not be sent just now.',
    }
  } catch {
    return { ok: false, error: 'The report could not be sent. Check your connection.' }
  }
}
