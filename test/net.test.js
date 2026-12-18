import { test } from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { netTop } from '../src/flight.js'
import { dt } from '../src/math.js'
import { Tape } from '../src/record.js'

// Walk into position with the same controls as the browser, then feed.
// Measure the actual swept contact, net crossing and final ground point.
function drill({
  walk = 280,
  side = 0,
  feed = feeds['Net feed'],
  angle = 0,
  speed = 200,
  duration = 0.2,
  offset = 0,
  tape,
} = {}) {
  const g = create({ assisted: true })
  const advance = (input) => (tape ? tape.record(g, input) : step(g, input))
  for (let tick = 0; tick < walk + 300; tick++) advance(tick < walk ? { x: side, z: -1 } : {})
  const startPosition = g.b.p.clone()
  const radians = (angle * Math.PI) / 180
  let start, clearance
  for (let i = 0; i < 2000 && !g.result; i++) {
    if (i && start == null && i >= Math.round((g.assist.cue + offset) / dt)) start = i
    const d = start != null && (i - start) * dt < duration ? speed * dt : 0
    const prev = g.s?.p.clone()
    advance({ feed: i === 0 && feed, dx: d * Math.sin(radians), dy: -d * Math.cos(radians) })
    if (prev?.z > 0 && g.s.p.z <= 0) {
      const crossing = prev.lerp(g.s.p, prev.z / (prev.z - g.s.p.z))
      clearance = crossing.y - netTop(crossing.x)
    }
    assert.ok(g.c.pose.grip.distanceTo(g.b.shoulder) < 0.671)
  }
  assert.deepEqual(g.b.p, startPosition)
  return { g, x: g.s.p.x, depth: -g.s.p.z, clearance }
}
function tight(shot) {
  assert.equal(shot.g.result, 'In')
  assert.equal(shot.g.hits.length, 1)
  assert.equal(shot.g.hits[0].kind, 'Strings')
  assert.equal(shot.g.s.net, false)
  assert.ok(shot.depth > 0 && shot.depth < 1)
  assert.ok(shot.clearance > 0.02 && shot.clearance < 0.2)
}
test('soft straight and diagonal net touches stay tight over a range of stances', () => {
  for (const walk of [240, 265, 280, 295, 310]) {
    const straight = drill({ walk })
    tight(straight)
    assert.ok(Math.abs(straight.x) < 0.05)
    for (const angle of [-45, 45]) {
      const cross = drill({ walk, angle })
      tight(cross)
      assert.ok(cross.x * Math.sign(angle) > 2)
    }
  }
})
test('a precise diagonal reaches either singles line and a wider gesture can go out', () => {
  for (const sign of [-1, 1]) {
    const line = drill({ angle: sign * 53 })
    tight(line)
    assert.ok(line.x * sign > 2.54)
    assert.equal(drill({ angle: sign * 56 }).g.result, 'Out')
  }
})
test('wide cross-court touch from either side travels across the entire forecourt', () => {
  for (const sign of [-1, 1]) {
    const shot = drill({
      walk: 335,
      side: sign * 0.5,
      feed: [12, 21, sign * 18, 1.25],
      angle: -sign * 70,
    })
    tight(shot)
    assert.ok(shot.g.hits[0].point.x * sign > 1)
    assert.ok(shot.x * sign < -2.4)
  }
})
test('the same stroke scales from touch through push to a short fast flick', () => {
  for (const angle of [-45, 0, 45]) {
    const soft = drill({ angle })
    const push = drill({ angle, speed: 700 })
    const flick = drill({ angle, speed: 1600, duration: 0.048 })
    assert.ok(soft.depth < push.depth && push.depth < flick.depth)
    assert.ok(flick.depth > 6.1)
    assert.equal(flick.g.result, 'In')
    assert.equal(flick.g.hits.length, 1)
  }
})
test('soft contact allows small timing changes and still requires a swipe and footwork', () => {
  for (const offset of [-0.08, 0, 0.04]) tight(drill({ angle: 45, offset }))
  assert.equal(drill({ speed: 0 }).g.result, 'Miss')
  assert.equal(drill({ walk: 0 }).g.result, 'Miss')
  assert.equal(drill({ offset: 0.34 }).g.result, 'Miss')
})
test('recorded net flick reproduces when playback resumes mid-stroke', () => {
  const tape = new Tape()
  const { g } = drill({ tape, speed: 1600, angle: -45 })
  const replay = Tape.load(tape.save(g.release)).replay(g.hits[0].tick - 1)
  assert.ok(replay.state.assist.stroke)
  while (replay.next()) {}
  assert.deepEqual(replay.state.hits, g.hits)
  assert.deepEqual(replay.state.s, g.s)
})
