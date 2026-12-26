import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerMotion, motionAsset } from '../src/motion/library.js'
import { preparationEnd } from '../src/motion/timed.js'
import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { Tape } from '../src/record.js'
import { dt } from '../src/math.js'

const entries = JSON.parse(readFileSync(new URL('../public/motion/playable.json', import.meta.url))).clips
for (const { id } of entries)
  registerMotion(JSON.parse(readFileSync(new URL(`../public/motion/${id}.json`, import.meta.url))))
const id = entries[0].id
const fresh = (clip = id) => create({ recorded: clip, recordedTiming: true })

test('a high incoming shuttle prepares the recording but never releases the swing on its own', () => {
  const g = fresh(), stop = preparationEnd(motionAsset(id))
  let loaded = false
  for (let i = 0; i < 1800; i++) {
    step(g, i === 0 ? { feed: feeds['Timed clear feed'] } : {})
    loaded ||= g.motion.phase === 'loaded'
    assert.ok(g.motion.sourceTime <= stop)
    assert.ok(!g.motion.committed)
    assert.equal(g.assist.stroke, null)
    assert.equal(g.pull, null)
  }
  assert.ok(loaded)
  assert.equal(g.motion.phase, 'ready')
  assert.equal(g.hits.length, 0)
  assert.equal(g.result, 'Miss')
  for (const feed of ['Front left', 'Net feed', 'Smash defense']) {
    const low = fresh()
    for (let i = 0; i < 1200; i++) {
      step(low, i === 0 ? { feed: feeds[feed] } : {})
      assert.equal(low.motion.weight, 0, feed)
    }
  }
})

test('forward mouse gestures release immediately from the current frame, without skipping preparation', () => {
  for (const at of [48, 480, 700]) {
    const g = fresh()
    for (let i = 0; i < at; i++) step(g, i === 0 ? { feed: feeds['Timed clear feed'] } : {})
    const previous = g.motion.sourceTime
    step(g, { dy: -45 })
    assert.ok(g.motion.committed)
    assert.equal(g.motion.triggerTick, at + 1)
    assert.equal(g.motion.triggerSourceTime, previous)
    assert.ok(Math.abs(g.motion.sourceTime - previous - dt) < 1e-12)
    assert.equal(g.pad.early, 0)
    // Changing the incoming trajectory after commitment cannot retime the clip.
    g.s.u.set(-20, -3, 9)
    for (let i = 1; i <= 50; i++) {
      step(g, { dy: -10, dx: 4 })
      assert.equal(g.motion.triggerTick, at + 1)
      assert.ok(Math.abs(g.motion.sourceTime - previous - (i + 1) * dt) < 1e-11)
    }
  }
})

test('small, sideways and backward movements aim without accidentally committing a clear', () => {
  const g = fresh()
  step(g, { feed: feeds['Timed clear feed'] })
  for (const input of [{ dx: 100 }, { dy: 40 }, { dy: -3 }, {}, { centerPad: true }, { dy: -5 }]) {
    step(g, input)
    assert.ok(!g.motion.committed)
  }
  step(g, { dy: -45, dx: -45 })
  const heading = g.motion.swingYaw
  assert.ok(heading > 0)
  for (let i = 0; i < 60; i++) step(g, { dx: 10, dy: -10 })
  assert.equal(g.motion.swingYaw, heading)
  const trigger = g.motion.triggerTick
  for (let i = 0; i < 1500; i++) step(g, { dy: -10 })
  assert.equal(g.motion.triggerTick, trigger, 'one commitment per feed, including after landing')
})

test('all clips keep bones fixed, feet attached to locomotion and transitions bounded', () => {
  for (const { id } of entries) {
    const g = fresh(id)
    let previous = g.c.pose.grip.clone(), maxStep = 0
    for (let i = 0; i < 1900; i++) {
      step(g, {
        ...(i === 0 ? { feed: feeds['Timed clear feed'] } : {}),
        ...(i === 545 ? { dy: -45 } : {}),
        ...(i > 650 && i < 900 ? { x: 1 } : {}),
      })
      const { b, c } = g
      const pairs = [[b.pelvis, b.chest, 0.518], [b.shoulder, c.elbow, 0.316],
        [c.elbow, c.pose.grip, 0.355], [b.left, b.freeElbow, 0.316], [b.freeElbow, b.free, 0.353]]
      for (let j = 0; j < 2; j++) {
        const f = b.feet[j]
        pairs.push([f.hip, f.knee, 0.45], [f.knee, f.p, 0.45])
        assert.ok(f.p.distanceTo(g.motion.base.b.feet[j].p) < 1e-8, `${id} foot moved outside locomotion`)
        assert.ok(f.p.y >= 0.078)
      }
      for (const [a, z, length] of pairs)
        assert.ok(Math.abs(a.distanceTo(z) - length) < 1e-6, `${id} stretched ${length}`)
      maxStep = Math.max(maxStep, previous.distanceTo(c.pose.grip))
      previous.copy(c.pose.grip)
    }
    assert.ok(maxStep < 0.045, `${id}: hand jumped ${maxStep}`)
    assert.equal(g.motion.phase, 'ready')
    assert.ok(g.b.p.x > 0.2, 'WASD remains active')
  }
})

test('timed clear uses real strings/frame collisions and early/late misses', () => {
  const run = (seconds) => {
    const g = fresh()
    for (let i = 0; i < 1700; i++) step(g, {
      ...(i === 0 ? { feed: feeds['Timed clear feed'] } : {}),
      ...(i === Math.round(seconds / dt) ? { dy: -45 } : {}),
    })
    return g
  }
  assert.equal(run(1.135).hits[0]?.kind, 'Strings')
  assert.equal(run(1.12).hits[0]?.kind, 'Frame')
  assert.equal(run(0.7).hits.length, 0)
  assert.equal(run(1.5).hits.length, 0)
})

test('Court-pad movement assistance still approaches and brakes without triggering a swing', () => {
  const g = fresh()
  let approached = false
  for (let i = 0; i < 1500; i++) {
    step(g, { x: 1, z: 1, moveAssist: true, ...(i === 0 ? { feed: feeds['Rear corner'] } : {}) })
    approached ||= !!g.footwork?.goal
    assert.ok(!g.motion.committed)
    assert.deepEqual(g.b.p, g.motion.base.b.p)
  }
  assert.ok(approached)
  assert.ok(g.b.p.x > 1 && g.b.p.z > 5)
  assert.ok(g.b.u.length() < 0.2)
})

test('preparation, gesture, recovery and a checkpoint export reproduce exactly', () => {
  const g = fresh(), tape = new Tape()
  for (let i = 0; i < 1050; i++) tape.record(g, {
    ...(i === 0 ? { feed: feeds['Timed clear feed'] } : {}),
    ...(i >= 535 && i < 550 ? { dy: -3 } : {}),
  })
  const loaded = Tape.load(tape.save(490))
  const replay = loaded.replay(loaded.start)
  while (replay.next()) {}
  assert.deepEqual(JSON.parse(JSON.stringify(replay.state)), JSON.parse(JSON.stringify(g)))
  assert.deepEqual(replay.state.c.pose, g.c.pose)
  assert.ok(tape.save().length < 250000, 'clip frames are not copied into tape')
  const point = create({ opponent: true, recorded: id, recordedTiming: true })
  point.result = 'CPU wins'
  step(point, { serve: true })
  assert.ok(point.motion.timingControlled && point.pad && point.assist)
})
