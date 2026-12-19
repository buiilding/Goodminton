import { test } from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { dt } from '../src/math.js'
import { Tape } from '../src/record.js'
import { feeds } from '../src/feeds.js'

const rearLeft = [39, 48, -12, 1.25]
const diagonal = { x: -1, z: 1, moveAssist: true }
const start = () => create({ courtPad: true })

test('holding the matching diagonal brakes to a balanced stance and still needs a swing', () => {
  const g = start()
  step(g, { feed: rearLeft, ...diagonal })
  const goal = g.footwork.goal.clone()
  assert.ok(goal.x < -2 && goal.z > 5.8)
  let peak = 0
  while (!g.result && g.tick < 1300) {
    const previous = g.b.u.clone()
    step(g, diagonal)
    peak = Math.max(peak, g.b.u.length())
    assert.ok(g.b.u.distanceTo(previous) <= 15.5 * dt + 1e-8)
    if (g.tick > 600) {
      assert.ok(g.b.p.distanceTo(goal) < 0.015)
      assert.equal(g.b.u.length(), 0)
    }
  }
  assert.ok(peak > 4)
  assert.equal(g.pull, null)
  assert.equal(g.result, 'Miss')
})

test('idle, incorrect and disabled controls keep normal manual movement', () => {
  for (const input of [{}, { x: 1 }, { z: -1 }, { x: 1, z: -1 }]) {
    const manual = start()
    const enabled = start()
    for (let i = 0; i < 300; i++) {
      const cmd = i ? input : { ...input, feed: rearLeft }
      step(manual, cmd)
      step(enabled, { ...cmd, moveAssist: true })
    }
    assert.deepEqual(enabled.b, manual.b)
    assert.ok(!enabled.footwork?.goal)
  }
  const manual = start()
  for (let i = 0; i < 640; i++) step(manual, { x: -1, z: 1, feed: i ? undefined : rearLeft })
  assert.ok(manual.b.p.z > 7 && manual.b.u.length() > 4)
})

test('releasing or changing keys cancels assistance and leaves real braking distance', () => {
  for (const change of [{}, { ...diagonal, moveAssist: false }, { x: 1, moveAssist: true }]) {
    const g = start()
    step(g, { feed: rearLeft, ...diagonal })
    for (let i = 0; i < 120; i++) step(g, diagonal)
    const x = g.b.p.x
    step(g, change)
    assert.ok(!g.footwork?.goal)
    assert.ok(g.b.u.x < 0)
    for (let i = 0; i < 200; i++) step(g, change)
    if (change.x === 1) assert.ok(g.b.u.x > 0)
    else if (change.x === -1) assert.ok(g.b.u.length() > 4)
    else {
      assert.ok(g.b.p.x < x && g.b.p.x > -1)
      assert.equal(g.b.u.length(), 0)
    }
  }
})

test('a timed return works on both diagonals and replays from a mid-run checkpoint', () => {
  for (const side of [-1, 1]) {
    const g = start()
    const tape = new Tape()
    const input = { ...diagonal, x: side }
    for (let i = 0; i < 1000; i++) {
      const hit = g.pull === null && (g.tick + 1 - g.release) * dt >= g.assist.cue
      tape.record(g, i ? { ...input, hit } : { ...input, feed: [39, 48, side * 12, 1.25] })
    }
    assert.equal(g.hits.length, 1)
    assert.equal(g.hits[0].kind, 'Strings')
    assert.equal(g.b.u.length(), 0)
    const replay = Tape.load(tape.save(480)).replay(480)
    while (replay.next()) {}
    assert.deepEqual(replay.state.b, g.b)
    assert.deepEqual(replay.state.s, g.s)
    step(g, { x: -side, z: -1, moveAssist: true })
    assert.ok(g.b.u.z < 0)
  }
})

test('late movement cannot outrun the body limits or rescue a missed lift', () => {
  const g = start()
  step(g, { feed: feeds['Rear corner'] })
  while (g.tick < 800) step(g)
  while (!g.result && g.tick < 1300) {
    step(g, { x: 1, z: 1, moveAssist: true, hit: g.tick === 804 })
    assert.ok(g.b.u.length() <= 5.15)
  }
  assert.equal(g.result, 'Miss')
})

