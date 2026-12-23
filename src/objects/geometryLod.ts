import * as THREE from 'three'

/** A coarse copy for distant instances: vertices of material group 0 collapse
 * onto a grid of `cell` metres and faces that vanish are dropped. Vertices with
 * different palette UVs never merge, so colours stay in place. Other groups
 * (a car's lights) are kept exactly. */
export function clusterGeometry(source: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const position = source.getAttribute('position'), uv = source.getAttribute('uv'), index = source.index
  const total = index?.count ?? position.count, at = (i: number) => index ? index.getX(i) : i
  const groups = source.groups.length ? source.groups : [{ start: 0, count: total, materialIndex: 0 }]
  const out = new THREE.BufferGeometry(), points: number[] = [], uvs: number[] = []
  for (const group of groups) {
    const start = points.length / 3, end = Math.min(total, group.start + group.count)
    if ((group.materialIndex ?? 0) !== 0) {
      for (let i = group.start; i < end; i++) { const v = at(i); points.push(position.getX(v), position.getY(v), position.getZ(v)); if (uv) uvs.push(uv.getX(v), uv.getY(v)) }
    } else {
      const clusters = new Map<string, { x: number; y: number; z: number; n: number; u: number; v: number }>()
      const cluster = (i: number) => {
        const v = at(i), x = position.getX(v), y = position.getY(v), z = position.getZ(v), s = uv?.getX(v) ?? 0, t = uv?.getY(v) ?? 0
        const key = `${Math.round(x / cell)}:${Math.round(y / cell)}:${Math.round(z / cell)}`
        return { key, colour: `${Math.round(s * 64)}:${Math.round(t * 64)}`, x, y, z, s, t }
      }
      const faces: { keys: [string, string, string]; uv: [number, number][] }[] = [], seen = new Set<string>()
      for (let i = group.start; i + 2 < end; i += 3) {
        const corners = [cluster(i), cluster(i + 1), cluster(i + 2)]
        for (const c of corners) {
          const own = clusters.get(c.key)
          if (own) { own.x += c.x; own.y += c.y; own.z += c.z; own.n++ } else clusters.set(c.key, { x: c.x, y: c.y, z: c.z, n: 1, u: c.s, v: c.t })
        }
        const keys = corners.map(c => c.key) as [string, string, string]
        if (keys[0] === keys[1] || keys[1] === keys[2] || keys[0] === keys[2]) continue
        const name = `${[...keys].sort().join('|')}@${corners[0].colour}`
        if (seen.has(name)) continue
        seen.add(name); faces.push({ keys, uv: corners.map(c => [c.s, c.t]) as [number, number][] })
      }
      for (const face of faces) face.keys.forEach((key, k) => { const c = clusters.get(key)!; points.push(c.x / c.n, c.y / c.n, c.z / c.n); if (uv) uvs.push(...face.uv[k]) })
    }
    out.addGroup(start, points.length / 3 - start, group.materialIndex ?? 0)
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  out.computeVertexNormals(); out.computeBoundingSphere()
  return out
}

/** Which tier an instance at `distance` belongs to; tiers are ascending. */
export const lodTier = (distance: number, limits: readonly number[]) => {
  let tier = 0
  while (tier < limits.length && distance >= limits[tier]) tier++
  return tier
}

export type LodPart = { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: readonly THREE.Matrix4[]; colors?: readonly THREE.Color[] }

/** Static instances redistributed between shape tiers as the eye moves. Every
 * instance stays in exactly one tier, so nothing disappears with distance. */
export class InstanceLod {
  readonly group = new THREE.Group()
  private readonly last = new THREE.Vector3(Infinity, 0, 0)
  private readonly tiers: { part: LodPart; mesh: THREE.InstancedMesh }[][]
  constructor(private readonly positions: readonly THREE.Vector3[], private readonly limits: readonly number[], tiers: readonly (readonly LodPart[])[], private readonly step = 10) {
    if (tiers.length !== limits.length + 1) throw Error('Each LOD limit separates two tiers')
    this.tiers = tiers.map(parts => parts.map(part => {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, Math.max(1, positions.length))
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false
      if (part.colors) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, positions.length) * 3), 3)
      this.group.add(mesh); return { part, mesh }
    }))
    this.assign(() => tiers.length - 1)
  }
  update(eye: THREE.Vector3) {
    if (this.last.distanceTo(eye) < this.step) return
    this.last.copy(eye)
    this.assign(i => lodTier(this.positions[i].distanceTo(eye), this.limits))
  }
  private assign(tierOf: (i: number) => number) {
    const members: number[][] = this.tiers.map(() => [])
    for (let i = 0; i < this.positions.length; i++) members[tierOf(i)].push(i)
    this.tiers.forEach((parts, tier) => parts.forEach(({ part, mesh }) => {
      members[tier].forEach((i, slot) => { mesh.setMatrixAt(slot, part.matrices[i]); if (part.colors) mesh.setColorAt(slot, part.colors[i]) })
      mesh.count = members[tier].length; mesh.visible = mesh.count > 0
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }))
  }
  dispose() {
    this.group.removeFromParent()
    for (const { part, mesh } of this.tiers.flat()) { mesh.dispose(); part.geometry.dispose() }
  }
}
