// Report a problem / Suggest an idea, by email: a Netlify Function on railjoiner.com that sends
// what the person typed to the maintainer through Resend (https://resend.com). The page posts
// to its own site and the browser never sees the API key. This is the one piece of Railjoiner
// that is not a static file; without it the dialog falls back to GitHub and the person's own
// email app. The approach, and most of this file, comes from Drafter's report function.
//
// Configured by the site's environment variables (Netlify: Site configuration, Environment
// variables), read on each request:
//   RESEND_API_KEY  the Resend key (secret)
//   REPORT_TO       where reports go: always this address, never one from the form
//   REPORT_FROM     the sender, on a domain verified in Resend, for example
//                   'Railjoiner <reports@mail.railjoiner.com>'
// GET answers whether all three are there ({ ready }), so the dialog offers "send" only then;
// without them a POST answers 503.
//
// A public form that sends email is an abuse target, so: the recipient is fixed; a hidden field
// (`website`) that people never fill and bots do; a form filled in under three seconds is
// refused; every field has a size limit; each address may send a few reports a minute, and
// everyone together a few dozen, per instance. Old minutes' counts are dropped, never the
// current one's. Those counts live in one instance's memory, so the limit that holds across
// instances is Netlify's own, set beside the function (functions/report.mjs): it refuses an
// address that asks too often before this code runs at all. Nothing here caps the total from
// many addresses over a day; Resend's own sending quota is the last stop for that. Nothing about a layout goes in beyond the counts in the technical details.

/* global Response, process, fetch, URL, TextDecoder */

export const LIMITS = {
  title: 256,
  happened: 8000,
  expected: 4000,
  idea: 8000,
  details: 4000,
  replyTo: 254,
}
const MAX_BODY = 32 * 1024
const MIN_MS = 3000
const PER_MINUTE = 5
/** Reports a minute from everyone together, for this instance: a flood from many addresses stops here. */
const ALL_PER_MINUTE = 30
/** Addresses counted at once; a new one past this is refused for the minute, never let in by a reset. */
const MAX_ADDRESSES = 1000

/** A plausible single address (Resend checks it properly); nothing that could add headers. */
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/

/** The request's text, or null as soon as it passes `max` bytes: the rest is never read. */
async function readUpTo(req, max) {
  const reader = req.body?.getReader()
  if (!reader) return ''
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.byteLength
  }
  return new TextDecoder().decode(bytes)
}

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

/** Text as it may go in an email: a string, line ends plain, no control characters but tab and newline, cut to `max`. */
function text(value, max) {
  if (typeof value !== 'string') return ''
  return Array.from(
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ''),
  )
    .slice(0, max)
    .join('')
    .trim()
}

/**
 * @param {{ env?: (name: string) => string | undefined, send?: typeof fetch, now?: () => number }} [options]
 *   `env`, `send`, and `now` are for the tests; on Netlify they are the environment, fetch, and the clock.
 */
