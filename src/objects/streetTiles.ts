import * as THREE from 'three'
import type { StreetSurfaceGeometryInput } from './streetSurfaceGeometry'

/** Beyond one radius the ground shell's baked city layer has fully replaced
 * real streets (cylinder.ts, uCityFade), and from the ground anything further
 * is hidden or sub-pixel sparkle. */
export const streetTileRange = (radius: number) => radius * 1.25
/** From the air nothing hides the grid, and it reads as fine lines well past
 * the ground range, so the range grows with altitude. */
const RANGE_PER_ALTITUDE = 1.5
const TILE_AXIAL_METERS = 2000, TILE_ARC_METERS = 3400
const TAU = Math.PI * 2

export type StreetTileLayer<S extends StreetSurfaceGeometryInput = StreetSurfaceGeometryInput> = {
  name: string; material: THREE.Material; renderOrder: number; surfaces: readonly S[]
  /** Drawn colony-wide: main roads stay legible from the axis. */
  everywhere?: boolean
  build(surfaces: readonly S[]): THREE.BufferGeometry | null
}
type Tile = {
  layer: StreetTileLayer; surfaces: StreetSurfaceGeometryInput[]
  azimuth: number; halfArc: number; low: number; high: number
  mesh: THREE.Mesh | null; empty: boolean
}

/** Shortest straight line from a point in the bore to a patch of the floor. */
export function distanceToFloorPatch(point: { x: number; y: number; z: number }, radius: number, patch: Pick<Tile, 'azimuth' | 'halfArc' | 'low' | 'high'>) {
  const offset = Math.atan2(point.z, point.x) - patch.azimuth
  const away = Math.max(0, Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset))) - patch.halfArc)
  const r = Math.hypot(point.x, point.z), axial = Math.max(0, patch.low - point.y, point.y - patch.high)
  return Math.sqrt(Math.max(0, r * r + radius * radius - 2 * r * radius * Math.cos(away)) + axial * axial)
}

/** Street ribbons cut into floor tiles. Only tiles near the eye own geometry;
 * the rest of the colony costs neither load time nor vertices. */
export class StreetTiles {
  readonly group = new THREE.Group()
  private tiles: Tile[] = []
  private radius = 0
  private range = Infinity
  private readonly last = new THREE.Vector3()
  private fresh = true

  /** An infinite range draws everything: a world with no baked far city. */
  set(layers: readonly StreetTileLayer[], radius: number, range: number) {
    this.clear()
    this.radius = radius; this.range = range; this.fresh = true
    const columns = Math.max(1, Math.ceil(TAU * radius / TILE_ARC_METERS)), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
    for (const layer of layers) {
      const bins = new Map<string, Tile>()
      for (const surface of layer.surfaces) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
        for (const p of surface.polygon) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y) }
        if (!(x1 >= x0)) continue
        const centre = surface.source.azimuth + (x0 + x1) / (2 * radius), low = surface.source.axial + y0, high = surface.source.axial + y1
        // A layer that is always drawn gains nothing from more draw calls.
        const column = layer.everywhere ? 0 : Math.floor((((centre % TAU) + TAU) % TAU) / TAU * columns) % columns
        const row = layer.everywhere ? 0 : Math.floor((low + high) / 2 / TILE_AXIAL_METERS)
        let tile = bins.get(`${column}:${row}`)
        if (!tile) {
          tile = { layer, surfaces: [], azimuth: wrap((column + .5) * TAU / columns), halfArc: 0, low, high, mesh: null, empty: false }
          bins.set(`${column}:${row}`, tile); this.tiles.push(tile)
        }
        tile.surfaces.push(surface)
        // A long piece keeps its tile alive for its whole true extent.
        tile.halfArc = Math.min(Math.PI, Math.max(tile.halfArc, Math.abs(wrap(centre - tile.azimuth)) + (x1 - x0) / (2 * radius)))
        tile.low = Math.min(tile.low, low); tile.high = Math.max(tile.high, high)
      }
    }
  }

  /** `eye` in the colony's rotating frame. Walking builds at most one tile per
   * frame, ahead of need; a first frame or a teleport fills the ground range at
   * once and the wider view from altitude over the following frames. */
  update(eye: THREE.Vector3) {
    if (!this.tiles.length) return
    const jumped = this.fresh || this.last.distanceTo(eye) > this.range * .1
    if (!jumped && this.last.distanceTo(eye) < 1 && !this.pending) return
    this.fresh = false; this.last.copy(eye); this.pending = false
    let next: Tile | null = null, nearest = Infinity
    const reach = this.range + RANGE_PER_ALTITUDE * Math.max(0, this.radius - Math.hypot(eye.x, eye.z))
    for (const tile of this.tiles) {
      if (tile.empty) continue
      const distance = this.range === Infinity || tile.layer.everywhere ? 0 : distanceToFloorPatch(eye, this.radius, tile), visible = distance < reach
      if (tile.mesh) {
        tile.mesh.visible = visible
        if (distance > reach * 1.5) this.drop(tile)
      } else if (distance < reach * 1.15) {
        if (jumped && distance < this.range) this.build(tile)
        else { this.pending = true; if (distance < nearest) { nearest = distance; next = tile } }
      }
    }
    if (next) { this.build(next); next.mesh && ((next.mesh as THREE.Mesh).visible = nearest < reach) }
  }
  private pending = false

  private build(tile: Tile) {
    const geometry = tile.layer.build(tile.surfaces)
    if (!geometry) { tile.empty = true; return }
    const mesh = new THREE.Mesh(geometry, tile.layer.material)
    mesh.name = tile.layer.name; mesh.renderOrder = tile.layer.renderOrder; mesh.userData.surfaces = tile.surfaces.length
    tile.mesh = mesh; this.group.add(mesh)
  }
  private drop(tile: Tile) {
    if (!tile.mesh) return
    tile.mesh.removeFromParent(); tile.mesh.geometry.dispose(); tile.mesh = null
  }
  clear() { for (const tile of this.tiles) this.drop(tile); this.tiles = [] }
}
