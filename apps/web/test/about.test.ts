import { describe, expect, test } from 'vitest'
import { browserOf, buildLine, detailsText, platformOf, versionLine } from '../app/lib/about'
import {
  canSend,
  emptyDraft,
  issueUrl,
  MAX_ISSUE_URL,
  reportBody,
  reportPayload,
} from '../app/lib/report'

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const FIREFOX_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0'

describe('what About says', () => {
  test('names the system and the browser from the user agent', () => {
    expect([platformOf(CHROME_MAC), browserOf(CHROME_MAC)]).toEqual(['macOS', 'Chrome 142'])
    expect([platformOf(SAFARI_IOS), browserOf(SAFARI_IOS)]).toEqual(['iOS', 'Safari 18.1'])
    expect([platformOf(FIREFOX_WIN), browserOf(FIREFOX_WIN)]).toEqual(['Windows', 'Firefox 144'])
    expect([platformOf(''), browserOf('')]).toEqual(['unknown system', 'unknown browser'])
  })

  test('shows the version and the build', () => {
    expect(versionLine({ version: '0.1.0' })).toBe('v0.1.0')
    expect(versionLine({ version: '' })).toBe('version unknown')
    expect(buildLine({ commit: 'abc1234', date: '2026-11-29' })).toBe('abc1234 (2026-11-29)')
    expect(buildLine({ commit: '', date: '' })).toBe('')
  })

  test('puts the version, system and browser at the top of the technical details', () => {
    const text = detailsText({
      version: '0.1.0',
      commit: 'abc1234',
      date: '2026-11-29',
      platform: 'macOS',
      browser: 'Chrome 142',
    })
    expect(text).toBe(
      'Railjoiner v0.1.0\nBuild: abc1234 (2026-11-29)\nPlatform: macOS\nBrowser: Chrome 142',
    )
  })
})

describe('a report', () => {
  const details = 'Railjoiner v0.1.0\nPlatform: macOS\nBrowser: Chrome 142'
  const problem = {
    ...emptyDraft('problem'),
    title: 'Flex will not join',
    happened: 'It stops short.',
  }

  test('always carries the technical details', () => {
    expect(reportBody(problem, details)).toBe(
      '### What happened\n\nIt stops short.\n\n### Technical details\n\n```\n' + details + '\n```',
    )
    expect(reportPayload(problem, details, ' me@example.com ', '', 5000)).toMatchObject({
      kind: 'problem',
      title: 'Flex will not join',
      happened: 'It stops short.',
      idea: '',
      details,
      replyTo: 'me@example.com',
      elapsed: 5000,
    })
    const idea = { ...emptyDraft('idea'), idea: 'A turntable.' }
    expect(reportPayload(idea, details, '', '', 4000)).toMatchObject({
      kind: 'idea',
      happened: '',
      idea: 'A turntable.',
      details,
    })
  })

  test('needs the one field its kind is about', () => {
    expect(canSend(emptyDraft('problem'))).toBe(false)
    expect(canSend({ ...emptyDraft('problem'), title: 'only a title' })).toBe(false)
    expect(canSend(problem)).toBe(true)
    expect(canSend({ ...emptyDraft('idea'), idea: '  ' })).toBe(false)
  })

  test('opens as a GitHub issue with the text filled in, however long it is', () => {
    const url = new URL(issueUrl(problem, details))
    expect(url.origin + url.pathname).toBe('https://github.com/cschweda/railjoiner/issues/new')
    expect(url.searchParams.get('labels')).toBe('bug')
    expect(url.searchParams.get('title')).toBe('Flex will not join')
    expect(url.searchParams.get('body')).toContain('Railjoiner v0.1.0')
    const long = issueUrl({ ...problem, happened: 'x'.repeat(20000) }, details)
    expect(long.length).toBeLessThanOrEqual(MAX_ISSUE_URL)
    expect(decodeURIComponent(long)).toContain('Cut short to fit the link')
    expect(
      new URL(issueUrl({ ...emptyDraft('idea'), idea: 'x' }, '')).searchParams.get('labels'),
    ).toBe('enhancement')
  })

  test('strips control characters, which have no place in a link or an email', () => {
    expect(reportBody({ ...problem, happened: 'a\u0000b\r\nc' }, '')).toBe(
      '### What happened\n\nab\nc',
    )
  })
})
