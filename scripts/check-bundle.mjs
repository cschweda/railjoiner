// Checks built JavaScript and CSS against the initial-load budget in docs/DESIGN.md.
//
// In Phase 1 nothing heavy exists yet, so this counts every script and stylesheet the build
// emits: the shell, both app screens and both catalogs. That is more than any one page load
// fetches, so passing here means every first load is inside the budget. When 3D arrives its
// chunks load on demand and must be left out of this count by name.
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

const rows = files
  .map((file) => [gzipSync(readFileSync(join(dir, file))).length, file])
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
