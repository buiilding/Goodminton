import { test } from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { dt, v } from '../src/math.js'
import { makePositionGuide } from '../src/position.js'

test('the zone stays fixed while the player moves through each reach band', () => {
  const g = create({ courtPad: true })
  const guide = makePositionGuide()
  assert.equal(guide(g), null)
  step(g, { feed: feeds['Rear corner'] })
  const initial = guide(g)
  assert.equal(initial.direction, 'back right')
  assert.equal(initial.status, 'far')
  assert.ok(initial.x > 1.3 && initial.z > 5.7)
  const seen = new Set()
  // Hold S+D for two thirds of a second, then coast to a stop.
  for (let i = 0; i < 530; i++) {
    step(g, i < 320 ? { x: 1, z: 1 } : {})
    const zone = guide(g)
    assert.equal(zone.x, initial.x)
    assert.equal(zone.z, initial.z)
    seen.add(zone.status)
  }
  assert.deepEqual([...seen], ['far', 'stretch', 'balanced'])
  assert.equal(guide(g).status, 'balanced')
})

test('timed center returns from the suggested stance reach the strings on all stock feeds', () => {
  for (const [name, feed] of Object.entries(feeds)) {
    const g = create({ courtPad: true })
    const guide = makePositionGuide()
    step(g, { feed })
    const zone = guide(g)
    assert.ok(zone, name)
    const h = create({ courtPad: true })
    h.b.p.set(zone.x, 0, zone.z)
    for (let i = 0; i < 100; i++) step(h)
    step(h, { feed })
    assert.equal(guide(h).status, 'balanced', name)
    while (!h.hits.length && !h.result && h.tick < 2000) {
      step(h, { hit: h.pull === null && (h.tick + 1 - h.release) * dt >= h.assist.cue })
    }
    assert.equal(h.hits[0]?.kind, 'Strings', name)
    assert.equal(guide(h), null)
  }
})

test('reading the guide leaves a manual rally unchanged, including a missed serve return', () => {
  const g = create({ opponent: true }),
    control = create({ opponent: true })
  const guide = makePositionGuide()
  let seen = false
  for (let i = 0; i < 1200; i++) {
    const input = i === 0 ? { serve: true } : {}
    step(g, input)
    step(control, input)
    const zone = guide(g)
    if (g.rally.turn === 'cpu' || g.result) assert.equal(zone, null)
    if (zone) seen = true
  }
  assert.ok(seen)
  assert.equal(g.result, 'CPU wins')
  assert.deepEqual(g.b.p, v(0, 0, 3.85))
  assert.deepEqual(g, control)
})

test('a blocked flight gives no target and the next feed gets a fresh estimate', () => {
  const g = create(),
    guide = makePositionGuide()
  step(g, { feed: [16, 1, 0, 0.9] })
  assert.equal(guide(g), null)
  step(g, { feed: feeds['Net feed'] })
  const zone = guide(g)
  assert.equal(zone.direction, 'forward')
  assert.ok(zone.z > 1 && zone.z < 1.5)
  g.s.net = true
  g.s.u.set(0, -1, -1)
  assert.equal(guide(g), null)
})
