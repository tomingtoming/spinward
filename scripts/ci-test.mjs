// CI entry for `bun test`.
//
// The authored-colony payloads (public/landscapes/izma/data-*.json, about
// 1.5 GB) are deliberately kept out of Git and restored from the server
// snapshot (docs/development-handoff.md). A clean clone therefore cannot run
// the tests that decode them. With the payloads present this runs everything;
// without them it runs every other test file and names what it left out, so
// CI reports on the code it can actually see instead of failing forever.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { Glob } from 'bun'

const root = new URL('..', import.meta.url).pathname
const manifest = readFileSync(`${root}src/worlds/generated/izmaColonyRuntime.json`, 'utf8')
const parts = [...new Set(manifest.match(/\/landscapes\/izma\/[A-Za-z0-9._-]+/g) ?? [])]
const missing = parts.filter((part) => !existsSync(`${root}public${part}`))

// Slow shared runners need more than the 5 s default for the city planners.
const args = ['test', '--timeout', '20000']

if (missing.length > 0) {
  const needsPayloads = (file) =>
    file.endsWith('src/worlds/colonyRuntime.test.ts') ||
    /colony-source['"]/.test(readFileSync(`${root}${file}`, 'utf8')) ||
    file.endsWith('qa/neighborhood-life/colony-source.test.ts')
  const files = [...new Glob('**/*.test.{ts,tsx,js,mjs}').scanSync({ cwd: root })]
    .filter((file) => !file.includes('node_modules/') && !file.startsWith('dist/'))
    .sort()
  const skipped = files.filter(needsPayloads)
  console.log(`Authored-colony payloads absent (${missing.length} of ${parts.length} parts).`)
  console.log(`Leaving out ${skipped.length} test files that decode them:`)
  for (const file of skipped) console.log(`  ${file}`)
  args.push(...files.filter((file) => !needsPayloads(file)).map((file) => `./${file}`))
}

const result = spawnSync('bun', args, { cwd: root, stdio: 'inherit' })
process.exit(result.status ?? 1)
