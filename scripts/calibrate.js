import { flight, launch } from '../src/flight.js'
import { v, dt } from '../src/math.js'
import { create, step } from '../src/sim.js'

// Figure 3 in Cohen et al. Approximate the initial condition as an exact reversal.
// Alignment is measured at 5 degrees for this comparison.
for (const [speed, spin] of [
  [18.6, 206],
  [10.4, 28],
]) {
  const s = launch(v(), v(0, 0, 1))
  s.u.z = -speed
  s.w.x = -spin
  let last = Math.PI,
    t,
    settle
  for (let i = 1; i < 220; i++) {
    flight(s, dt)
    const a = s.nose.angleTo(s.u)
    if (a > last && !t) t = i - 1
    if (a > (5 * Math.PI) / 180) settle = i
    last = a
  }
  console.log(
    'Reversal',
    speed,
    'm/s, first minimum and final crossing (ms)',
    t * dt * 1000,
    settle * dt * 1000,
  )
}
function range(speed, degrees, h) {
  const theta = (degrees * Math.PI) / 180
  const s = launch(v(0, 2), v(Math.cos(theta), Math.sin(theta)).multiplyScalar(speed))
  let last
  do {
    last = s.p.clone()
    flight(s, h)
  } while (s.p.y > 0)
  return last.lerp(s.p, last.y / (last.y - s.p.y)).x
}
for (const [u, deg] of [
  [9.5, 30],
  [19.8, 39],
  [24.7, 44],
  [60, 5],
  [100, -8],
]) {
  const reference = range(u, deg, dt / 32)
  console.log(
    'Flight from 2 m',
    u,
    'm/s',
    deg,
    'deg, range (m)',
    reference.toFixed(3),
    'error (mm) at 120/240/480 Hz',
    ...[4, 2, 1].map((k) => ((range(u, deg, k * dt) - reference) * 1000).toFixed(3)),
  )
}
for (const inertia of [0.00856, 0.00963, 0.01068]) {
  const g = create()
  let peak = 0,
    omega = 0
  for (let i = 0; i < 100; i++) {
    step(g, { params: { inertia }, dy: i ? 0 : -230 })
    peak = Math.max(peak, g.speed)
    omega = Math.max(omega, g.c.w.length())
  }
  console.log('Inertia, peak head m/s and rad/s', inertia, peak.toFixed(2), omega.toFixed(2))
}
for (const delay of [-1, 0, 40, 80]) {
  const g = create()
  if (delay >= 0) {
    step(g, { action: 'split' })
    while (!g.b.load) step(g)
    for (let i = 0; i < delay; i++) step(g)
  }
  for (let i = 0; i < 48; i++) step(g, { x: 1 })
  console.log(
    'Delay (ticks), displacement and speed in first 100ms',
    delay,
    g.b.p.x.toFixed(3),
    g.b.u.x.toFixed(3),
  )
}
