import test from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { Tape } from '../src/record.js'
import { feeds } from '../src/feeds.js'
import { dt } from '../src/math.js'
import { destination, earlyLimit, slideBlocked, trailTicks } from '../src/courtPad.js'

const fresh = () => create({ courtPad: true })
function play(
  x,
  y,
  { preset = 'High lift', tap = false, face = 0, after = false, tape = null } = {},
) {
  const g = fresh()
  const advance = (input) => (tape ? tape.record(g, input) : step(g, input))
  if (preset === 'Net feed') for (let i = 0; i < 580; i++) advance(i < 280 ? { z: -1 } : {})
  if (tap) advance({ dx: x * 150, dy: -y * 115 })
  advance({ feed: feeds[preset] })
  const cue = Math.round(g.assist.cue / dt)
  for (let i = 1; i < 2400 && !g.result; i++) {
    const swipe = !tap && i >= cue && i < cue + 48
    const input = { face }
    if (swipe) Object.assign(input, { dx: (x * 150) / 48, dy: (-y * 115) / 48 })
    if (tap && i === cue) input.hit = true
    if (after && g.hits.length) Object.assign(input, { dx: -40, dy: 40 })
    advance(input)
  }
  return g
}
test('the virtual pad tracks a bounded path, fades and preserves a fresh pre-aim when feeding', () => {
  const g = fresh()
  step(g, { dx: -160, dy: 125 })
  assert.deepEqual(g.pad.cursor.toArray(), [-1, -1, 0])
  assert.ok(Math.abs(destination(g.pad.cursor).z + 0.7) < 1e-9)
  step(g, { dx: 150, dy: -115 })
  for (let i = 0; i < 8; i++) step(g)
  step(g, { dx: 150, dy: -115 })
  assert.ok(g.pad.trail.length >= 3)
  assert.deepEqual(g.pad.trail[0].p.toArray(), [0, 0, 0])
  for (let i = 0; i <= trailTicks; i++) step(g)
  assert.equal(g.pad.trail.length, 0)
  step(g, { feed: true })
  assert.deepEqual(g.pad.cursor.toArray(), [1, 1, 0])
  step(g, { centerPad: true })
  assert.deepEqual(g.pad.cursor.toArray(), [0, 0, 0])
  assert.equal(g.assist.stroke, null)
})
test('four diagonals reach the corresponding corners on high and net feeds', () => {
  for (const preset of ['High lift', 'Net feed'])
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const g = play(x, y, { preset })
        assert.equal(g.result, 'In')
        assert.equal(g.hits[0].kind, 'Strings')
        assert.deepEqual(g.pad.cursor.toArray(), [0, 0, 0])
        assert.ok(g.s.p.x * x > 2)
        assert.ok(y > 0 ? -g.s.p.z > 5.8 : -g.s.p.z < (preset === 'High lift' ? 1.4 : 0.9))
      }
})
test('pad supports intermediate lengths, a held aim, pace and face control', () => {
  const mid = play(0, 0, { tap: true })
  assert.ok(Math.abs(mid.s.p.x) < 0.25 && Math.abs(mid.s.p.z + 3.55) < 0.3)
  const hard = play(-1, 1),
    held = play(-1, 1, { tap: true })
  assert.ok(held.hits[0].angle > hard.hits[0].angle + 5)
  assert.ok(held.s.p.z < -5.8 && held.s.p.x < -2)
  assert.ok(play(-1, 1, { face: 1 }).hits[0].angle > play(-1, 1, { face: -1 }).hits[0].angle + 8)
})
test('positioning alone does not swing, and aiming cannot rescue an unreachable feed', () => {
  const g = fresh()
  step(g, { feed: true })
  step(g, { dx: 90, dy: -100 })
  for (let i = 0; i < 1600 && !g.result; i++) step(g)
  assert.equal(g.pull, null)
  assert.equal(g.result, 'Miss')
  const wide = play(1, 1, { preset: 'Rear corner' })
  assert.notEqual(wide.pull, null)
  assert.equal(wide.result, 'Miss')
  assert.deepEqual(wide.pad.cursor.toArray(), [0, 0, 0])
  assert.equal(wide.b.p.x, 0)
})
test('post-contact aiming leaves flight unchanged, and a recorded pad swing reproduces', () => {
  const tape = new Tape()
  const shot = play(1, 1, { tape }),
    again = play(1, 1, { after: true })
  assert.deepEqual(again.s.p, shot.s.p)
  assert.notDeepEqual(again.pad.cursor, shot.pad.cursor)
  const loaded = Tape.load(tape.save(shot.release))
  const replay = loaded.replay(loaded.start)
  while (replay.next()) {}
  assert.deepEqual(replay.state.s.p, shot.s.p)
  assert.deepEqual(replay.state.pad, shot.pad)
})

