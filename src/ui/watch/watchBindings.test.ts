import { expect, test } from 'bun:test'

import { createSettingsStore } from '../../state/settingsStore'
import {
  applyWatchAction,
  createWatchRenderSnapshot,
  isWatchActionDisabled
} from './watchBindings'

test('createWatchRenderSnapshot reflects derived watch values from the shared store', () => {
  const store = createSettingsStore(
    {
      type: 'ring',
      currentPresetId: 'elysium',
      radius: 30000,
      length: 2000,
      rpm: 60 / 348,
      simScale: 0.005,
      ballSpeedScale: 1.4,
      jetpackAcceleration: 13.5
    },
    {
      radialTolerance: 0.35
    },
    {
      enabled: true,
      mode: 'auto',
      intensity: 1.25
    }
  )

  const snapshot = createWatchRenderSnapshot(store, {
    playerMode: 'free-fly',
    platform: 'vr',
    region: 'outside',
    observerMode: 'inertial-fixed',
    trailMode: 'both',
    ballCount: 3,
    feltGravity: 9.80665,
    feltSpeed: -1,
    raining: false,
    muted: true,
    availablePlaces: new Set(['visit-park']),
    perf: { fps: 71.8, drawCalls: 210, triangles: 1800000 },
    depthMode: 'plain',
    absoluteVelocity: {
      x: 1.25,
      y: -2.5,
      z: 3.75,
      speed: 4.677071733
    }
  })

  expect(snapshot.currentPresetId).toBe('elysium')
  expect(snapshot.currentPresetName).toBe('Elysium')
  expect(snapshot.habitatType).toBe('ring')
  expect(snapshot.radius).toBe(30000)
  expect(snapshot.span).toBe(2000)
  expect(snapshot.simScale).toBeCloseTo(0.005, 6)
  expect(snapshot.wallSpeed).toBeCloseTo(snapshot.omega * snapshot.radius, 6)
  expect(snapshot.throwScale).toBeCloseTo(1.4, 6)
  expect(snapshot.jetpackAcceleration).toBeCloseTo(13.5, 6)
  expect(snapshot.reattachThreshold).toBeCloseTo(0.35, 6)
  expect(snapshot.ballCount).toBe(3)
  expect(snapshot.fps).toBeCloseTo(71.8, 6)
  expect(snapshot.drawCalls).toBe(210)
  expect(snapshot.triangles).toBe(1800000)
  expect(snapshot.depthMode).toBe('plain')
  expect(snapshot.muted).toBe(true)
  expect(isWatchActionDisabled(snapshot, 'visit-park')).toBe(false)
  expect(isWatchActionDisabled(snapshot, 'visit-courtyard')).toBe(true)
  expect(snapshot.absoluteVelocityX).toBeCloseTo(1.25, 6)
  expect(snapshot.absoluteVelocityY).toBeCloseTo(-2.5, 6)
  expect(snapshot.absoluteVelocityZ).toBeCloseTo(3.75, 6)
  expect(snapshot.absoluteSpeed).toBeCloseTo(4.677071733, 6)
})

test('applyWatchAction routes parameter and mode actions through the shared store', () => {
  const store = createSettingsStore()

  expect(applyWatchAction(store, 'rpm-fine-increment')).toBe(true)
  expect(store.habitat.rpm).toBeCloseTo(5.01, 6)

  expect(applyWatchAction(store, 'radius-coarse-increment')).toBe(true)
  expect(store.habitat.radius).toBe(30)

  expect(applyWatchAction(store, 'throw-scale-fine-increment')).toBe(true)
  expect(store.habitat.ballSpeedScale).toBeCloseTo(1.01, 6)

  expect(applyWatchAction(store, 'jetpack-acceleration-fine-increment')).toBe(true)
  expect(store.habitat.jetpackAcceleration).toBeCloseTo(20.1, 6)

  expect(applyWatchAction(store, 'reattach-threshold-fine-increment')).toBe(true)
  expect(store.reattach.radialTolerance).toBeCloseTo(0.21, 6)
  expect(store.reattach.maxNormalSpeed).toBeCloseTo(0.75, 6)
  expect(store.reattach.maxSurfaceSpeed).toBeCloseTo(1.45, 6)
})

test('wrist destinations follow the current habitat availability', () => {
  const store = createSettingsStore()
  const snapshot = createWatchRenderSnapshot(store, {
    playerMode: 'grounded',
    platform: 'vr',
    region: 'inside',
    observerMode: 'colony-fixed',
    trailMode: 'rotating',
    ballCount: 0,
    feltGravity: 0,
    feltSpeed: -1,
    raining: false,
    muted: false,
    availablePlaces: new Set(),
    perf: { fps: 0, drawCalls: 0, triangles: 0 },
    depthMode: 'log',
    absoluteVelocity: {
      x: 0,
      y: 0,
      z: 0,
      speed: 0
    }
  })

  expect(isWatchActionDisabled(snapshot, 'respawn-axis-end')).toBe(false)
  expect(isWatchActionDisabled({ ...snapshot, axisEndRespawnEnabled: false }, 'respawn-axis-end')).toBe(true)
  expect(isWatchActionDisabled({ ...snapshot, oldTownRespawnEnabled: false }, 'respawn-old-town')).toBe(true)
  expect(isWatchActionDisabled(snapshot, 'rpm-fine-increment')).toBe(false)
  expect(isWatchActionDisabled(snapshot, 'visit-courtyard')).toBe(true)
  expect(isWatchActionDisabled(snapshot, 'guide-garden')).toBe(true)
  const garden = { ...snapshot, availablePlaces: new Set(['visit-garden'] as const) }
  expect(isWatchActionDisabled(garden, 'guide-garden')).toBe(false)
  expect(isWatchActionDisabled({ ...garden, feltSpeed: 0 }, 'guide-garden')).toBe(true)
  expect(isWatchActionDisabled(snapshot, 'nav-places')).toBe(false)
  expect(isWatchActionDisabled(snapshot, 'audio-mute-toggle')).toBe(false)
})
