import { expect, test } from 'bun:test'
import { decodePlan, encodePlan } from './planCodec'
import { StreetNetwork } from './streetNetwork'
import type { StreetPath } from './streetPath'
import { samePlanInput, bakedPlanInput, loadBakedPlan } from '../worlds/bakedPlan'

const street = (id: string, vertical: boolean): StreetPath => ({ id, azimuth: 0, axial: 0, kind: 'local', width: 6, level: 0, groundHeight: 0,
  knots: [{ point: vertical ? [0, -50] : [-50, 0], tangent: vertical ? [0, 100] : [100, 0] }, { point: vertical ? [0, 50] : [50, 0], tangent: vertical ? [0, 100] : [100, 0] }] })

test('a plan keeps exact numbers, key order, mixed columns and shared identity', () => {
  const house = { id: 'a', yaw: -0, width: 1 / 3 }, root = { houses: [house, { id: 'b', yaw: undefined, width: 1e-300 }],
    place: { building: house }, mixed: [1, 'x', null, true, false, undefined, house, [], [NaN, Infinity]] }
  const back = decodePlan<typeof root>(encodePlan(root))
  expect(back).toEqual(root)
  expect(Object.is(back.houses[0].yaw, -0)).toBe(true)
  expect(back.place.building).toBe(back.houses[0])
  expect(back.mixed[6]).toBe(back.houses[0] as never)
  expect(Object.keys(back.houses[0])).toEqual(['id', 'yaw', 'width'])
  expect('yaw' in back.houses[1]).toBe(true)
})

test('a street network is rebuilt over the decoded streets', () => {
  const network = new StreetNetwork([street('ns', true), street('ew', false)], 3200), root = { network, first: network.streets[0] }
  const back = decodePlan<typeof root>(encodePlan(root))
  expect(back.network).toBeInstanceOf(StreetNetwork)
  expect(back.network.streets[0]).toBe(back.first)
  expect(back.network.nodes).toEqual(network.nodes)
  expect(back.network.edges).toEqual(network.edges)
})

test('what a plan cannot carry fails at build time, not in a headset', () => {
  expect(() => encodePlan({ f: () => 1 })).toThrow('function')
  expect(() => encodePlan({ m: new Map() })).toThrow('Map')
})

test('only the exact colony and budget use a baked plan', async () => {
  const input = bakedPlanInput(18000)
  expect(samePlanInput(input, { ...input })).toBe(true)
  for (const change of [{ radius: 3000 }, { length: 30000 }, { maxBuildings: 17000 }, { type: 'ring' as const }]) expect(samePlanInput(input, { ...input, ...change })).toBe(false)
  expect(await loadBakedPlan(input)).toBeNull() // Not a production build: plan live.
})
