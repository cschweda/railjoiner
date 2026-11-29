/**
 * What About says, and the technical details that go with every report: the version, the
 * build, the system and the browser, the settings, and how big the open layout is. Nothing
 * personal: no layout name, no layout contents. The approach follows Drafter's About.
 */

/** Set by nuxt.config.ts (`vite.define`); undefined in unit tests. */
declare const __RAILJOINER_VERSION__: string | undefined
declare const __RAILJOINER_COMMIT__: string | undefined
declare const __RAILJOINER_COMMIT_DATE__: string | undefined

export const REPO_URL = 'https://github.com/cschweda/railjoiner'

/** About's links, each opened in a new tab. */
export const ABOUT_LINKS: readonly { label: string; href: string }[] = [
  { label: 'source code on GitHub', href: REPO_URL },
  { label: 'changelog', href: `${REPO_URL}/blob/main/CHANGELOG.md` },
  {
    label: 'what is built and what is not yet checked',
    href: `${REPO_URL}/blob/main/docs/PROGRESS.md`,
  },
  { label: 'the design document', href: `${REPO_URL}/blob/main/docs/DESIGN.md` },
  { label: 'railjoiner.com', href: 'https://railjoiner.com/' },
]

export const ABOUT_DESCRIPTION =
  'A planner for N-scale model railroad layouts: plan the layout, build the benchwork, run the trains.'
export const ABOUT_LICENSE = 'free and open source, under the MIT License'

/** Who made Railjoiner, credited as Drafter's About credits him. */
export const MAKER = {
  name: 'Christopher Schweda',
  handle: { label: 'cschweda', href: 'https://github.com/cschweda' },
  site: { label: 'metaincognita.com', href: 'https://metaincognita.com' },
} as const

export interface BuildInfo {
  /** `0.1.0`, or '' when the build defined none. */
  version: string
  commit: string
  /** The commit's date, `2026-11-29`. */
  date: string
}

export function buildInfo(): BuildInfo {
  return {
    version: typeof __RAILJOINER_VERSION__ === 'string' ? __RAILJOINER_VERSION__ : '',
    commit: typeof __RAILJOINER_COMMIT__ === 'string' ? __RAILJOINER_COMMIT__ : '',
    date: typeof __RAILJOINER_COMMIT_DATE__ === 'string' ? __RAILJOINER_COMMIT_DATE__ : '',
  }
}

/** The browser and its major version, from a user agent. */
export function browserOf(userAgent: string): string {
  const found = (name: string, pattern: RegExp) => {
    const match = pattern.exec(userAgent)
    return match ? `${name} ${match[1]}` : null
  }
  return (
    found('Edge', /Edg(?:e|A|iOS)?\/(\d+)/) ??
    found('Firefox', /(?:Firefox|FxiOS)\/(\d+)/) ??
    found('Chrome', /(?:Chrome|CriOS)\/(\d+)/) ??
    found('Safari', /Version\/(\d+(?:\.\d+)?).*Safari\//) ??
    'unknown browser'
  )
}

/** The system, from a user agent. */
export function platformOf(userAgent: string): string {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'iOS'
  if (/Android/.test(userAgent)) return 'Android'
  if (/Mac OS X|Macintosh/.test(userAgent)) return 'macOS'
  if (/Windows/.test(userAgent)) return 'Windows'
  if (/CrOS/.test(userAgent)) return 'ChromeOS'
  if (/Linux|X11/.test(userAgent)) return 'Linux'
  return 'unknown system'
}

export const versionLine = (build: Pick<BuildInfo, 'version'>): string =>
  build.version ? `v${build.version}` : 'version unknown'

export const buildLine = (build: Pick<BuildInfo, 'commit' | 'date'>): string =>
  !build.commit ? '' : build.date ? `${build.commit} (${build.date})` : build.commit

export interface AboutInfo extends BuildInfo {
  platform: string
  browser: string
}

export function currentAbout(): AboutInfo {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return { ...buildInfo(), platform: platformOf(userAgent), browser: browserOf(userAgent) }
}

/** What the page can say about itself beyond the build: the screen, settings and layout size. */
export interface Setup {
  screen: string
  units: string
  theme: string
  layout: string
  storage: string
}

/** The technical details as text: the same lines the About dialog and every report show. */
export function detailsText(info: AboutInfo, setup?: Setup): string {
  const build = buildLine(info)
  return [
    `Railjoiner ${versionLine(info)}`,
    ...(build ? [`Build: ${build}`] : []),
    `Platform: ${info.platform}`,
    `Browser: ${info.browser}`,
    ...(setup
      ? [
          `Screen: ${setup.screen}`,
          `Units: ${setup.units}`,
          `Theme: ${setup.theme}`,
          `Layout: ${setup.layout}`,
          `Storage: ${setup.storage}`,
        ]
      : []),
  ].join('\n')
}
