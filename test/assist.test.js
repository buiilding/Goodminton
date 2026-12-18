import test from 'node:test'
import assert from 'node:assert/strict'
import { create, step, FixedClock } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { Tape } from '../src/record.js'

const start = () => create({ assisted: true })
function drill({
  feed = true,
  face = 0,
  begin = 632,
  dx = -2.5,
  dy = -2.5,
  move,
  tape,
  fps = 60,
} = {}) {
  const g = start(),
    clock = new FixedClock()
  for (let frame = 0; frame < 4 * fps; frame++) {
    clock.advance(1 / fps, () => {
      const i = g.tick
      const input = { face, ...move?.(i) }
      if (!i) input.feed = feed
      if (i >= begin && i < begin + 48) Object.assign(input, { dx, dy })
      if (tape) tape.record(g, input)
      else step(g, input)
    })
  }
  return g
}
test('same diagonal and timing support a soft drop, deep return and two face angles', () => {
  const soft = drill({ dx: -0.4, dy: -0.4 }),
    deep = drill(),
    closed = drill({ face: -1 }),
    open = drill({ face: 1 })
  for (const g of [soft, deep, closed, open]) {
    assert.equal(g.result, 'In')
    assert.equal(g.hits.length, 1)
    assert.equal(g.hits[0].kind, 'Strings')
    assert.ok(g.s.p.x < -0.7)
  }
  assert.ok(soft.s.p.z > -2 && deep.s.p.z < -5)
  assert.ok(deep.hits[0].exit > soft.hits[0].exit * 2)
  assert.ok(closed.hits[0].angle < -3 && open.hits[0].angle > deep.hits[0].angle + 9)
  const right = drill({ dx: 2.5 })
  assert.equal(right.result, 'In')
  assert.ok(right.s.p.x > 1.5)
})
test('preparation alone never returns any stock feed from base or moves the player', () => {
  for (const feed of Object.values(feeds)) {
    const g = drill({ feed, begin: Infinity })
    assert.equal(g.result, 'Miss')
    assert.equal(g.pull, null)
    assert.deepEqual(g.b.p.toArray(), [0, 0, 3.85])
  }
})
test('contact timing changes pitch and a sufficiently early or late swing misses', () => {
  const early = drill({ begin: 616 }),
    late = drill({ begin: 656 })
  assert.ok(early.hits[0].angle + 3 < late.hits[0].angle)
  for (const begin of [520, 750]) assert.equal(drill({ begin }).result, 'Miss')
})
test('rear corner requires footwork, short reach can clip the rim', () => {
  const feed = feeds['Rear corner']
  assert.equal(drill({ feed, begin: 848 }).result, 'Miss')
  const moved = drill({
    feed,
    begin: 848,
    dx: 0,
    dy: -3.5,
    move: (i) => (i < 300 ? { x: 1, z: 1 } : {}),
  })
  assert.equal(moved.result, 'In')
  const stretched = drill({ begin: 633, dx: 0, dy: -3.5, move: (i) => (i < 140 ? { x: -1 } : {}) })
  assert.equal(stretched.hits[0]?.kind, 'Frame')
})
test('a downward draw adjusts preparation, then a reversal starts a bounded swing', () => {
  const g = start()
  for (let i = 0; i < 600; i++) step(g, { feed: i === 0 })
  const base = g.c.pose.center.clone()
  for (let i = 0; i < 25; i++) step(g, { dx: 2, dy: 2 })
  assert.equal(g.assist.phase, 'prepare')
  assert.ok(g.c.pose.center.distanceTo(base) > 0.01)
  for (let i = 0; i < 110; i++) {
    step(g, i < 40 ? { dx: -1e4, dy: -1e4, params: { sensitivity: 2.5 } } : {})
    assert.ok(g.c.pose.grip.distanceTo(g.b.shoulder) < 0.671)
    assert.ok(g.speed < 40)
  }
  assert.ok(g.pull < 1.31)
})
test('swing commits on initiation and ignores subsequent shuttle position changes', () => {
  const a = start(),
    b = start()
  for (let i = 0; i < 680; i++) {
    const input = { feed: i === 0, dy: i > 630 ? -3 : 0 }
    if (i === 645) b.s.p.x += 1
    step(a, input)
    step(b, input)
  }
  assert.equal(a.assist.phase, 'swing')
  assert.deepEqual(a.c.pose, b.c.pose)
  assert.deepEqual(a.b, b.b)
})
test('assisted inputs reproduce across render rates and checkpoint export', () => {
  const tape = new Tape()
  const g = drill({ face: 1, tape })
  for (const fps of [30, 144]) assert.deepEqual(drill({ face: 1, fps }), g)
  const replay = Tape.load(tape.save(g.release)).replay(0)
  while (replay.next()) {}
  assert.deepEqual(replay.state.hits, g.hits)
  assert.deepEqual(replay.state.s, g.s)
  const mid = Tape.load(tape.save(920)).replay(730)
  assert.ok(mid.state.assist.stroke)
  while (mid.next()) {}
  assert.deepEqual(mid.state.s, g.s)
})

test('drawing down-right just before an up-left swipe preserves depth control', () => {
  const draw = (i) => (i >= 584 && i < 632 ? { dx: 3, dy: 3 } : {})
  const soft = drill({ dx: -0.4, dy: -0.4, move: draw })
  const hard = drill({ move: draw })
  for (const shot of [soft, hard]) {
    assert.equal(shot.result, 'In')
    assert.ok(shot.s.p.x < -0.5)
  }
  assert.ok(soft.s.p.z > -2 && hard.s.p.z < -5)
})
