import { expect, test } from 'bun:test'
import * as THREE from 'three'

import { DEFAULT_DEPTH_SPLIT_METERS, readDepthRange, resolveDepthSplitMeters, writeDepthRange } from './depthSplit'

test('reads the depth range back out of a perspective projection', () => {
  const camera = new THREE.PerspectiveCamera(70, 1.5, 0.1, 9000)
  camera.updateProjectionMatrix()
  const { near, far } = readDepthRange(camera.projectionMatrix)
  expect(near).toBeCloseTo(0.1, 5)
  expect(far / 9000).toBeCloseTo(1, 3)
})

test('rewriting the range matches a camera built with that range', () => {
  const camera = new THREE.PerspectiveCamera(70, 1.5, 0.1, 9000)
  camera.updateProjectionMatrix()
  const expected = new THREE.PerspectiveCamera(70, 1.5, 294, 9000)
  expected.updateProjectionMatrix()
  writeDepthRange(camera.projectionMatrix, 294, 9000)
  camera.projectionMatrix.elements.forEach((value, index) =>
    expect(value).toBeCloseTo(expected.projectionMatrix.elements[index], 6))
})

test('split distance falls back when the URL value is missing or out of range', () => {
  expect(resolveDepthSplitMeters(null)).toBe(DEFAULT_DEPTH_SPLIT_METERS)
  expect(resolveDepthSplitMeters('5')).toBe(DEFAULT_DEPTH_SPLIT_METERS)
  expect(resolveDepthSplitMeters('abc')).toBe(DEFAULT_DEPTH_SPLIT_METERS)
  expect(resolveDepthSplitMeters('450')).toBe(450)
})
