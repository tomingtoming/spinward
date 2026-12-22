import { planCity, type CityPlan } from './cityLayout'
import { rebuildNativeDistricts, type DistrictTrafficStreet } from './nativeDistricts'
import { preserveCityPlaces } from './cityPlaces'
import { rebuildArrivalWest, rebuildArrivalCentral, isArrivalStreet } from './arrivalDistrict'
import { rebuildArrivalCore } from './arrivalCore'
import { rebuildArrivalEast } from './arrivalEast'
import { retireArrivalSeams, joinedArrivalTraffic } from './arrivalSeams'
import { connectArrivalLocalStreets } from './arrivalLocalLinks'
import { populateArrivalLocalStreets } from './arrivalInfill'
import { rebuildArrivalSouthernCorridor } from './arrivalSouthernCorridor'
import { ISLAND_THREE_TOPOLOGY, type HabitatTopology, type HabitatType } from '../sim/habitatConfig'

export type DistrictPlanInput = { radius: number; length: number; type: HabitatType; topology: HabitatTopology; maxBuildings?: number }
export type DistrictPlan = { plan: CityPlan; traffic: DistrictTrafficStreet[] }

/** The pure, deterministic half of building a colony: every street, lot and
 * entrance, with no rendering. It is the slowest step of a cold start, and the
 * step a build can run ahead of time (planCodec.ts). */
export function planDistricts({ radius, length, type, topology, maxBuildings }: DistrictPlanInput): DistrictPlan {
  const plan = planCity({ radius, length, maxBuildings, topology })
  if (type !== 'cylinder') return { plan, traffic: [] }
  const traffic = rebuildNativeDistricts(plan, radius).traffic
  preserveCityPlaces(plan, radius)
  const arrival = topology === ISLAND_THREE_TOPOLOGY ? rebuildArrivalWest(plan, radius, length) : null
  if (!arrival) return { plan, traffic }
  traffic.push(...arrival.traffic, ...rebuildArrivalCentral(plan, radius, length).flatMap(r => r.traffic))
  traffic.push(...rebuildArrivalCore(plan, radius, length)!.traffic)
  rebuildArrivalEast(plan, radius, length)
  retireArrivalSeams(plan, radius)
  connectArrivalLocalStreets(plan, radius)
  populateArrivalLocalStreets(plan, radius, maxBuildings)
  rebuildArrivalSouthernCorridor(plan, radius, length)
  return { plan, traffic: [...traffic.filter(t => !isArrivalStreet(t.path)), ...joinedArrivalTraffic(plan, radius)] }
}
