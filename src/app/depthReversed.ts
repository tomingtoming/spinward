import * as THREE from 'three'

// Reversed depth (near = 1, far = 0) in a 32-bit float buffer keeps plain
// depth's early-Z and a 0.1 m near plane without the far-field z-fight: float
// precision is densest near zero, exactly where 1/z has squeezed the far field.
// three applies its reversedDepthBuffer flag to its own cameras only; in WebXR
// the eye projections and the depth attachment come from the runtime, so both
// are converted here.

// Perspective depth terms live in elements 10 and 14 for symmetric and
// asymmetric (XR eye) frusta alike; the rest of the matrix is untouched.
export const readDepthRange = (projection: THREE.Matrix4) => {
  const c = projection.elements[10]
  const d = projection.elements[14]
  return { near: d / (c - 1), far: d / (c + 1) }
}

const DEPTH_COMPONENT24 = 0x81a6
const DEPTH_COMPONENT32F = 0x8cac

type ProjectionLayerInit = { depthFormat?: number }
type BindingPrototype = { createProjectionLayer: (type: string, init?: ProjectionLayerInit) => unknown }

/** Ask the XR runtime for a float depth attachment. Call once, before a
 * session starts. Returns false when WebXR Layers is not available. */
export const requestFloatXrDepth = (): boolean => {
  const binding = (globalThis as { XRWebGLBinding?: { prototype: BindingPrototype } }).XRWebGLBinding
  if (!binding) return false
  const original = binding.prototype.createProjectionLayer
  if (typeof original !== 'function') return false
  binding.prototype.createProjectionLayer = function (type, init) {
    if (init?.depthFormat === DEPTH_COMPONENT24) {
      try {
        return original.call(this, type, { ...init, depthFormat: DEPTH_COMPONENT32F })
      } catch {
        // Fall through to the format three asked for.
      }
    }
    return original.call(this, type, init)
  }
  return true
}

/** Rewrite a GL-convention perspective matrix (depth -1..1, far = 1) as a
 * reversed zero-to-one one (near = 1, far = 0), keeping the frustum shape. */
export const writeReversedDepthRange = (projection: THREE.Matrix4, near: number, far: number) => {
  const e = projection.elements
  e[10] = near / (far - near)
  e[14] = (far * near) / (far - near)
}

const isGlConvention = (projection: THREE.Matrix4) => projection.elements[10] < -0.5

const reverse = (camera: THREE.Camera) => {
  // Marks the camera as already reversed, so three does not rebuild the
  // runtime's asymmetric eye frustum from fov and aspect.
  ;(camera as unknown as { _reversedDepth: boolean })._reversedDepth = true
  if (!isGlConvention(camera.projectionMatrix)) return
  const { near, far } = readDepthRange(camera.projectionMatrix)
  writeReversedDepthRange(camera.projectionMatrix, near, far)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

/** Render one frame with reversed depth. Outside XR three handles it. */
export const renderReversedDepth = (
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
) => {
  if (!renderer.xr.isPresenting) {
    renderer.render(scene, camera)
    return
  }
  // The union frustum is derived from GL-convention eye matrices, so build it
  // first and convert all three afterwards.
  renderer.xr.cameraAutoUpdate = false
  const xrCamera = renderer.xr.getCamera()
  if (xrCamera.cameras.every((eye) => isGlConvention(eye.projectionMatrix))) renderer.xr.updateCamera(camera)
  xrCamera.cameras.forEach(reverse)
  reverse(xrCamera)
  renderer.render(scene, camera)
}

/** With near = 1 a positive polygon offset pulls towards the eye instead of
 * pushing away; three (r180) does not flip it, so flip it at the context. */
export const flipPolygonOffset = (renderer: THREE.WebGLRenderer) => {
  const gl = renderer.getContext()
  const original = gl.polygonOffset.bind(gl)
  gl.polygonOffset = (factor: number, units: number) => original(-factor, -units)
}

/** three (r180) sizes the XR target's multisampled depth renderbuffer from the
 * type of the target's depth texture, which it fixes at 24-bit. The renderer
 * hands the runtime textures to that target every frame before first setting
 * it up, so the type can still be changed to float there. */
export const useFloatXrDepthBuffer = (renderer: THREE.WebGLRenderer) => {
  type SetTextures = (target: THREE.WebGLRenderTarget, color: unknown, depth?: unknown) => void
  const host = renderer as unknown as { setRenderTargetTextures: SetTextures }
  const original = host.setRenderTargetTextures.bind(renderer)
  host.setRenderTargetTextures = (renderTarget, colorTexture, depthTexture) => {
    const depth = renderTarget.depthTexture
    if (depth && depth.type !== THREE.FloatType && depth.format === THREE.DepthFormat) depth.type = THREE.FloatType
    original(renderTarget, colorTexture, depthTexture)
  }
}
