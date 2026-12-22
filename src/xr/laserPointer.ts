import * as THREE from 'three'

const DEFAULT_LENGTH = 1.8
const HIT_DOT_RADIUS = 0.004
// Above the wrist panel's group order (30).
const LASER_GROUP_ORDER = 31

export type LaserHit = {
  distance: number
  uv: THREE.Vector2
}

export class LaserPointer {
  private readonly raycaster = new THREE.Raycaster()
  private readonly line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -1)
    ]),
    // Transparent so the beam sorts with the wrist panel instead of ahead of it.
    new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true })
  )
  private readonly dot = new THREE.Mesh(
    new THREE.SphereGeometry(HIT_DOT_RADIUS, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xd9fbff, transparent: true, depthTest: false })
  )
  // The wrist panel ignores depth and draws at group order 30, so an ordinary
  // beam vanishes wherever it crosses the panel face. A controller is itself a
  // Group and resets the order to 0; this holder lifts the beam above the panel.
  private readonly holder = new THREE.Group()
  private controller: THREE.XRTargetRaySpace | null = null

  constructor() {
    this.holder.renderOrder = LASER_GROUP_ORDER
    this.holder.add(this.line, this.dot)
    this.line.visible = false
    this.dot.visible = false
  }

  setController(controller: THREE.XRTargetRaySpace | null) {
    if (this.controller === controller) {
      return
    }

    this.holder.removeFromParent()
    this.controller = controller
    controller?.add(this.holder)
  }

  update(target: THREE.Object3D | null, enabled: boolean): LaserHit | null {
    if (!enabled || this.controller === null) {
      this.line.visible = false
      this.dot.visible = false
      return null
    }

    this.line.visible = true
    const hit = this.hitTest(this.controller, target)
    this.line.scale.z = hit?.distance ?? DEFAULT_LENGTH
    this.line.material.color.set(hit === null ? 0x67e8f9 : 0xd9fbff)
    this.dot.visible = hit !== null
    if (hit !== null) this.dot.position.set(0, 0, -hit.distance)

    return hit
  }

  /** Also queried at selectstart, before the next render-loop hover update.
   * The whole panel owns its input, including disabled controls and padding. */
  hitTest(controller: THREE.XRTargetRaySpace, target: THREE.Object3D | null): LaserHit | null {
    if (!target) return null
    controller.updateWorldMatrix(true, false)
    target.updateWorldMatrix(true, false)
    this.raycaster.far = DEFAULT_LENGTH
    this.raycaster.setFromXRController(controller)
    const hit = this.raycaster.intersectObject(target, false)[0]
    return hit?.uv ? { distance: hit.distance, uv: hit.uv.clone() } : null
  }
}
