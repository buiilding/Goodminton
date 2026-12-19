import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { makeChaseCamera } from '../src/camera.js'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { dt } from '../src/math.js'

function setup(params = { courtPad: true }) {
  const g = create(params)
  const cam = new PerspectiveCamera(60, 1.6, 0.03, 80)
  const update = makeChaseCamera()
  update(cam, g, 'Shuttle Cam')
  return { g, cam, update }
}

test('the shuttle and feet fit in the view during practice, even on an overhead miss', () => {
  for (const [name, feed] of [...Object.entries(feeds), ['overhead miss', feeds['Rear corner']]]) {
    const { g, cam, update } = setup()
    if (name === 'overhead miss') {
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
      assert.ok(Math.abs(cam.rotation.y) <= (40 * Math.PI) / 180)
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
