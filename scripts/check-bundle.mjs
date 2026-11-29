// Checks built JavaScript and CSS against the initial-load budget in docs/DESIGN.md.
//
// This counts every script and stylesheet the build emits except the 3D view, the photo
// renderer and the premade layout files: the shell, every
// app screen, the catalogs and the premade layouts. That is more than any one page load
// fetches, so passing here means every first load is inside the budget.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 400
const dir = 'apps/web/.output/public/_nuxt'

let files
try {
  files = readdirSync(dir).filter((f) => /\.(js|css)$/.test(f))
} catch {
  console.error(`${dir} not found. Run pnpm build first.`)
  process.exit(1)
}

// The 3D view is fetched on demand the first time it is opened, and the photo renderer (a
// path tracer) the first time a photo is asked for, so neither is part of any first load.
// Their chunks are told apart by what they contain, and it is an error for any page's HTML
// to ask for one up front.
const sizes = files.map((file) => {
  const bytes = readFileSync(join(dir, file))
  return {
    file,
    size: gzipSync(bytes).length,
    // A premade layout is its own file, fetched when that layout is chosen in the library.
    // Each one's id starts "premade-"; the library's index of thumbnails does not, and counts.
    lazy:
      bytes.includes('WebGLRenderer') ||
      bytes.includes('MeshBVH') ||
      bytes.includes('`premade-') ||
      bytes.includes('"premade-'),
  }
})
const lazy = sizes.filter((f) => f.lazy)
const html = readdirSync('apps/web/.output/public', { recursive: true })
  .filter((f) => String(f).endsWith('.html'))
  .map((f) => readFileSync(join('apps/web/.output/public', String(f)), 'utf8'))
for (const { file } of lazy) {
  if (html.some((page) => page.includes(file))) {
    console.error(`${file} is meant to load on demand but a page loads it up front.`)
    process.exit(1)
  }
}
const lazyTotal = lazy.reduce((sum, f) => sum + f.size, 0) / 1024
console.log(
  `${lazyTotal.toFixed(1).padStart(7)} KB  3D view and photo renderer, loaded on demand (not counted)`,
)

const rows = sizes
  .filter((f) => !f.lazy)
  .map((f) => [f.size, f.file])
  .sort((a, b) => b[0] - a[0])
const total = rows.reduce((sum, [size]) => sum + size, 0) / 1024

for (const [size, file] of rows.slice(0, 8)) {
  console.log(`${(size / 1024).toFixed(1).padStart(7)} KB  ${file}`)
}
if (rows.length > 8) console.log(`           ... and ${rows.length - 8} smaller files`)
console.log(
  `${total.toFixed(1).padStart(7)} KB  total JavaScript and CSS, gzip (budget ${BUDGET_KB} KB)`,
)

if (total > BUDGET_KB) {
  console.error(`Over budget by ${(total - BUDGET_KB).toFixed(1)} KB.`)
  process.exit(1)
}
