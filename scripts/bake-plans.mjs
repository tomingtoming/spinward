// Runs the default colony's street and lot planning at build time, once per
// device budget, so a headset downloads the answer instead of deriving it.
// Output is generated on every build and never committed: it always matches
// the planner in the same tree. `node scripts/bake-plans.mjs`
import { buildSync } from 'esbuild'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { isDeepStrictEqual } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url)), output = join(root, 'src/worlds/generated/plans')
const bundle = join(tmpdir(), `spinward-bake-${process.pid}.mjs`)
buildSync({
  stdin: { resolveDir: root, loader: 'ts', contents: `
    export { planDistricts } from './src/objects/districtPlan'
    export { encodePlan, decodePlan } from './src/objects/planCodec'
    export { bakedPlanInput, BAKED_BUDGETS } from './src/worlds/bakedPlan'` },
  bundle: true, platform: 'node', format: 'esm', outfile: bundle, define: { 'import.meta.env': '{}' }, logLevel: 'error'
})
try {
  const { planDistricts, encodePlan, decodePlan, bakedPlanInput, BAKED_BUDGETS } = await import(pathToFileURL(bundle).href)
  rmSync(output, { recursive: true, force: true }); mkdirSync(output, { recursive: true })
  for (const budget of BAKED_BUDGETS) {
    const start = performance.now(), plan = planDistricts(bakedPlanInput(budget)), bytes = encodePlan(plan)
    const back = decodePlan(bytes)
    if (!isDeepStrictEqual(back.plan.buildings, plan.plan.buildings) || !isDeepStrictEqual(back.traffic, plan.traffic)) throw Error(`Plan ${budget} does not survive the codec`)
    const packed = gzipSync(bytes, { level: 9 })
    writeFileSync(join(output, `izma-${budget}.plan`), packed)
    console.log(`baked izma-${budget}.plan ${(packed.length / 1e6).toFixed(1)} MB in ${((performance.now() - start) / 1000).toFixed(1)} s`)
  }
} finally { rmSync(bundle, { force: true }) }
