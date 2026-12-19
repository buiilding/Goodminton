import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeFlightGuide } from '../src/landing.js'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { dt } from '../src/math.js'

test('the stationary marker matches actual first ground contact, including faults and net deflections', () => {
  const guide = makeFlightGuide()
  for (const [name, feed] of Object.entries({
    ...feeds,
    mesh: [16, 1, 0, 1.3],
    tape: [16, 1, 0, 1.84],
    wide: [25, 27, 24, 2],
  })) {
    const g = create()
    assert.equal(guide(g), null)
    step(g, { feed })
    const initial = guide(g).landing
    const predicted = initial.clone()
    const events = new Set()
    while (!g.result && g.tick < 2200) {
      assert.equal(guide(g).landing, initial)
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
  const guide = makeFlightGuide()
  const marks = []
  let outgoing
  for (let i = 0; i < 3000 && !g.result; i++) {
    const input =
      i === 0
        ? { serve: true }
        : g.rally.shots === 1 && (g.tick + 1 - g.release) * dt >= g.assist.cue && g.pull === null
          ? { hit: true }
          : {}
    step(g, input)
    step(control, input)
    const flight = guide(g)
    if (!g.rally.shots || g.result) {
      assert.equal(flight, null)
      continue
    }
    const { path, landing } = flight
    assert.deepEqual(path[0], g.s.p)
    if (g.rally.turn === 'cpu') {
      assert.equal(landing, null)
      outgoing ??= path.at(-1)
      assert.equal(path.at(-1), outgoing)
      assert.ok(outgoing.z < 0)
    } else {
      assert.equal(path.at(-1), landing)
      assert.ok(landing.z > 0)
      if (landing !== marks.at(-1)) marks.push(landing)
    }
  }
  assert.ok(outgoing)
  assert.equal(marks.length, 2)
  assert.notDeepEqual(marks[0], marks[1])
  assert.equal(g.result, 'CPU wins')
  assert.deepEqual(marks[1], g.s.p)
  assert.deepEqual(g, control)
})

test('changing the drag in mid-flight updates the prediction', () => {
  const g = create()
  const guide = makeFlightGuide()
  step(g, { feed: true })
  const first = guide(g).landing
  step(g, { params: { L: 5.4 } })
  const next = guide(g).landing
  assert.ok(next.z > first.z)
  while (!g.result && g.tick < 2200) step(g)
  assert.deepEqual(next, g.s.p)
})

test('the remaining path starts at the cork, shrinks and samples the live flight through landing', () => {
  for (const feed of [feeds['High lift'], feeds['Flat drive'], [16, 1, 0, 1.84]]) {
    const g = create()
    const guide = makeFlightGuide()
    step(g, { feed })
    const original = guide(g).path
    let previous = original.length
    let sample = 1
    while (!g.result && g.tick < 2200) {
      const { path, landing } = guide(g)
      assert.deepEqual(path[0], g.s.p)
      assert.equal(path.at(-1), landing)
      assert.ok(path.length <= previous)
      previous = path.length
      step(g)
      if (g.event === 'tape') sample++ // additional vertex at the fractional impact time
      if ((g.tick - g.release) % 6 === 0 && !g.s.down)
        assert.deepEqual(original[sample++], g.s.p)
    }
    assert.equal(previous, 2)
    assert.deepEqual(original.at(-1), g.s.p)
    assert.equal(guide(g), null)
  }
})