export function createReportHandler({
  env = (name) => globalThis.Netlify?.env?.get(name) ?? process.env[name],
  send = (...args) => fetch(...args),
  now = () => Date.now(),
} = {}) {
  /** Reports per address in the current minute, for this instance. */
  const recent = new Map()
  /** Reports from everyone in the current minute, for this instance. */
  const total = { minute: -1, count: 0 }

  return async function report(req, context) {
    const key = env('RESEND_API_KEY')
    const to = env('REPORT_TO')
    const from = env('REPORT_FROM')
    const ready = Boolean(key && to && from)
    if (req.method === 'GET') return json(200, { ready })
    if (req.method !== 'POST') return json(405, { error: 'Use POST.' })
    if (!ready) return json(503, { error: 'Reports by email aren’t set up yet.' })

    // Only this site's own page, sending JSON. A page on another site can make a visitor's browser
    // post plain text anywhere with no leave asked; a JSON body needs this site's leave, which it
    // never gives (no CORS headers), and a browser always names the page it posts from.
    const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (type !== 'application/json') return json(415, { error: 'That wasn’t a report.' })
    const origin = req.headers.get('origin')
    if (origin !== null && origin !== new URL(req.url).origin) {
      return json(403, { error: 'Reports come from Railjoiner’s own page.' })
    }

    // Nothing longer than a report is read: refused by its declared length where it gives
    // one, and cut off while reading where it does not.
    const tooLong = () => json(413, { error: 'The report is too long.' })
    if (Number(req.headers.get('content-length')) > MAX_BODY) return tooLong()
    const raw = await readUpTo(req, MAX_BODY)
    if (raw === null) return tooLong()
    let body
    try {
      body = JSON.parse(raw)
    } catch {
      return json(400, { error: 'That wasn’t a report.' })
    }
    if (!body || typeof body !== 'object') return json(400, { error: 'That wasn’t a report.' })

    // A bot: say yes, send nothing.
    if (body.website) return json(200, { ok: true })
    if (!(Number(body.elapsed) >= MIN_MS)) {
      return json(400, { error: 'That was quicker than a person types. Please try again.' })
    }

    const kind = body.kind === 'idea' ? 'idea' : body.kind === 'problem' ? 'problem' : null
    if (!kind) return json(400, { error: 'That wasn’t a report.' })
    const f = Object.fromEntries(
      Object.entries(LIMITS).map(([field, max]) => [field, text(body[field], max)]),
    )
    if (!(kind === 'problem' ? f.happened : f.idea)) {
      return json(400, {
        error: kind === 'problem' ? 'Say what happened.' : 'Say what you’d like.',
      })
    }
    if (f.replyTo && !EMAIL.test(f.replyTo)) {
      return json(400, { error: 'That email address doesn’t look right.' })
    }

    const ip = context?.ip ?? req.headers.get('x-nf-client-connection-ip') ?? 'unknown'
    const minute = Math.floor(now() / 60000)
    const busy = () =>
      json(429, { error: 'That’s a lot of reports at once. Please wait a minute.' })
    // Earlier minutes' counts are done with; only they are dropped.
    if (recent.size >= MAX_ADDRESSES) {
      for (const [address, seen] of recent) if (seen.minute !== minute) recent.delete(address)
    }
    const seen = recent.get(ip)
    if (!seen && recent.size >= MAX_ADDRESSES) return busy()
    const count = seen?.minute === minute ? seen.count + 1 : 1
    recent.set(ip, { minute, count })
    if (count > PER_MINUTE) return busy()
    if (total.minute !== minute) Object.assign(total, { minute, count: 0 })
    total.count += 1
    if (total.count > ALL_PER_MINUTE) return busy()

    const label = kind === 'problem' ? 'Problem' : 'Idea'
    const first = (kind === 'problem' ? f.happened : f.idea).split('\n')[0]
    // One line: a line break in the title has no place in a subject.
    const subject = `[Railjoiner] ${label}: ${f.title || first}`
      .replace(/[\s\p{Cc}\u2028\u2029]+/gu, ' ')
      .slice(0, 200)
    const sections =
      kind === 'problem'
        ? [
            ['What happened', f.happened],
            ['What they expected', f.expected],
          ]
        : [['What they’d like', f.idea]]
    const lines = [
      `${label} from Railjoiner${f.title ? `: ${f.title}` : ''}`,
      '',
      ...sections
        .filter(([, value]) => value)
        .flatMap(([heading, value]) => [`## ${heading}`, value, '']),
      ...(f.details ? ['## Technical details', f.details, ''] : []),
      f.replyTo ? `Reply to: ${f.replyTo}` : 'No reply address given.',
    ]

    let res
    try {
      res = await send('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text: lines.join('\n'),
          ...(f.replyTo ? { reply_to: f.replyTo } : {}),
        }),
      })
    } catch {
      return json(502, { error: 'The report couldn’t be sent just now.' })
    }
    if (!res.ok) return json(502, { error: 'The report couldn’t be sent just now.' })
    return json(200, { ok: true })
  }
}
