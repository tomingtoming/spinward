import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { initRapier } from './rapierContext'
import { applyWorldLengthUnit } from './rapierBoundary'
import { createRotatingCylinderBody, type ExpresswayWallConfig } from './rotatingCylinder'
import { createUnitsContext, periodToOmega } from '../units/units'

const expressway: ExpresswayWallConfig = { axial: 300, deckHeight: 18, deckWidth: 14, rampWidth: 6, collectorSpan: .05,
  ramps: [0, 1, 2].map(i => ({ azimuthStart: i * Math.PI * 2 / 3, azimuthSpan: .12 })) }

type Launch = { azimuth: number; axial: number; altitude: number; drift: [number, number, number]; radius?: number }
/** Roll or drop balls in the turning colony; positions come back in its own frame, in metres. */
const run = async (stream: boolean, R: number, launches: Launch[], steps: number, dt = 1 / 60) => {
  const rapier = await initRapier(), scale = R > 1000 ? .02 : 1, units = createUnitsContext(scale), omega = R > 1000 ? periodToOmega(113.5) : Math.sqrt(9.8 / R)
  const world = new rapier.World({ x: 0, y: 0, z: 0 })
  applyWorldLengthUnit(world, scale)
  world.maxCcdSubsteps = 4 // As in main.ts; one substep can stall a fast ball for a frame.
  const wall = createRotatingCylinderBody(rapier, world, { radius: R, length: R > 1000 ? 40000 : 60, units, expressway: R > 1000 ? expressway : null })
  wall.setAngularVelocity(omega)
  const all = wall.colliderCount()
  const bodies = launches.map(l => {
    const size = l.radius ?? .5, r = R - size - l.altitude, c = Math.cos(l.azimuth), s = Math.sin(l.azimuth), [up, along, axial] = l.drift
    // drift = [inward, spinward, axial] metres per second relative to the floor.
    const v = omega * r - along
    const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(r * c * scale, l.axial * scale, r * s * scale)
      .setLinvel((-up * c + v * s) * scale, axial * scale, (-up * s - v * c) * scale).setCcdEnabled(true))
    world.createCollider(rapier.ColliderDesc.ball(size * scale).setFriction(1).setRestitution(.4), body)
    return body
  })
  world.timestep = dt
  const path: THREE.Vector3[][] = []
  let most = 0
  for (let i = 0; i < steps; i++) {
    if (stream) wall.streamAroundDynamicBodies()
    most = Math.max(most, wall.colliderCount())
    world.step()
    const q = wall.body.rotation(), back = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert()
    path.push(bodies.map(b => { const t = b.translation(); return new THREE.Vector3(t.x, t.y, t.z).applyQuaternion(back).divideScalar(scale) }))
  }
  world.free()
  return { path, all, most }
}

const compare = async (R: number, launches: Launch[], steps: number, dt?: number) => {
  const full = await run(false, R, launches, steps, dt), near = await run(true, R, launches, steps, dt)
  return { full, near }
}

// Paths are not compared point by point. CCD and seam contacts amplify any
// change: on the complete floor, adding one far-away ball already moves the
// others by up to metres. What must hold is that they land when they should,
// never sink, and roll at the same speed.
test('bodies land and roll the same as on the complete floor', async () => {
  let seed = 7
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const launches: Launch[] = Array.from({ length: 24 }, (_, i) => ({ azimuth: random() * 6.2 - 3.1, axial: random() * 30000 - 15000,
    altitude: i % 4 === 0 ? 0 : 2 + random() * 18, drift: [random() * 4 - 2, random() * 50 - 25, random() * 10 - 5] }))
  const { full, near } = await compare(3200, launches, 600), altitude = (p: THREE.Vector3) => 3200 - Math.hypot(p.x, p.z)
  launches.forEach((_, k) => {
    const landing = (path: THREE.Vector3[][]) => path.findIndex(row => altitude(row[k]) <= 1)
    expect(landing(near.path)).toBeGreaterThanOrEqual(0)
    expect(Math.abs(landing(near.path) - landing(full.path))).toBeLessThanOrEqual(1)
    for (const row of near.path) expect(altitude(row[k])).toBeGreaterThan(.3)
  })
  const speed = (path: THREE.Vector3[][]) => launches.reduce((n, _, k) => n + path[599][k].distanceTo(path[539][k]), 0) / launches.length
  expect(Math.abs(speed(near.path) / speed(full.path) - 1)).toBeLessThan(.25)
}, 60000)

test('the floor ring always stays; its extras follow whatever moves', async () => {
  const rapier = await initRapier(), world = new rapier.World({ x: 0, y: 0, z: 0 }), units = createUnitsContext(.02)
  applyWorldLengthUnit(world, .02)
  const wall = createRotatingCylinderBody(rapier, world, { radius: 3200, length: 40000, units, expressway }), all = wall.colliderCount()
  const com = () => { const c = wall.body.worldCom(); return Math.hypot(c.x, c.z) }, before = com()
  const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic()), place = (azimuth: number, axial: number) => {
    body.setTranslation({ x: Math.cos(azimuth) * 3199 * .02, y: axial * .02, z: Math.sin(azimuth) * 3199 * .02 }, true); wall.streamAroundDynamicBodies(); return wall.colliderCount()
  }
  const street = place(0, 5000)
  expect(all).toBeGreaterThan(3000)
  expect(street).toBeGreaterThan(628); expect(street).toBeLessThan(650)
  expect(place(1, 300)).toBeGreaterThan(street) // Under the expressway its deck and kerbs join in.
  expect(place(0, 5000)).toBe(street)
  expect(com()).toBeLessThan(before + 1e-5) // Contact velocity depends on this staying on the spin axis.
  world.free()
})

test('the raised expressway catches a body that arrives over it', async () => {
  const { near } = await compare(3200, [
    { azimuth: 1, axial: 300, altitude: 22, drift: [0, 0, 0] },
    { azimuth: 1, axial: 0, altitude: 0, drift: [0, 0, 0] }
  ], 500)
  const [deck, street] = near.path.at(-1)!
  expect(3200 - Math.hypot(deck.x, deck.z)).toBeGreaterThan(17.5)
  expect(3200 - Math.hypot(street.x, street.z)).toBeLessThan(2)
}, 60000)

test('a fast body on slow frames never outruns its floor', async () => {
  const { near } = await compare(3200, [{ azimuth: 3.1, axial: 50, altitude: 1, drift: [0, 170, 40] }], 300, 1 / 15)
  for (const [p] of near.path) expect(3200 - Math.hypot(p.x, p.z)).toBeGreaterThan(-.2)
}, 60000)

test('a small habitat keeps enough floor', async () => {
  const { near } = await compare(18, [{ azimuth: 0, axial: 0, altitude: 2, drift: [1, 4, 1] }], 600)
  for (const [p] of near.path) expect(18 - Math.hypot(p.x, p.z)).toBeGreaterThan(0)
}, 60000)
