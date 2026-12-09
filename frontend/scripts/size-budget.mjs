// Fails the build if the initial JS exceeds the gzip budget.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 170
const dir = 'dist/assets'
const html = readFileSync('dist/index.html', 'utf8')
// The service worker and its workbox runtime load after the page, never as initial JS.
const isServiceWorker = (file) => file === 'sw.js' || /^workbox-.*\.js$/.test(file)
let total = 0
for (const file of readdirSync(dir)) {
  if (!file.endsWith('.js') || isServiceWorker(file) || !html.includes(file)) continue
  const kb = gzipSync(readFileSync(join(dir, file))).length / 1024
  total += kb
  console.log(`${file}: ${kb.toFixed(1)} kB gzip`)
}
console.log(`Initial JS: ${total.toFixed(1)} kB gzip (budget ${BUDGET_KB} kB)`)
if (total > BUDGET_KB) process.exit(1)
