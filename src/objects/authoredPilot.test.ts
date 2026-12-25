import { expect, test } from 'bun:test'
import * as THREE from 'three'
import contract from '../../assets/blender/lobby-pilot.json'
import { pilotDistance, pilotPoint, matchesAuthoredPilot, selectPilotLod, LOBBY_PILOT } from './authoredPilot'
import { createBuildingInterior, interiorPartBuilding } from './buildingInteriors'
import type { CityBuilding } from './cityLayout'

const radius = contract.habitat.radius
const building = contract.interior.building as CityBuilding
const interior = createBuildingInterior(building, 'passage')

test('authored pilot only replaces its original lot and dimensions', () => {
  expect(matchesAuthoredPilot(interior, radius, LOBBY_PILOT)).toBe(true)
  expect(contract.interior.parts).toEqual(interior.parts)
  for (const key of ['azimuth', 'axial', 'width', 'depth', 'height'] as const) {
    expect(matchesAuthoredPilot(createBuildingInterior({ ...building, [key]: building[key] + 0.01 }, 'passage'), radius, LOBBY_PILOT)).toBe(false)
  }
  expect(matchesAuthoredPilot(interior, 1600, LOBBY_PILOT)).toBe(false)
  expect(matchesAuthoredPilot(createBuildingInterior(building, 'court'), radius, LOBBY_PILOT)).toBe(false)
})

test('pilot distance includes the roof, wraps azimuth, and measures beyond the envelope', () => {
  expect(pilotDistance(interior, radius, building.azimuth, building.axial, building.height)).toBe(0)
  expect(pilotDistance(interior, radius, building.azimuth + Math.PI * 2, building.axial, 2)).toBe(0)
  expect(pilotDistance(interior, radius, building.azimuth, building.axial, building.height + 130)).toBeCloseTo(130)
  expect(pilotDistance(interior, radius, building.azimuth, building.axial - building.depth / 2 - 130, 2)).toBeCloseTo(130)
})

test('curved GLB coordinates agree with existing collision centres for every front direction', () => {
  for (const axis of ['axial', 'tangent'] as const) for (const side of [-1, 1] as const) {
    const sample = createBuildingInterior({ ...building, front: { axis, side } }, 'passage')
    for (const part of sample.parts) {
      const box = interiorPartBuilding(sample, part, radius)
      const expected = new THREE.Vector3(Math.cos(box.azimuth) * (radius - part.y), box.axial, Math.sin(box.azimuth) * (radius - part.y))
      expect(pilotPoint(sample, radius, new THREE.Vector3(part.x, part.y, part.z)).distanceTo(expected)).toBeLessThan(1e-9)
    }
  }
})

test('LOD selection is stable across approach/retreat and includes altitude', () => {
  expect(selectPilotLod(24, 2)).toBe(0)
  expect(selectPilotLod(29, 0)).toBe(0)
  expect(selectPilotLod(31, 0)).toBe(1)
  expect(selectPilotLod(26, 1)).toBe(1)
  expect(selectPilotLod(121, 1)).toBe(1)
  expect(selectPilotLod(145, 1)).toBe(2)
  expect(selectPilotLod(121, 2)).toBe(2)
  expect(selectPilotLod(119, 2)).toBe(1)
  expect(selectPilotLod(pilotDistance(interior, radius, building.azimuth, building.axial, building.height + 10))).toBe(0)
  expect(selectPilotLod(pilotDistance(interior, radius, building.azimuth, building.axial, building.height + 200))).toBe(2)
})