test('recovery centers the pad once, without moving the shot or erasing a new aim', () => {
  const g = fresh()
  step(g, { dx: 150, dy: -115 })
  step(g, { feed: true })
  const cue = Math.round(g.assist.cue / dt)
  for (let i = 1; i <= cue; i++) step(g, { hit: i === cue })
  for (let i = 0; i < 250 && !g.hits.length; i++) step(g)
  assert.equal(g.hits.length, 1)
  assert.deepEqual(g.pad.cursor.toArray(), [1, 1, 0])
  for (let i = 0; i < 250 && g.assist.stroke; i++) step(g)
  assert.deepEqual(g.pad.cursor.toArray(), [0, 0, 0])
  assert.equal(g.pad.draw.length(), 0)
  assert.equal(g.pad.trail.length, 0)
  assert.deepEqual(g.pad.mark.toArray(), [1, 1, 0])
  step(g, { dx: -75 })
  assert.deepEqual(g.pad.trail[0].p.toArray(), [0, 0, 0])
  assert.equal(g.pad.mark, null)
  for (let i = 0; i < 1400 && !g.result; i++) step(g)
  step(g, { feed: true })
  assert.deepEqual(g.pad.cursor.toArray(), [-0.5, 0, 0])
})
test('repeating a feed mid-stroke also starts at center', () => {
  const g = fresh()
  step(g, { feed: true })
  for (let i = 0; i < Math.round(g.assist.cue / dt); i++) step(g)
  step(g, { hit: true, dx: 150, dy: -115 })
  assert.ok(g.assist.stroke)
  step(g, { feed: true })
  assert.deepEqual(g.pad.cursor.toArray(), [0, 0, 0])
  assert.equal(g.pad.mark, null)
  assert.equal(g.pad.draw.length(), 0)
  assert.equal(g.pad.trail.length, 0)
})

test('jiggling into the band never moves the dot or starts a stroke', () => {
  for (const amount of [0.5, 1, 2, 3, 5]) {
    const g = fresh()
    step(g, { dx: 75, dy: -57.5 })
    step(g, { feed: true })
    for (let i = 0; i < 1600 && !g.result; i++) {
      const dx = ((Math.floor(i / 8) % 8 < 4 ? 1 : -1) * amount) / 8
      step(g, { dx })
    }
    assert.equal(g.result, 'Miss')
    assert.equal(g.pull, null)
    assert.deepEqual(g.pad.cursor.toArray(), [0.5, 0.5, 0])
    assert.equal(g.pad.trail.length, 0)
  }
})

