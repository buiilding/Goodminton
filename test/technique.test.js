import { test } from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { Tape } from '../src/record.js'
import { feeds } from '../src/feeds.js'
import { dt } from '../src/math.js'

const drills = {
  'Rear corner': { x: 1, z: 1 },
  'Front left': { x: -1, z: -1 },
  'Smash defense': { x: -1 },
}

function drill(name, { delay = 0, swing = true, split = false, sample, tape } = {}) {
  const g = create({ courtPad: true })
  for (let i = 0; i < 1700 && !g.result; i++) {
    const input = i >= delay ? { ...drills[name], moveAssist: true } : {}
    if (!i) {
      input.feed = feeds[name]
      if (split) input.action = 'split'
    }
    if (swing && g.pull === null && i * dt >= g.assist.cue) input.hit = true
    const feet = g.b.feet.map((f) => f.planted && f.p.clone())
    if (tape) tape.record(g, input)
    else step(g, input)
    g.b.feet.forEach((f, k) => {
      if (feet[k] && f.planted) assert.ok(f.p.equals(feet[k]))
      assert.ok(Math.abs(f.hip.distanceTo(f.knee) - 0.45) < 1e-7)
      assert.ok(Math.abs(f.knee.distanceTo(f.p) - 0.45) < 1e-7)
    })
    assert.ok(g.c.pose.grip.distanceTo(g.b.shoulder) <= 0.666)
    sample?.(g, i)
  }
  return g
}

test('early overhead opens during travel, loads right, then hips lead the throw', () => {
  const g = drill('Rear corner', {
    sample({ b, c, footwork, assist, release }, i) {
      if (i === 200) {
        assert.equal(b.gait, 'chassé')
        assert.ok(b.u.z > 1 && b.turn > 0.9)
        assert.ok(c.pose.center.y > b.head.y)
        assert.ok(Math.abs(assist.contact - (footwork.meet - release) * dt) < 0.006)
      }
      if (i === 775) {
        assert.ok(b.feet[1].planted && b.feet[1].p.z > b.feet[0].p.z)
        assert.ok(b.free.y > b.head.y && b.pelvis.z > b.p.z)
        assert.ok(b.turn > b.hipTurn + 0.25)
      }
      if (i === 895) assert.ok(b.hipTurn < 0.6 && b.turn > 0.85)
    },
  })
  assert.equal(g.hits[0].kind, 'Strings')
  assert.equal(g.b.technique, undefined)
})

test('front left arrives on one right heel plant with the free arm behind', () => {
  let heel, hit
  const g = drill('Front left', {
    sample({ b, event, tick }) {
      const [back, lead] = b.feet
      if (lead.planted && lead.pitch > 0.2) heel ??= tick
      if (heel && !hit) assert.ok(lead.planted)
      if (event === 'Strings') {
        hit = tick
        assert.ok(lead.p.z < back.p.z - 0.65)
        assert.ok(lead.p.x < back.p.x && lead.toe.dot(b.technique.plant) > 0.98)
        assert.ok(b.pelvis.y < 0.7 && b.free.z > b.left.z)
      }
    },
  })
  assert.equal(g.hits[0].kind, 'Strings')
  assert.ok(hit > heel && (hit - heel) * dt < 0.08)
})

test('split landing widens into a low square defense with a short block', () => {
  let split, load
  const g = drill('Smash defense', {
    split: true,
    sample({ b, c, event }, i) {
      if (b.mode === 'split' && b.air > 0) split = true
      if (b.load > 0) load = true
      if (i === 130) {
        assert.ok(b.pelvis.y < 0.73 && Math.abs(b.hipTurn) < 0.1)
        assert.ok(c.pose.grip.z < b.chest.z - 0.23)
      }
      if (event === 'Strings') {
        assert.ok(b.feet[1].p.x - b.feet[0].p.x > 0.75)
        assert.ok(b.pelvis.y < 0.77)
      }
    },
  })
  assert.ok(split && load)
  assert.equal(g.hits[0].kind, 'Strings')
  assert.ok(g.hits[0].point.y < 0.9)
})

test('late approaches still miss and preparation alone never swings', () => {
  for (const name in drills) {
    const idle = drill(name, { swing: false })
    assert.equal(idle.pull, null)
    assert.equal(idle.result, 'Miss')
    const late = drill(name, { delay: name === 'Rear corner' ? 800 : 300 })
    assert.equal(late.result, 'Miss')
  }
})

test('a changed feed selects by relative position and a reversal releases the plant', () => {
  const g = create({ courtPad: true })
  step(g, { feed: [12.3, 26, -18, 1.25] })
  assert.equal(g.b.technique.kind, 'forecourt')
  for (let i = 0; i < 345; i++) step(g, { x: -1, z: -1, moveAssist: true })
  assert.ok(g.b.technique.takeoff)
  for (let i = 0; i < 80; i++) step(g, { x: 1, z: 1 })
  assert.ok(g.b.technique.releasePlant && g.b.u.z > 0)
  const other = create({ courtPad: true })
  other.b.p.x = -1.8
  step(other, { feed: [12.3, 26, -18, 1.25] })
  assert.equal(other.b.technique, undefined)
})

test('mid-approach checkpoints reconstruct the same contacts and recovery', () => {
  for (const name in drills) {
    const tape = new Tape()
    const g = drill(name, { delay: 72, tape })
    assert.equal(g.hits[0].kind, 'Strings')
    const replay = Tape.load(tape.save(430)).replay(240)
    while (replay.next()) {}
    assert.deepEqual(replay.state.b, g.b)
    assert.deepEqual(replay.state.s, g.s)
  }
})

test('running straight through a pickup releases the plant before overextending', () => {
  const g = create({ courtPad: true })
  let reached = false
  for (let i = 0; i < 550; i++) {
    step(g, { x: -1, z: -1, feed: i ? undefined : feeds['Front left'] })
    reached ||= !!g.b.technique?.takeoff
    for (const foot of g.b.feet) assert.ok(foot.hip.distanceTo(foot.p) < 0.9)
  }
  assert.ok(reached && g.b.p.z < 1)
  assert.equal(g.pull, null)
})
