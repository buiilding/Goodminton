import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { makeChaseCamera, makeShoulderCamera } from '../src/camera.js'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { dt, v } from '../src/math.js'

test('shoulder view holds a fixed court angle and mirrors the player while paused', () => {
  const g = create({ courtPad: true })
  const cam = new PerspectiveCamera(60, 1.6, 0.03, 80)
  const update = makeShoulderCamera()
  const ui = { playerRight: false, tracking: false }
  update(cam, g, ui)
  const rotation = cam.quaternion.clone()
  const chestX = () => g.b.p.clone().add(v(0, 1.4, 0)).project(cam).x
  assert.ok(chestX() < -0.4 && chestX() > -0.6)
  for (let i = 0; i < 400; i++) {
    step(g, i ? { x: 1 } : { feed: feeds['Rear corner'] })
    if (g.tick % 8 === 0) update(cam, g, ui)
  }
  assert.ok(rotation.equals(cam.quaternion))
  assert.ok(cam.position.x > g.b.p.x)
  const fixed = cam.matrixWorld.clone()
  ui.playerRight = true
  update(cam, g, ui)
  assert.ok(chestX() > 0.35 && chestX() < 0.7)
  ui.tracking = true
  update(cam, g, ui)
  assert.ok(cam.rotation.x > 0.2)
  ui.playerRight = ui.tracking = false
  update(cam, g, ui)
  assert.ok(fixed.equals(cam.matrixWorld))
  assert.equal(g.tick, 400)
})

test('shoulder tracking keeps incoming practice feeds in frame without zooming', () => {
  for (const playerRight of [false, true]) {
    for (const [name, feed] of Object.entries(feeds)) {
      const g = create({ courtPad: true })
      const cam = new PerspectiveCamera(60, 1.6, 0.03, 80)
      const update = makeShoulderCamera()
      const ui = { playerRight, tracking: true }
      update(cam, g, ui)
      const fov = cam.fov
      for (let i = 0; !g.result && i < 1500; i++) {
        step(g, i ? {} : { feed })
        if (g.tick % 8) continue
        if (g.s.p.z > g.b.p.z + 0.3) break
        const yaw = cam.rotation.y
        update(cam, g, ui)
        const p = g.s.p.clone().project(cam)
        assert.ok(Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.84 && Math.abs(p.z) < 1, name)
        assert.ok(Math.abs(cam.rotation.y - yaw) <= 3.5 * 8 * dt + 1e-9)
        assert.equal(cam.fov, fov)
      }
    }
  }
})

function setup(params = { courtPad: true }) {
  const g = create(params)
  const cam = new PerspectiveCamera(60, 1.6, 0.03, 80)
  const update = makeChaseCamera()
  update(cam, g, 'Shuttle Cam')
  return { g, cam, update }
}

