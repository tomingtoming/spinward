import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildStreetSurfaceGeometry, type StreetSurfaceGeometryInput } from './streetSurfaceGeometry'
import { StreetTiles, distanceToFloorPatch, streetTileRange } from './streetTiles'

const R = 3200, v = (x: number, y: number) => ({ x, y, u: 0, v: 0 })
const piece = (azimuth: number, axial: number, length = 40): StreetSurfaceGeometryInput => ({ source: { azimuth, axial }, lift: .2,
  polygon: [v(-3, -length / 2), v(3, -length / 2), v(3, length / 2), v(-3, length / 2)] })
const eye = (azimuth: number, axial: number, altitude = 2) => new THREE.Vector3(Math.cos(azimuth) * (R - altitude), axial, Math.sin(azimuth) * (R - altitude))
const layer = (surfaces: StreetSurfaceGeometryInput[]) => ({ name: 'street', material: new THREE.MeshBasicMaterial(), renderOrder: 1, surfaces,
  build: (s: readonly StreetSurfaceGeometryInput[]) => buildStreetSurfaceGeometry(s, R, 4) })
const triangles = (tiles: StreetTiles, visible = false) => tiles.group.children.reduce((n, m) => n + (!visible || m.visible ? (m as THREE.Mesh).geometry.index!.count / 3 : 0), 0)
const city = () => { const all = []; for (let a = -Math.PI; a < Math.PI; a += .1) for (let y = -19500; y < 20000; y += 500) all.push(piece(a, y)); return all }

test('an infinite range draws every piece exactly once', () => {
  const tiles = new StreetTiles(), all = city()
  tiles.set([layer(all)], R, Infinity); tiles.update(eye(0, 0))
  expect(triangles(tiles, true)).toBe(buildStreetSurfaceGeometry(all, R, 4)!.index!.count / 3)
})

test('the first frame covers everything in range and little beyond it', () => {
  const tiles = new StreetTiles(), all = city(), range = streetTileRange(R), at = eye(3.1, 700)
  tiles.set([layer(all)], R, range); tiles.update(at)
  const near = all.filter(s => at.distanceTo(eye(s.source.azimuth, s.source.axial, 0)) < range - 30)
  const drawn = new Set(tiles.group.children.filter(m => m.visible).map(m => m.uuid))
  expect(drawn.size).toBeGreaterThan(0)
  expect(triangles(tiles, true)).toBeGreaterThanOrEqual(near.length * 2)
  expect(triangles(tiles)).toBeLessThan(all.length * 2 * .4)
  // Each nearby piece really is under a visible mesh.
  const boxes = tiles.group.children.filter(m => m.visible).map(m => (m as THREE.Mesh).geometry.boundingBox!.clone().expandByScalar(1))
  for (const s of near) expect(boxes.some(b => b.containsPoint(eye(s.source.azimuth, s.source.axial, .2)))).toBe(true)
})

test('walking the whole colony never leaves a gap and lets go of what is behind', () => {
  const tiles = new StreetTiles(), all = city(), range = streetTileRange(R)
  tiles.set([layer(all)], R, range); tiles.update(eye(0, -15000))
  let most = 0
  for (let y = -15000; y <= 15000; y += 25) {
    const before = tiles.group.children.length, at = eye(0, y)
    tiles.update(at)
    expect(tiles.group.children.length - before).toBeLessThanOrEqual(1)
    most = Math.max(most, triangles(tiles))
    for (const dy of [-3900, 0, 3900]) {
      const spot = Math.max(-19500, Math.min(19500, Math.round((y + dy) / 500) * 500))
      if (at.distanceTo(eye(0, spot, 0)) > range - 50) continue
      expect(tiles.group.children.some(m => m.visible && (m as THREE.Mesh).geometry.boundingBox!.min.y <= spot && (m as THREE.Mesh).geometry.boundingBox!.max.y >= spot)).toBe(true)
    }
  }
  expect(most).toBeLessThan(all.length * 2 * .5)
  tiles.clear(); expect(tiles.group.children.length).toBe(0)
})

test('main roads stay everywhere and altitude widens the rest', () => {
  const tiles = new StreetTiles(), all = city(), full = buildStreetSurfaceGeometry(all, R, 4)!.index!.count / 3, settle = (at: THREE.Vector3) => {
    for (let i = 0; i < 200; i++) tiles.update(at)
    return triangles(tiles, true)
  }
  tiles.set([{ ...layer(all), everywhere: true }], R, streetTileRange(R)); expect(settle(eye(0, 0))).toBe(full)
  tiles.set([layer(all)], R, streetTileRange(R))
  const ground = settle(eye(0, 0)), air = settle(eye(0, 0, 3000))
  expect(air).toBeGreaterThan(ground * 1.5)
  expect(settle(eye(0, 0))).toBe(ground)
})

test('distance is measured through the bore and across the seam', () => {
  const patch = { azimuth: Math.PI, halfArc: .1, low: -100, high: 100 }
  expect(distanceToFloorPatch(eye(-Math.PI + .05, 0, 0), R, patch)).toBeCloseTo(0, 3)
  expect(distanceToFloorPatch(eye(0, 0, 0), R, { ...patch, halfArc: 0 })).toBeCloseTo(2 * R, 3)
  expect(distanceToFloorPatch({ x: 0, y: 400, z: 0 }, R, patch)).toBeCloseTo(Math.hypot(R, 300), 3)
})
