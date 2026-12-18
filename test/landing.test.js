import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeLandingGuide } from '../src/landing.js'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { dt } from '../src/math.js'

test('the stationary marker matches actual first ground contact, including faults and net deflections', () => {
  const guide = makeLandingGuide()
  for (const [name, feed] of Object.entries({
    ...feeds,
    mesh: [16, 1, 0, 1.3],
    tape: [16, 1, 0, 1.84],
    wide: [25, 27, 24, 2],
  })) {
    const g = create()
    assert.equal(guide(g), null)
    step(g, { feed })
    const initial = guide(g)
    const predicted = initial.clone()
    const events = new Set()
    while (!g.result && g.tick < 2200) {
      assert.equal(guide(g), initial)
      step(g)
      if (g.event) events.add(g.event)
    }
    assert.equal(g.result, 'Miss', name)
    if (name === 'mesh' || name === 'tape') assert.ok(events.has(name))
    if (name === 'wide') assert.ok(predicted.x > 3.05)
    assert.deepEqual(predicted, g.s.p, name)
    assert.equal(guide(g), null)
  }
})

test('a new CPU return refreshes the marker, a human return hides it and the guide leaves play unchanged', () => {
  const g = create({ opponent: true, courtPad: true })
  const control = create({ opponent: true, courtPad: true })
  const guide = makeLandingGuide()
  const marks = []
  for (let i = 0; i < 3000 && !g.result; i++) {
    const input =
      i === 0
        ? { serve: true }
        : g.rally.shots === 1 && (g.tick + 1 - g.release) * dt >= g.assist.cue && g.pull === null
          ? { hit: true }
          : {}
    step(g, input)
    step(control, input)
    const mark = guide(g)
    if (g.rally.turn === 'cpu' || g.result) assert.equal(mark, null)
    else {
      assert.ok(mark)
      if (mark !== marks.at(-1)) marks.push(mark)
    }
  }
  assert.equal(marks.length, 2)
  assert.notDeepEqual(marks[0], marks[1])
  assert.equal(g.result, 'CPU wins')
  assert.deepEqual(marks[1], g.s.p)
  assert.deepEqual(g, control)
})

test('changing the drag in mid-flight updates the prediction', () => {
  const g = create()
  const guide = makeLandingGuide()
  step(g, { feed: true })
  const first = guide(g)
  step(g, { params: { L: 5.4 } })
  const next = guide(g)
  assert.ok(next.z > first.z)
  while (!g.result && g.tick < 2200) step(g)
  assert.deepEqual(next, g.s.p)
})
