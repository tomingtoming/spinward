import contract from '../../assets/blender/cafe-pilot.json'
import type { CityBuilding } from './cityLayout'

/** The walk-in café was retired on 2026-12-24. Its lot stays in the city plan,
 * so streets and neighbours do not move, and it still anchors the arrival crossing. */
export function isRetiredCafeLot(b: CityBuilding, radius: number) {
  const target = contract.interior.building
  return radius === contract.habitat.radius && b.front?.axis === target.front.axis && b.front.side === target.front.side &&
    (['azimuth', 'axial', 'width', 'depth', 'height'] as const).every(key => Math.abs(b[key] - target[key]) < 1e-6)
}
