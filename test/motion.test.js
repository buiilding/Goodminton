import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateClip, sampleClip } from '../src/motion/clip.js'
import { prepareRetarget, retarget } from '../src/motion/retarget.js'
import { makeProceduralComparison } from '../src/motion/procedural.js'

const entries = JSON.parse(
  readFileSync(new URL('../public/motion/catalog.json', import.meta.url)),
).clips
const clips = entries.map(({ url }) =>
  validateClip(JSON.parse(readFileSync(new URL(`../public/motion/${url}`, import.meta.url)))),
)

test('recorded demos retain provenance, source timing and explicit estimates', () => {
  for (const c of clips) {
    assert.ok(['Sub09', 'Sub11'].includes(c.participant))
    assert.equal(c.skill, 'Expert')
    assert.ok(c.provenance.sourceRateMedian > 60 && c.provenance.sourceRateMedian < 65)
    assert.ok(c.quality.fkMaxErrorMeters < 1e-5)
    assert.ok(c.events.every((e) => e.kind === 'estimated'))
    assert.ok(c.events.find((e) => e.name === 'contact-estimate').time > 0)
    assert.ok(c.positions.some((r, i) => r.some((v, j) => v !== c.rawPositions[i][j])))
    assert.ok(c.footContacts.some((r) => r.includes(0)))
  }
})

test('retargeted recordings keep game bone lengths, finite poses and floor clearance on every frame', () => {
  for (const c of clips) {
    const cache = prepareRetarget(c)
    let previous
    for (const time of c.times) {
      const { b, c: arm } = retarget(c, time, cache)
      const pairs = [
        [b.pelvis, b.chest, 0.518],
        [b.shoulder, b.left, 0.392],
        [b.shoulder, arm.elbow, 0.316],
        [arm.elbow, arm.pose.grip, 0.355],
        [b.left, b.freeElbow, 0.316],
        [b.freeElbow, b.free, 0.353],
      ]
      for (const foot of b.feet) {
        pairs.push([foot.hip, foot.knee, 0.45], [foot.knee, foot.p, 0.45])
        assert.ok(foot.p.y >= 0.078, 'ankle above sole')
        assert.ok(foot.knee.y >= 0.05, 'knee above floor')
      }
      for (const [a, z, length] of pairs) {
        assert.ok(a.toArray().every(Number.isFinite))
        assert.ok(Math.abs(a.distanceTo(z) - length) < 1e-6, `length ${length}`)
      }
      assert.ok(Math.abs(arm.pose.q.length() - 1) < 1e-6)
      if (previous) {
        assert.ok(arm.pose.grip.distanceTo(previous.c.pose.grip) < 0.22, 'no hand teleport')
        for (let i = 0; i < 2; i++) {
          assert.ok(b.feet[i].knee.distanceTo(previous.b.feet[i].knee) < 0.09, 'no knee flip')
          if (b.feet[i].lockWeight === 1 && previous.b.feet[i].lockWeight === 1)
            assert.ok(
              b.feet[i].p.distanceTo(previous.b.feet[i].p) < 1e-6,
              'locked foot does not slide',
            )
        }
      }
      previous = { b, c: arm }
    }
  }
})

test('scrubbing and reverse playback produce exactly the same retargeted pose', () => {
  const c = clips[0],
    cache = prepareRetarget(c)
  const expected = retarget(c, 1.42, cache)
  for (const t of [2.5, 0, 1.5, 0.8]) retarget(c, t, cache)
  const actual = retarget(c, 1.42, cache)
  assert.deepEqual(actual.b.feet, expected.b.feet)
  assert.deepEqual(actual.c.pose, expected.c.pose)
})

test('quaternion interpolation follows the shortest arc and clamps at clip endpoints', () => {
  const c = structuredClone(clips[0])
  c.worldQuaternions[1] = c.worldQuaternions[0].map((x) => -x)
  const first = sampleClip(c, 0),
    mid = sampleClip(c, c.times[1] / 2)
  assert.ok(first.quaternions[16].angleTo(mid.quaternions[16]) < 1e-6)
  assert.deepEqual(sampleClip(c, -10).positions, first.positions)
  assert.deepEqual(sampleClip(c, 100).positions, sampleClip(c, c.duration).positions)
})

test('invalid motion arrays and nonmonotonic times are rejected', () => {
  const c = structuredClone(clips[0])
  c.times[1] = 0
  assert.throws(() => validateClip(c), /timestamps/)
  c.times[1] = 0.01
  c.positions[0][0] = Infinity
  assert.throws(() => validateClip(c), /positions/)
})

test('procedural comparator contains an actual simulated racket contact', () => {
  const baseline = makeProceduralComparison()
  assert.ok(baseline.contactTime > 1 && baseline.contactTime < 3)
  assert.equal(baseline.frames.length, 480)
})
