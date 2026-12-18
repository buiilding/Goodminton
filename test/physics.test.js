import test from 'node:test'
import assert from 'node:assert/strict'
import { v, dt, up, front } from '../src/math.js'
import { flight, boundary, bounce, launch, netTop, mass, gravity } from '../src/flight.js'
import { racket, spec } from '../src/arm.js'
import { sweep, strike } from '../src/impact.js'
import { create, step, defaults, FixedClock } from '../src/sim.js'
import { Tape } from '../src/record.js'
import { feeds } from '../src/feeds.js'

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' differs from ' + b)
function run(g, n, input = {}) {
  for (let i = 0; i < n; i++) step(g, typeof input === 'function' ? input(i) : input)
  return g
}
const sequence = (i) => ({
  feed: i === 0,
  dy: i < 90 ? -201 / 90 : i >= 650 && i < 688 ? 238 / 38 : 0,
})
function shot(hz) {
  const g = create(),
    clock = new FixedClock()
  for (let i = 0; i < 3 * hz; i++) clock.advance(1 / hz, () => step(g, sequence(g.tick)))
  return g
}
test('identical 480 Hz commands at 30, 60 and 144 fps', () => {
  const baseline = shot(60)
  assert.equal(baseline.tick, 1440)
  assert.equal(baseline.result, 'In')
  assert.equal(baseline.hits.length, 1)
  assert.equal(baseline.hits[0].kind, 'Strings')
  assert.deepEqual(shot(30), baseline)
  assert.deepEqual(shot(144), baseline)
})
test('replay from a checkpoint reproduces hit, flight and landing', () => {
  const g = create(),
    tape = new Tape()
  for (let i = 0; i < 1600; i++) tape.record(g, sequence(i))
  const r = tape.replay(620)
  assert.equal(r.state.tick, 620)
  while (r.next()) {}
  assert.deepEqual(r.state, g)
})
test('later mouse input cannot steer a departing shuttle', () => {
  const a = run(create(), 750, sequence),
    b = run(create(), 750, sequence)
  run(a, 640)
  run(b, 640, { dx: 42 })
  assert.deepEqual(a.s, b.s)
})
test('feed cannot attract the athlete or move the racket', () => {
  const a = create(),
    b = create()
  step(a, { feed: feeds['Rear corner'] })
  step(b)
  run(a, 1480)
  run(b, 1480)
  assert.equal(a.result, 'Miss')
  assert.equal(a.hits.length, 0)
  assert.deepEqual(a.b, b.b)
  assert.deepEqual(a.c, b.c)
})
test('arm length, momentum and torque remain limited under extreme gains', () => {
  for (const sensitivity of [0.3, 1, 10, 10000]) {
    const g = create()
    let peak = 0
    for (let i = 0; i < 700; i++) {
      const before = g.c.w.clone()
      step(g, {
        params: { sensitivity },
        dx: i % 71 ? 0 : 1e5 * Math.cos(i),
        dy: i % 71 ? 0 : 1e5 * Math.sin(i),
      })
      peak = Math.max(peak, g.speed)
      assert.ok(g.c.pose.grip.distanceTo(g.b.shoulder) <= 0.661)
      assert.ok(g.c.w.length() <= 65.001)
      assert.ok(g.c.w.distanceTo(before) <= (13.41 / spec.inertia) * dt)
      assert.ok(g.c.arm.length() <= 1.491)
      near(g.c.pose.axis.dot(g.c.pose.n), 0)
    }
    assert.ok(peak > 10 && peak < 56)
  }
})
test('higher swingweight opposes angular acceleration', () => {
  const swing = (inertia) => {
    const g = create()
    let peak = 0
    for (let i = 0; i < 100; i++) {
      step(g, { params: { inertia }, dy: i ? 0 : -230 })
      peak = Math.max(peak, g.c.w.length())
    }
    return peak
  }
  assert.ok(swing(0.00856) > swing(0.01068))
})
test('split requires landing, produces a short non-stacking push, not higher top speed', () => {
  const q = create(),
    ordinary = create(),
    late = create()
  step(q, { action: 'split' })
  step(late, { action: 'split' })
  for (let i = 1; i < 85; i++) step(q, { action: 'split', x: 1 })
  assert.equal(q.b.u.x, 0)
  while (!q.b.load) step(q)
  assert.equal(q.b.load, 1)
  run(late, 200)
  assert.equal(late.b.load, 0)
  for (const g of [q, ordinary, late]) run(g, 40, { x: 1 })
  assert.ok(q.b.u.x > ordinary.b.u.x * 1.45)
  near(late.b.u.x, ordinary.b.u.x)
  for (const g of [q, ordinary]) run(g, 240, { x: 1 })
  near(q.b.u.x, ordinary.b.u.x)
})
test('jump conserves horizontal momentum, reversal requires braking', () => {
  const g = run(create(), 180, { x: 1 })
  step(g, { action: 'jump' })
  const u = g.b.u.clone()
  run(g, 200, { x: -1 })
  assert.deepEqual(g.b.u, u)
  run(g, 130, { x: -1 })
  assert.ok(g.b.u.x > 0 && g.b.u.x < u.x)
})
test('planted foot remains fixed and leg lengths are feasible', () => {
  for (const action of ['lunge', 'dive', 'split', 'jump', undefined]) {
    const g = create()
    for (let i = 0; i < 750; i++) {
      const prev = g.b.feet.map((f) => f.planted && f.p.clone())
      step(g, { x: 1, z: i < 320 ? -1 : 1, action: !i ? action : undefined })
      g.b.feet.forEach((f, k) => {
        if (prev[k] && f.planted) near(f.p.distanceTo(prev[k]), 0)
        near(f.hip.distanceTo(f.knee), 0.45)
        near(f.knee.distanceTo(f.p), 0.45)
      })
      assert.ok(g.speed < 19)
    }
  }
})
test('vertical fall converges to analytic terminal velocity', () => {
  const s = launch(v(0, 100), v(0, -0.1))
  for (let i = 0; i < 4000; i++) flight(s, dt)
  near(s.u.y, -Math.sqrt(gravity * 4.6))
})
test('power stroke loses speed rapidly and cork flips and settles', () => {
  const s = launch(v(0, 2), v(0, 0, 5))
  s.u.set(0.01, 0, -60)
  const p = s.p.clone()
  for (let i = 0; i < 16; i++) flight(s, dt)
  assert.ok(s.nose.z < 0)
  while (p.distanceTo(s.p) < 4.6) flight(s, dt)
  near(s.u.length(), 60 / Math.E, 0.4)
  for (let i = 0; i < 150; i++) flight(s, dt)
  assert.ok(s.nose.angleTo(s.u) < 0.1)
})
test('net sag, tape, post and floor detect fast crossings', () => {
  near(netTop(0), 1.524)
  near(netTop(3.05), 1.55)
  assert.equal(boundary(v(0, 1.05, 0.1), v(0, 1, -0.14)).kind, 'mesh')
  assert.equal(boundary(v(0, 1.53, 0.1), v(0, 1.53, -0.14)).kind, 'tape')
  assert.equal(boundary(v(3.05, 0.7, 0.1), v(3.05, 0.7, -0.1)).kind, 'post')
  assert.equal(boundary(v(0, 1.56, 0.1), v(0, 1.56, -0.1)), undefined)
  const s = launch(v(0, 0.14), v(0, -100))
  const hit = boundary(s.p, v(0, -0.12))
  assert.equal(hit.kind, 'floor')
  bounce(s, hit)
  assert.equal(s.down, true)
})
const face = (z = 0) => racket(v(0, -spec.head, z), up, front)
function collision(x) {
  const s = launch(v(x, 0, -0.13), v(0, 0, 114))
  const hit = sweep(face(0.03), face(-0.03), s.p, v(x, 0, 0.1075))
  return hit && strike(s, hit, defaults)
}
test('opposing fast motion distinguishes clean, off-centre, frame and miss', () => {
  const center = collision(0),
    edge = collision(0.076),
    frame = collision(0.1)
  assert.equal(center.kind, 'Strings')
  assert.equal(edge.kind, 'Off-center')
  assert.equal(frame.kind, 'Frame')
  assert.equal(collision(0.125), undefined)
  assert.ok(center.effectiveMass > edge.effectiveMass)
  assert.ok(center.impulse.length() > edge.impulse.length())
  assert.ok(center.t > 0 && center.t < 1)
})
test('rotating frame sweeps stationary cork, with faster tip velocity', () => {
  const pose = (a) =>
    racket(v(), up.clone().applyAxisAngle(v(1), a), front.clone().applyAxisAngle(v(1), a))
  const hit = (y) => sweep(pose(0.06), pose(-0.06), v(0, y), v(0, y))
  assert.ok(hit(0.55).velocity.length() > hit(0.4).velocity.length())
  near(hit(0.55).velocity.length(), (0.55 * 0.12) / dt, 0.05)
})
test('stationary strings dissipate energy and tangential slip changes spin', () => {
  const s = launch(v(0, 0, -0.02), v(5, 0, 25)),
    initial = s.u.clone()
  const hit = sweep(face(), face(), s.p, v(0.01, 0, 0.03))
  const impact = strike(s, hit, defaults)
  assert.ok(s.u.z < 0 && s.u.length() < initial.length() && s.u.x < initial.x)
  assert.ok(Math.abs(s.spin) > 1)
  near(s.u.sub(initial).multiplyScalar(mass).distanceTo(impact.impulse), 0)
})
test('manual lateral gestures produce forehand and thumb-grip drive returns', () => {
  for (const [name, prep, pull, start] of [
    ['Flat drive', [226, 96], [-220, -71], 262],
    ['Backhand', [-289, 90], [215, -65], 294],
  ]) {
    const g = create()
    for (let i = -200; i < 1600 && !g.result; i++) {
      const [dx, dy] =
        i < -110
          ? prep.map((a) => a / 90)
          : i >= start && i < start + 36
            ? pull.map((a) => a / 36)
            : []
      step(g, { dx, dy, feed: i === 0 && feeds[name] })
    }
    assert.equal(g.result, 'In')
  }
})
test('effect of preparation, face angle and incoming depth on range', () => {
  const shots = []
  for (const [speed, azimuth, t, duration] of [
    [21, 2.92, 646, 24],
    [21.85, 2.92, 656, 24],
    [24, 2.3, 682, 48],
  ]) {
    const g = run(create(), 2100, (i) => ({
      feed: i === 0 && [speed, 46, azimuth, 1.15],
      dy: i < 90 ? -201 / 90 : i >= t && i < t + duration ? 238 / duration : 0,
    }))
    shots.push(g)
  }
  assert.deepEqual(
    shots.map((g) => g.result),
    ['Net', 'Out', 'In'],
  )
  assert.ok(shots[0].hits[0].angle < -8)
  assert.ok(shots[2].hits[0].angle > 18 && shots[2].s.p.z < -5.9)
})
test('sideways brush changes landing despite identical starting position', () => {
  const x = [-14, 14].map((brush) => {
    const g = run(create(), 1600, (i) => ({
      feed: i === 0,
      dy: i < 90 ? -205 / 90 : i >= 648 && i < 684 ? 222 / 36 : 0,
      dx: i >= 648 && i < 684 ? brush / 36 : 0,
    }))
    assert.equal(g.result, 'In')
    return g.s.p.x
  })
  assert.ok(x[1] - x[0] > 0.8)
})
test('archive keeps a completed feed through extended idle time', () => {
  const tape = new Tape(),
    g = create()
  for (let i = 0; i < 7900; i++) tape.record(g, sequence(i))
  const r = tape.last.replay(200)
  while (r.next()) {}
  assert.equal(r.state.tick, g.finish)
  assert.deepEqual(r.state.hits, g.hits)
  assert.deepEqual(r.state.s, g.s)
})
test('reversing shuttle reaches first alignment on realistic millisecond scale', () => {
  for (const [speed, spin, ms] of [
    [18.6, 206, 15],
    [10.4, 28, 35],
  ]) {
    const s = launch(v(), v(0, 0, 1))
    s.u.z = -speed
    s.w.x = -spin
    let i = 0,
      previous = Math.PI
    for (; i < 60; i++) {
      flight(s, dt)
      const a = s.nose.angleTo(s.u)
      if (a > previous) break
      previous = a
    }
    near(i * dt * 1000, ms, 4)
  }
})
test('saved commands reconstruct the stroke in a fresh tape', () => {
  const tape = new Tape(),
    g = create()
  for (let i = 0; i < 2000; i++) tape.record(g, i < 460 ? {} : sequence(i - 460))
  const restored = Tape.load(tape.last.save(g.release))
  const r = restored.replay(restored.start)
  while (r.next()) {}
  assert.deepEqual(r.state.hits, g.hits)
  assert.deepEqual(r.state.s, g.s)
  assert.throws(() => Tape.load('{"dt":120}'))
})