test('the shuttle and feet fit in the view during practice, even on an overhead miss', () => {
  for (const [name, feed] of [
    ...Object.entries(feeds),
    ['overhead miss', feeds['Rear corner']],
    ['central miss', [39, 48, 0, 1.25]],
  ]) {
    const { g, cam, update } = setup()
    if (name.endsWith('miss')) {
      g.b.p.z = 1.2
      update(cam, g, 'Shuttle Cam', true)
    }
    for (let i = 0; i < 1500 && !g.result; i++) {
      step(g, i ? {} : { feed })
      if (g.tick % 8) continue
      update(cam, g, 'Shuttle Cam')
      const p = g.s.p.clone().project(cam),
        feet = g.b.p.clone().project(cam)
      assert.ok(Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.84 && Math.abs(p.z) < 1, name)
      assert.ok(Math.abs(feet.x) < 0.7 && Math.abs(feet.y) < 0.74, name)
      assert.ok(Math.abs(cam.rotation.y) <= (82 * Math.PI) / 180)
      assert.equal(cam.rotation.z, 0)
    }
  }
})
test('a reachable stroke holds the orbit steady before contact, then follows the return', () => {
  const { g, cam, update } = setup()
  const control = create({ courtPad: true })
  let locked,
    after,
    samples = 0
  for (let i = 0; i < 1060; i++) {
    const t = (g.tick + 1 - g.release) * dt
    const input =
      i === 0
        ? { feed: true }
        : g.pull === null && t >= g.assist.cue
          ? { hit: true, dx: 150, dy: -115 }
          : {}
    step(g, input)
    step(control, input)
    if (g.tick % 8) continue
    update(cam, g, 'Shuttle Cam')
    const remaining = g.assist.stroke?.intercept - t
    if (remaining < 0.18 && remaining > 0.025) {
      locked ??= cam.matrixWorld.clone()
      assert.ok(locked.equals(cam.matrixWorld))
      samples++
    }
    if (g.hits.length) after = cam.matrixWorld.clone()
  }
  assert.ok(samples >= 8)
  assert.ok(after && !after.equals(locked))
  assert.deepEqual(g, control)
})
test('player view maintains its angle and switching views while paused leaves the court unchanged', () => {
  const { g, cam, update } = setup()
  const pose = cam.matrixWorld.clone()
  for (let i = 0; i < 400; i++) {
    step(g, i === 0 ? { feed: feeds['Rear corner'] } : {})
    update(cam, g, 'Player Cam')
  }
  const fixed = cam.matrixWorld.clone()
  update(cam, g, 'Shuttle Cam')
  assert.ok(!fixed.equals(cam.matrixWorld))
  assert.ok(!pose.equals(cam.matrixWorld))
  const paused = cam.matrixWorld.clone()
  update(cam, g, 'Shuttle Cam')
  assert.ok(paused.equals(cam.matrixWorld))
  update(cam, g, 'Player Cam')
  assert.ok(fixed.equals(cam.matrixWorld))
  assert.equal(g.tick, 400)
})

test('a normal lift turns the lens up while keeping player scale and a fixed field of view', () => {
  const { g, cam, update } = setup()
  const radius = cam.position.distanceTo(g.b.p)
  const fov = cam.fov
  let highestPitch = cam.rotation.x
  for (let i = 0; i < 800; i++) {
    step(g, i ? {} : { feed: true })
    if (g.tick % 8) continue
    update(cam, g, 'Shuttle Cam')
    assert.equal(cam.fov, fov)
    assert.ok(Math.abs(cam.position.distanceTo(g.b.p) - radius) < 0.01)
    const feet = g.b.p.clone().project(cam)
    const head = g.b.p.clone().add(v(0, 1.8, 0)).project(cam)
    const fraction = (head.y - feet.y) / 2
    assert.ok(fraction > 0.31 && fraction < 0.34)
    assert.ok(Math.abs(feet.x) < 0.08 && Math.abs(feet.y + 0.56) < 0.01)
    highestPitch = Math.max(highestPitch, cam.rotation.x)
  }
  assert.ok(highestPitch > 0.09)
})

test('wide lifts turn toward either sideline and line up the shuttle above the player', () => {
  for (const side of [-1, 1]) {
    const { g, cam, update } = setup()
    for (let i = 0; i < 480; i++) {
      step(g, i ? {} : { feed: [39, 48, side * 12, 1.25] })
      if (g.tick % 8) continue
      const yaw = cam.rotation.y
      update(cam, g, 'Shuttle Cam')
      assert.ok(Math.abs(cam.rotation.y - yaw) <= 2.7 * 8 * dt + 1e-9)
    }
    assert.ok(-side * cam.rotation.y > Math.PI / 3)
    const shuttle = g.s.p.clone().project(cam)
    const player = g.b.p.clone().project(cam)
    assert.ok(Math.abs(shuttle.x - player.x) < 0.12)
    assert.ok(shuttle.y > player.y)
  }
})

test('overrunning a shot keeps the shuttle in frame while the player moves toward the net', () => {
  for (const feed of Object.values(feeds)) {
    const { g, cam, update } = setup()
    for (let i = 0; !g.result && i < 1400; i++) {
      step(g, { z: i < 600 ? -1 : 0, feed: i ? undefined : feed })
      if (g.tick % 8) continue
      update(cam, g, 'Shuttle Cam')
      const p = g.s.p.clone().project(cam)
      assert.ok(Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.84 && Math.abs(p.z) < 1)
      assert.ok(Math.abs(g.b.p.clone().project(cam).y) < 0.74)
    }
  }
})