test('a CPU return enables steering after the serve and a jump preserves momentum', () => {
  const g = create({ courtPad: true, opponent: true })
  g.b.p.set(1.4, 0, 2.3)
  step(g, { serve: true })
  while (g.rally.shots === 0 && g.tick < 400) {
    assert.ok(!g.footwork?.goal)
    step(g)
  }
  step(g, diagonal)
  assert.ok(g.footwork.goal)
  for (let i = 0; i < 80; i++) step(g, diagonal)
  step(g, { ...diagonal, action: 'jump' })
  const velocity = g.b.u.clone()
  for (let i = 0; i < 150; i++) {
    step(g, diagonal)
    assert.deepEqual(g.b.u, velocity)
  }
})

test('a sideways step can settle for a drive and forward movement can brake for a net pickup', () => {
  for (const [feed, direction] of [
    [feeds['Flat drive'], { x: 1 }],
    [feeds['Net feed'], { z: -1 }],
  ]) {
    const g = start()
    step(g, { feed, ...direction, moveAssist: true })
    const goal = g.footwork.goal
    assert.ok(goal)
    while (!g.result && g.tick < 800) {
      const hit = g.pull === null && (g.tick + 1 - g.release) * dt >= g.assist.cue
      step(g, { ...direction, moveAssist: true, hit })
    }
    assert.equal(g.hits[0]?.kind, 'Strings')
    assert.ok(g.b.p.distanceTo(goal) < 0.03)
    assert.equal(g.b.u.length(), 0)
  }
})

const headings = ['W', 'WD', 'D', 'SD', 'S', 'SA', 'A', 'WA']
const held = (keys) => ({
  x: Number(keys.includes('D')) - Number(keys.includes('A')),
  z: Number(keys.includes('S')) - Number(keys.includes('W')),
  moveAssist: true,
})

test('all eight directions and both neighboring inputs bring the player to the same stance', () => {
  for (const [i, heading] of headings.entries()) {
    const { x, z } = held(heading)
    let expected
    for (const offset of [0, -1, 1]) {
      const keys = headings[(i + offset + 8) % 8]
      const input = held(keys)
      const g = start()
      g.b.p.set(-x * 1.35, 0, 4 - z * 1.35)
      step(g, { feed: true })
      for (let j = 0; j < 96; j++) step(g)
      for (let j = 0; j < 460; j++) step(g, input)
      const label = heading + ' via ' + keys
      assert.ok(g.footwork?.goal, label)
      expected ??= g.footwork.goal.clone()
      assert.ok(g.b.p.distanceTo(expected) < 0.015, label)
      assert.ok(Math.hypot(g.b.p.x, g.b.p.z - 4) < 0.4, label)
      assert.equal(g.b.u.length(), 0, label)
      assert.equal(g.pull, null, label)
    }
  }
})

test('reading the opening serve by its landing circle brakes instead of running through it', () => {
  for (const keys of ['S', 'D', 'SD']) {
    const g = create({ courtPad: true, opponent: true })
    step(g, { serve: true })
    while (!g.rally.shots && g.tick < 400) step(g)
    for (let i = 0; i < 96; i++) step(g)
    const input = held(keys)
    const base = g.b.p.clone()
    while (!g.result && !g.hits.length && g.tick < 1100) {
      const hit = g.pull === null && (g.tick + 1 - g.release) * dt >= g.assist.cue
      step(g, { ...input, hit })
      assert.ok(g.b.p.distanceTo(base) < 0.25, keys)
    }
    assert.equal(g.hits[0]?.kind, 'Strings', keys)
  }
})

test('a held direction can acquire a stance after an initially rejected turn', () => {
  const g = start()
  for (let i = 0; i < 168; i++) step(g, held('D'))
  const input = held('SD')
  step(g, { ...input, feed: true })
  assert.equal(g.footwork.goal, null)
  for (let i = 0; i < 500; i++) step(g, input)
  assert.ok(g.footwork.goal)
  assert.ok(g.b.p.distanceTo(g.footwork.goal) < 0.02)
  assert.equal(g.b.u.length(), 0)
})
