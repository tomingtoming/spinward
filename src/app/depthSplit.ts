import * as THREE from 'three'

// Depth partitioning for the plain (non-logarithmic) depth buffer.
//
// A 24-bit plain depth buffer with a 0.1m near plane resolves roughly
// d^2 / 1.7e6 metres at distance d: about 5cm at 300m but 25m at the far side
// of the colony, where buildings then z-fight with the ground they stand on.
// Logarithmic depth fixes that but writes gl_FragDepth, which disables early-Z
// on tile GPUs. Drawing the frame as two depth slices keeps early-Z and gives
// each slice a full buffer: far slice [split, far] first, depth cleared, then
// the near slice [near, split] over it.
//
// Slices are cut by the camera planes, so objects need no layer assignment;
// one that straddles the split is drawn in both and clipped by each.

// The far slice starts slightly inside the split so the two never leave a
// crack; the near slice simply overdraws the shared band.
const SLICE_OVERLAP = 0.98

export const DEFAULT_DEPTH_SPLIT_METERS = 300

export const resolveDepthSplitMeters = (urlValue: string | null): number => {
  const value = Number(urlValue)
  return urlValue !== null && Number.isFinite(value) && value >= 20 && value <= 2000
    ? value
    : DEFAULT_DEPTH_SPLIT_METERS
}

// Perspective depth terms live in elements 10 and 14 for symmetric and
// asymmetric (XR eye) frusta alike; the rest of the matrix is untouched.
export const readDepthRange = (projection: THREE.Matrix4) => {
  const c = projection.elements[10]
  const d = projection.elements[14]
  return { near: d / (c - 1), far: d / (c + 1) }
}

export const writeDepthRange = (projection: THREE.Matrix4, near: number, far: number) => {
  projection.elements[10] = -(far + near) / (far - near)
  projection.elements[14] = (-2 * far * near) / (far - near)
}

type Slice = 'far' | 'near'

const sliceRange = (slice: Slice, near: number, far: number, split: number) =>
  slice === 'far'
    ? { near: Math.max(near, split * SLICE_OVERLAP), far }
    : { near, far: Math.min(far, split) }

const saved = [new THREE.Matrix4(), new THREE.Matrix4()]

// How the two slices share the depth buffer. 'clear' wipes depth between
// them; 'range' gives each half of the buffer through glDepthRange and never
// clears mid-frame (a mid-frame clear can cost a tile GPU a store/load);
// 'twice' draws the unsplit frame twice, a diagnostic for submission cost.
export type DepthSplitStrategy = 'clear' | 'range' | 'twice'

export const resolveDepthSplitStrategy = (urlValue: string | null): DepthSplitStrategy =>
  urlValue === 'range' || urlValue === 'twice' ? urlValue : 'clear'

export const renderDepthSplit = (
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  splitMeters: number,
  strategy: DepthSplitStrategy = 'clear'
) => {
  // In XR the eye projections come from the runtime each frame; changing
  // camera.near would instead renegotiate the session's depth range a frame
  // late, so the eye matrices are patched directly and restored afterwards.
  const eyes: THREE.PerspectiveCamera[] = renderer.xr.isPresenting
    ? (renderer.xr.getCamera().cameras as THREE.PerspectiveCamera[])
    : [camera]
  if (eyes.length === 0 || eyes.length > saved.length) {
    renderer.render(scene, camera)
    return
  }
  eyes.forEach((eye, index) => saved[index].copy(eye.projectionMatrix))
  const { near, far } = readDepthRange(saved[0])
  if (!(far > splitMeters * 1.5 && splitMeters > near * 10)) {
    renderer.render(scene, camera)
    return
  }

  const applySlice = (slice: Slice) => {
    const range = sliceRange(slice, near, far, splitMeters)
    eyes.forEach((eye, index) => {
      eye.projectionMatrix.copy(saved[index])
      writeDepthRange(eye.projectionMatrix, range.near, range.far)
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    })
  }

  const autoClearColor = renderer.autoClearColor
  const autoClearDepth = renderer.autoClearDepth
  const autoClearStencil = renderer.autoClearStencil
  const matrixWorldAutoUpdate = scene.matrixWorldAutoUpdate
  const gl = renderer.getContext()
  try {
    if (strategy !== 'twice') applySlice('far')
    if (strategy === 'range') gl.depthRange(0.5, 1)
    renderer.render(scene, camera)
    // Keep the far slice's colour; a fresh depth buffer for the near slice
    // unless the slices already own separate halves of it.
    renderer.autoClearColor = false
    if (strategy !== 'clear') {
      renderer.autoClearDepth = false
      renderer.autoClearStencil = false
    }
    scene.matrixWorldAutoUpdate = false
    if (strategy !== 'twice') applySlice('near')
    if (strategy === 'range') gl.depthRange(0, 0.5)
    renderer.render(scene, camera)
  } finally {
    if (strategy === 'range') gl.depthRange(0, 1)
    renderer.autoClearColor = autoClearColor
    renderer.autoClearDepth = autoClearDepth
    renderer.autoClearStencil = autoClearStencil
    scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate
    eyes.forEach((eye, index) => {
      eye.projectionMatrix.copy(saved[index])
      eye.projectionMatrixInverse.copy(saved[index]).invert()
    })
  }
}
