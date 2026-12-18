import test from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { Tape } from '../src/record.js'
import { feeds } from '../src/feeds.js'
import { dt } from '../src/math.js'
import { destination, trailTicks } from '../src/courtPad.js'

const fresh = () => create({ courtPad: true })
function play(
  x,
  y,
  { preset = 'High lift', steady = false, face = 0, after = false, delay = 0, tape = null } = {},
) {
  const g = fresh()
  const advance = (input) => (tape ? tape.record(g, input) : step(g, input))
  if (preset === 'Net feed') for (let i = 0; i < 580; i++) advance(i < 280 ? { z: -1 } : {})
  if (steady) advance({ dx: x * 150, dy: -y * 115 })
  advance({ feed: feeds[preset] })
  const cue = Math.round((g.assist.cue + delay) / dt)
  for (let i = 1; i < 2400 && !g.result; i++) {
    const swipe = !steady && i >= cue - 48 && i < cue
    const input = { face, hold: i >= cue - 144 && i < cue, release: i === cue }
    if (swipe) Object.assign(input, { dx: (x * 150) / 48, dy: (-y * 115) / 48 })
    if (after && i > cue) Object.assign(input, { dx: -40, dy: 40 })
    advance(input)
  }
  return g
}
test('the virtual pad tracks a bounded path, fades and keeps the cursor across feeds', () => {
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
        assert.ok(g.s.p.x * x > 2)
        assert.ok(y > 0 ? -g.s.p.z > 5.8 : -g.s.p.z < (preset === 'High lift' ? 1.4 : 0.9))
      }
})
test('pad supports intermediate lengths, a held aim, pace and face control', () => {
  const mid = play(0, 0, { steady: true })
  assert.ok(Math.abs(mid.s.p.x) < 0.25 && Math.abs(mid.s.p.z + 3.55) < 0.3)
  const hard = play(-1, 1),
    held = play(-1, 1, { steady: true })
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
  assert.equal(wide.b.p.x, 0)
})
test('post-release aiming leaves flight unchanged, and a recorded pad swing reproduces', () => {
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
test('sustained jitter cannot trigger a swing, even while loaded', () => {
  for (const hold of [true, false])
    for (const dx of [0.5, 1, 2, 3, 5]) {
      const g = fresh()
      step(g, { dx: 75, dy: -57.5 })
      for (let i = 0; i < 2200 && !g.result; i++) {
        step(g, { feed: i === 0, hold, dx: ((Math.floor(i / 8) % 8 < 4 ? 1 : -1) * dx) / 8 })
        assert.equal(g.assist.stroke, null)
      }
      assert.equal(g.result, 'Miss')
      assert.equal(g.pull, null)
    }
})
test('release commits immediately, locks the target and ignores inputs until recovery', () => {
  const g = fresh()
  step(g, { feed: true })
  for (let i = 0; i < 150; i++) step(g, { hold: true, dx: i >= 110 ? (i % 2 ? 2 : -2) : 0 })
  assert.equal(g.assist.phase, 'prepare')
  assert.equal(g.assist.stroke, null)
  step(g, { release: true })
  const stroke = g.assist.stroke
  assert.equal(g.assist.phase, 'swing')
  assert.equal(stroke.start, (g.tick - g.release) * dt)
  assert.equal(stroke.speed, 0)
  const target = stroke.target.clone()
  for (let i = 0; i < 145; i++) {
    step(g, { hold: true, release: i % 2 === 0, dx: 5, face: 1 })
    assert.equal(g.assist.stroke, stroke)
    assert.deepEqual(stroke.target, target)
    assert.equal(stroke.face, 0)
  }
  assert.equal(g.assist.phase, 'follow')
  for (let i = 0; i < 40; i++) step(g)
  assert.equal(g.assist.stroke, null)
  step(g, { hold: true })
  step(g, { release: true })
  assert.ok(g.assist.stroke && g.assist.stroke !== stroke)
})
test('early and late releases miss instead of waiting for the cue', () => {
  for (const delay of [-0.15, 0.15]) {
    const g = play(1, 1, { delay })
    assert.equal(g.result, 'Miss')
    assert.ok(Math.abs(g.pull - g.assist.cue - delay) < 0.025)
  }
})
test('cancelled preparation and unmatched releases do not swing', () => {
  const g = fresh()
  step(g, { feed: true, hold: true })
  step(g)
  step(g, { release: true })
  assert.equal(g.assist.stroke, null)
  assert.equal(g.pad.held, false)
})