// The contact estimate changes as the player prepares.
function advanceBeforeWindow(g, ticks) {
  for (let i = 1; i < 800; i++) {
    const opening = Math.ceil((g.assist.cue - earlyLimit(g.assist.cue)) / dt)
    if (i === opening - ticks) return
    step(g)
  }
  assert.fail('swing window did not open')
}
test('a very early slide must stop before a new slide can start', () => {
  const g = fresh()
  step(g, { feed: true })
  advanceBeforeWindow(g, 10)
  for (let i = 0; i < 15; i++) step(g, { dx: 5 })
  assert.ok(slideBlocked(g.pad))
  assert.equal(g.pad.cursor.length(), 0)
  assert.equal(g.pad.trail.length, 0)
  assert.equal(g.pull, null)
  for (let i = 0; i < 48; i++) step(g)
  assert.ok(!slideBlocked(g.pad))
  while ((g.tick - g.release) * dt < g.assist.cue) step(g)
  for (let i = 0; i < 48; i++) step(g, { dx: -150 / 48, dy: 115 / 48 })
  assert.ok(g.assist.stroke)
  for (let i = 0; i < 1600 && !g.result; i++) step(g)
  assert.equal(g.result, 'In')
  assert.ok(g.s.p.x < -2 && -g.s.p.z < 1.5)
})

test('minor trackpad drift is ignored and reversals cannot build up swing distance', () => {
  const g = fresh()
  step(g, { feed: true })
  advanceBeforeWindow(g, 1)
  step(g, { dx: 1, dy: 1 })
  assert.equal(g.pad.cursor.length(), 0)
  for (let i = 0; i < 16; i++) step(g, { dx: i % 2 ? -3 : 3 })
  assert.equal(g.assist.stroke, null)
  assert.ok(!slideBlocked(g.pad))
  step(g, { dy: -15 })
  assert.ok(g.assist.stroke)
})

test('a recording made before early-slide detection can still play a clean swipe', () => {
  const tape = new Tape()
  const shot = play(-1, 1, { tape })
  const recording = JSON.parse(tape.save(shot.release))
  const { cursor, trail, last, mark } = recording.state.pad
  recording.state.pad = { cursor, trail, last, mark, travel: 0 }
  const loaded = Tape.load(JSON.stringify(recording))
  const replay = loaded.replay(loaded.start)
  while (replay.next()) {}
  assert.deepEqual(replay.state.s.p, shot.s.p)
})

test('earlier high-lift swipes pass farther beneath the same falling cork', () => {
  function attempt(early) {
    const g = fresh()
    const control = fresh()
    for (const state of [g, control]) step(state, { feed: true })
    let first,
      peak = 0,
      follow = false
    for (let i = 1; i < 1600 && !g.result; i++) {
      if (first === undefined && i * dt >= g.assist.cue - early) first = i
      const swipe = first !== undefined && i < first + 48
      step(g, swipe ? { dx: 150 / 48, dy: -115 / 48 } : {})
      step(control)
      if (g.assist.phase === 'swing') peak = Math.max(peak, g.speed)
      if (g.assist.phase === 'follow') follow = true
      if (g.hits.length) break
    }
    return { g, control, peak, follow }
  }
  assert.equal(attempt(0).g.hits[0].kind, 'Strings')
  assert.equal(attempt(0.095).g.hits[0].kind, 'Frame')
  let previous = 0
  for (const early of [0.105, 0.15, 0.2]) {
    const { g, control, peak, follow } = attempt(early)
    assert.ok(peak > 10 && follow)
    assert.equal(g.result, 'Miss')
    assert.deepEqual(g.s.p, control.s.p)
    assert.ok(g.closest.distance > previous + 0.08)
    assert.ok(g.closest.delta.y > 0 && g.closest.time < g.assist.contact)
    assert.ok(g.closest.distance < 0.65)
    previous = g.closest.distance
  }
})

test('a missed stroke cannot re-trigger on the same shuttle', () => {
  const g = fresh()
  step(g, { feed: true })
  while ((g.tick - g.release) * dt < g.assist.cue - 0.18) step(g)
  step(g, { dx: 150, dy: -115 })
  const pull = g.pull
  assert.notEqual(pull, null)
  for (let i = 0; i < 650 && !g.result; i++) {
    step(g, { hit: true })
    assert.equal(g.pull, pull)
  }
  assert.equal(g.result, 'Miss')
})
