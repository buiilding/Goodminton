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
