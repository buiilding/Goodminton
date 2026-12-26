import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerMotion, motionAsset } from '../src/motion/library.js'
import { create, step, FixedClock } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
import { Tape } from '../src/record.js'
import { v, dt } from '../src/math.js'

const entries = JSON.parse(
  readFileSync(new URL('../public/motion/playable.json', import.meta.url)),
).clips
for (const { id } of entries)
  registerMotion(JSON.parse(readFileSync(new URL(`../public/motion/${id}.json`, import.meta.url))))
const id = entries[0].id

test('recorded controller does not swing or move automatically on a feed', () => {
  for (const feed of Object.values(feeds)) {
    const g = create({ recorded: id })
    for (let i = 0; i < 1700; i++) step(g, i === 0 ? { feed } : {})
    assert.equal(g.motion.active, false)
    assert.equal(g.hits.length, 0)
    assert.deepEqual(g.b.p, v(0, 0, 3.85))
  }
})

test('all selected clips blend into and out of a dry swing with fixed bones and bounded steps', () => {
  for (const { id } of entries) {
    const g = create({ recorded: id })
    let previous,
      maxHandStep = 0
    for (let i = 0; i < 1600; i++) {
      step(g, { hit: i === 30 })
      const { b, c } = g
      const pairs = [
        [b.pelvis, b.chest, 0.518],
        [b.shoulder, c.elbow, 0.316],
        [c.elbow, c.pose.grip, 0.355],
      ]
      for (const f of b.feet) {
        pairs.push([f.hip, f.knee, 0.45], [f.knee, f.p, 0.45])
        assert.ok(f.p.y >= 0.078, `${id}: shoe below floor`)
      }
      for (const [a, z, length] of pairs) {
        assert.ok(a.toArray().every(Number.isFinite), id)
        assert.ok(Math.abs(a.distanceTo(z) - length) < 1e-6, `${id}: stretched ${length}`)
      }
      if (previous) maxHandStep = Math.max(maxHandStep, previous.distanceTo(c.pose.grip))
      previous = c.pose.grip.clone()
    }
    assert.ok(maxHandStep < 0.045, `${id}: hand jumped ${maxHandStep}`)
    assert.equal(g.motion.phase, 'ready')
    assert.equal(g.motion.active, false)
    assert.equal(g.b.pelvisQuaternion, undefined)
  }
})

test('movement interrupts recorded feet smoothly while upper-body timing keeps running', () => {
  const g = create({ recorded: id })
  let previous = g.c.pose.grip.clone(),
    maxStep = 0
  for (let i = 0; i < 1600; i++) {
    step(g, { hit: i === 0, x: i >= 360 && i < 650 ? 1 : 0, z: i >= 650 && i < 950 ? -1 : 0 })
    maxStep = Math.max(maxStep, previous.distanceTo(g.c.pose.grip))
    previous = g.c.pose.grip.clone()
    for (const f of g.b.feet) {
      assert.ok(Math.abs(f.hip.distanceTo(f.knee) - 0.45) < 1e-6)
      assert.ok(Math.abs(f.knee.distanceTo(f.p) - 0.45) < 1e-6)
    }
    if (i === 600) {
      assert.equal(g.motion.lowerAllowed, false)
      assert.equal(g.motion.lowerWeight, 0)
      assert.ok(g.motion.weight > 0.5)
    }
  }
  assert.ok(g.b.p.x > 1 && g.b.p.z < 3)
  assert.ok(maxStep < 0.045)
})

test('different unreachable shuttles cannot change the recorded pose or its timing', () => {
  const a = create({ recorded: id }),
    b = create({ recorded: id })
  for (let i = 0; i < 1300; i++) {
    const input = { hit: i === 90, dx: i < 30 ? 0.5 : 0, x: i > 400 && i < 700 ? -1 : 0 }
    step(a, { ...input, ...(i === 0 ? { feed: [12, 30, -70, 1.15] } : {}) })
    step(b, { ...input, ...(i === 0 ? { feed: [30, 40, 70, 1.15] } : {}) })
    assert.deepEqual(a.c.pose, b.c.pose)
    assert.deepEqual(a.b.pelvis, b.b.pelvis)
    assert.equal(a.motion.elapsed, b.motion.elapsed)
  }
})

test('the unchanged sweep and impulse solver produce real contacts, frame hits and timing misses', () => {
  const run = (time) => {
    const g = create({ recorded: id })
    for (let i = 0; i < 1900; i++)
      step(g, {
        ...(i === 0 ? { feed: feeds['Recorded clear feed'] } : {}),
        hit: i === Math.round(time / dt),
      })
    return g
  }
  const center = run(0.445),
    frame = run(0.42),
    early = run(0.2),
    late = run(0.8)
  assert.equal(center.hits[0]?.kind, 'Strings')
  assert.ok(center.hits[0].impulse.length() > 0)
  assert.equal(frame.hits[0]?.kind, 'Frame')
  assert.equal(early.hits.length, 0)
  assert.equal(late.hits.length, 0)
  // No predefined clear trajectory: the inferred grip can send this return low.
  assert.notEqual(center.hits[0].angle, frame.hits[0].angle)
})

test('recorded checkpoint export stays compact and replays exactly across display rates', () => {
  const run = (fps) => {
    const g = create({ recorded: id }),
      tape = new Tape(),
      clock = new FixedClock()
    for (let frame = 0; frame < fps * 4; frame++)
      clock.advance(1 / fps, () =>
        tape.record(g, {
          ...(g.tick === 0 ? { feed: feeds['Recorded clear feed'] } : {}),
          hit: g.tick === 214,
        }),
      )
    return { g, tape }
  }
  const a = run(30),
    b = run(144)
  assert.deepEqual(a.g.c.pose, b.g.c.pose)
  assert.deepEqual(a.g.hits, b.g.hits)
  const saved = a.tape.save(600)
  assert.ok(saved.length < 100000, 'asset arrays should not be copied into checkpoints')
  const replay = Tape.load(saved).replay(600)
  while (replay.next()) {}
  assert.deepEqual(replay.state.c.pose, a.g.c.pose)
  assert.deepEqual(replay.state.hits, a.g.hits)
  assert.equal(motionAsset(id).clip.participant, 'Sub09')
})

test('second expert has independently measured proportions and is not a duplicated Sub09 animation', () => {
  const a = motionAsset(id),
    b = motionAsset('sub11-clear-001')
  assert.equal(b.clip.skill, 'Expert')
  assert.equal(b.clip.participant, 'Sub11')
  assert.ok(Math.abs(b.clip.quality.sourceBoneLengthsMeters[16] - 0.22) < 0.002)
  assert.ok(Math.abs(a.clip.quality.sourceBoneLengthsMeters[16] - 0.27) < 0.002)
  assert.ok(b.clip.quality.fkMaxErrorMeters < 1e-5)
  assert.notEqual(a.cache.scale, b.cache.scale)
})
