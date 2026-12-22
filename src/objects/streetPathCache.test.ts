import { expect, test } from 'bun:test'
import { streetPathSamples, type StreetPath } from './streetPath'
import { streetPathSurfaces, streetPathSurfaceBounds, streetSurfaceEnvelope } from './streetSurfacePlan'
import { clipStreetPolygon } from './streetPolygon'

const bend = (): StreetPath => ({ id: 'bend', azimuth: .1, axial: 40, kind: 'local', width: 7, level: 0, groundHeight: 0,
  knots: [{ point: [-30, 0], tangent: [40, 0] }, { point: [20, 25], tangent: [0, 40] }] })

test('one path is planned once per radius, and an equal path plans the same', () => {
  const path = bend(), first = streetPathSurfaces(path, 3200), walk = streetPathSurfaces(path, 3200, true)
  expect(streetPathSamples(path)).toBe(streetPathSamples(path))
  expect(streetPathSurfaces(path, 3200)).toBe(first)
  expect(walk).not.toBe(first)
  expect(streetPathSurfaces(bend(), 3200)).toEqual(first as never)
  expect(streetPathSurfaceBounds(path, 3200)).toEqual(first.map(s => streetSurfaceEnvelope(s, 3200)))
  const other = streetPathSurfaces(path, 1600)
  expect(other).toEqual(streetPathSurfaces(bend(), 1600) as never)
  expect(streetPathSurfaceBounds(path, 1600)).toEqual(other.map(s => streetSurfaceEnvelope(s, 1600)))
})

test('a coarser tolerance does not reuse the default samples', () => {
  const path = bend(), fine = streetPathSamples(path).length
  expect(streetPathSamples(path, .5).length).toBeLessThan(fine)
  expect(streetPathSamples(path).length).toBe(fine)
})

test('clipping keeps an untouched polygon, cuts a crossed one and drops an outside one', () => {
  const v = (x: number, y: number) => ({ x, y, u: 0, v: 0 }), square = [v(0, 0), v(2, 0), v(2, 2), v(0, 2)]
  expect(clipStreetPolygon(square, 1, 0, 1)).toEqual(square)
  expect(Math.max(...clipStreetPolygon(square, -1, 0, 1).map(p => p.x))).toBe(1)
  expect(clipStreetPolygon(square, 1, 0, -3)).toEqual([])
  expect(clipStreetPolygon([v(0, 0), ...square], 1, 0, 1)).toEqual(square)
})
