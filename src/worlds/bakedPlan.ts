import { HABITAT_PRESETS } from '../presets/presets'
import { ISLAND_THREE_TOPOLOGY } from '../sim/habitatConfig'
import type { DistrictPlan, DistrictPlanInput } from '../objects/districtPlan'
import { decodePlan } from '../objects/planCodec'

/** The building budgets of quality.ts, one plan each. */
export const BAKED_BUDGETS = [16000, 18000, 64000] as const

export function bakedPlanInput(maxBuildings: number): DistrictPlanInput {
  const { type, real } = HABITAT_PRESETS.find(p => p.id === 'izma')!
  return { radius: real.radius_m, length: real.length_m!, type, topology: ISLAND_THREE_TOPOLOGY, maxBuildings }
}
export type BakedPlan = { input: DistrictPlanInput; decode: () => DistrictPlan }

/** Null whenever a baked plan is unavailable; the caller then plans live. */
export async function loadBakedPlan(wanted: DistrictPlanInput): Promise<BakedPlan | null> {
  if (!import.meta.env.PROD || typeof DecompressionStream === 'undefined') return null
  const input = BAKED_BUDGETS.map(bakedPlanInput).find(input => samePlanInput(input, wanted))
  const urls = import.meta.glob('./generated/plans/*.plan', { query: '?url', import: 'default', eager: true }) as Record<string, string>
  const url = input && urls[`./generated/plans/izma-${input.maxBuildings}.plan`]
  if (!url) return null
  try {
    const response = await fetch(url)
    if (!response.ok || !response.body) throw Error(`${response.status}`)
    const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    return { input, decode: () => decodePlan<DistrictPlan>(bytes) }
  } catch (error) {
    console.warn('Baked city plan unavailable; planning on this device', error)
    return null
  }
}

export const samePlanInput = (a: DistrictPlanInput, b: DistrictPlanInput) => a.radius === b.radius && a.length === b.length &&
  a.type === b.type && a.topology === b.topology && a.maxBuildings === b.maxBuildings
