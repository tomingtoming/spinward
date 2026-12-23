import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { InstanceLod, clusterGeometry, lodTier } from './geometryLod'
import { createDistantCrown, createLandscapeCrown } from './landscapeVegetation'

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.getAttribute('position').count) / 3

test('clustering keeps the silhouette and the lights, not the triangles', () => {
  const body = new THREE.SphereGeometry(2, 48, 32), lamp = new THREE.BoxGeometry(.2, .1, .1)
  const merged = new THREE.BufferGeometry(), parts = [body, lamp].map(g => g.toNonIndexed())
  for (const name of ['position', 'uv']) merged.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(g => [...g.getAttribute(name).array]), name === 'uv' ? 2 : 3))
  const count = parts[0].getAttribute('position').count
  merged.addGroup(0, count, 0); merged.addGroup(count, 36, 1)
  const coarse = clusterGeometry(merged, .8)
  expect(triangles(coarse)).toBeLessThan(triangles(merged) / 5)
  expect(coarse.groups.map(g => g.materialIndex)).toEqual([0, 1])
  expect(coarse.groups[1].count).toBe(36)
  expect(coarse.groups[0].count + 36).toBe(coarse.getAttribute('position').count)
  coarse.computeBoundingBox()
  expect(coarse.boundingBox!.max.y).toBeGreaterThan(1.6); expect(coarse.boundingBox!.max.y).toBeLessThanOrEqual(2.0001)
  expect([...coarse.getAttribute('normal').array].every(Number.isFinite)).toBe(true)
})

test('distant crowns stay close to the full crown in extent', () => {
  const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()) }
  const full = createLandscapeCrown(), size = box(full)
  for (const [lobes, most] of [[3, 60], [1, 20]] as const) {
    const far = createDistantCrown(lobes), s = box(far)
    expect(triangles(far)).toBe(most)
    for (const axis of ['x', 'y', 'z'] as const) expect(Math.abs(s[axis] / size[axis] - 1)).toBeLessThan(.001)
  }
})

test('every instance is drawn once, in the tier for its distance', () => {
  const positions = Array.from({ length: 300 }, (_, i) => new THREE.Vector3(i * 10, 0, 0)), matrices = positions.map(p => new THREE.Matrix4().setPosition(p))
  const colors = positions.map((_, i) => new THREE.Color(i / 300, 0, 0)), material = new THREE.MeshBasicMaterial()
  const part = () => [{ geometry: new THREE.BoxGeometry(), material, matrices, colors }]
  const lod = new InstanceLod(positions, [400, 1200], [part(), part(), part()]), meshes = lod.group.children as THREE.InstancedMesh[]
  expect(meshes.map(m => m.count)).toEqual([0, 0, 300]) // Before an eye exists everything is coarse, not missing.
  for (const x of [0, 1500, 2990]) {
    const eye = new THREE.Vector3(x, 0, 0); lod.update(eye)
    expect(meshes.reduce((n, m) => n + m.count, 0)).toBe(300)
    meshes.forEach((mesh, tier) => {
      expect(mesh.visible).toBe(mesh.count > 0)
      const m = new THREE.Matrix4(), p = new THREE.Vector3(), c = new THREE.Color()
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m); p.setFromMatrixPosition(m); mesh.getColorAt(i, c)
        expect(lodTier(p.distanceTo(eye), [400, 1200])).toBe(tier); expect(c.r).toBeCloseTo(p.x / 3000, 5)
      }
    })
  }
  lod.dispose(); expect(() => new InstanceLod(positions, [400], [part()])).toThrow('two tiers')
})
