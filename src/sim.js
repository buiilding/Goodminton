import { createPad } from './courtPad.js'
import { createAssist, prepare } from './assist.js'
import { sub, dt } from './math.js'
import { controller, swing, react, spec } from './arm.js'
import { player, move } from './body.js'
import { flight, boundary, bounce, floorResult } from './flight.js'
import { sweep, strike } from './impact.js'
import { feed, feeds } from './feeds.js'
export const defaults = { inertia: spec.inertia, cor: 0.81, L: 4.6, sensitivity: 1 }
export function create({ assisted = false, courtPad = false } = {}) {
  const b = player(),
    c = controller()
  move(b, {}, c.target)
  swing(c, b, {}, defaults, true)
  return {
    b,
    c,
    pad: courtPad ? createPad() : null,
    assist: assisted || courtPad ? createAssist(b, c) : null,
    tick: 0,
    params: { ...defaults },
    hits: [],
    speed: 0,
    lock: 0,
  }
}
export function step(g, input = {}) {
  g.tick++
  if (input.params) Object.assign(g.params, input.params)
  if (input.feed) {
    g.delivery = input.feed === true ? feeds['High lift'] : input.feed
    g.s = feed(g.delivery)
    g.closest = null
    g.pull = null
    g.release = g.tick
    g.hits = []
    g.result = null
    g.lock = 0
  }
  const { b, c, s, params } = g,
    prev = c.pose
  if (g.assist) prepare(g, input)
  else {
    move(b, input, c.arm)
    swing(c, b, input, params)
  }
  g.speed = c.pose.center.distanceTo(prev.center) / dt
  g.event = null
  if (!s || s.down) return
  g.lock -= dt
  const p = s.p.clone(),
    u = s.u.clone(),
    w = s.w.clone(),
    nose = s.nose.clone(),
    spin = s.spin,
    roll = s.roll
  flight(s, dt, params.L)
  if (!g.hits.length) {
    const delta = sub(s.p, c.pose.center)
    const distance = delta.length()
    if (!g.closest || distance < g.closest.distance)
      g.closest = {
        distance,
        delta,
        time: (g.tick - g.release + 1) * dt,
        // Preserve this sample for the side view when the shuttle lands.
        base: b.p.z,
        head: c.pose.center.clone(),
        grip: c.pose.grip.clone(),
        cork: s.p.clone(),
      }
    if (!g.assist && c.arm.y > 1 && input.dy > 0 && c.rate.y < -0.1 && g.pull === null)
      g.pull = (g.tick - g.release) * dt
  }
  const bounds = boundary(p, s.p)
  const contact = g.lock <= 0 ? sweep(prev, c.pose, p, s.p) : null
  if (!contact && !bounds) {
    if (p.z >= 0 && s.p.z < 0 && g.hits.length && (s.p.y < 0.8 || Math.abs(s.p.x) > 3.05))
      s.invalid = true
    return
  }
  const bat = contact && (!bounds || contact.t < bounds.t)
  const t = bat ? contact.t : bounds.t
  Object.assign(s, { p, u, nose, w, spin, roll })
  flight(s, t * dt, params.L)
  if (bat) {
    const hit = strike(s, contact, params)
    if (hit) {
      react(c, hit, params)
      hit.time = (g.tick - g.release + t) * dt
      hit.tick = g.tick
      g.hits.push(hit)
      g.event = hit.kind
      g.lock = 0.012
    }
  } else {
    bounce(s, bounds)
    g.event = bounds.kind
    if (s.down) {
      g.result = floorResult(s, g.hits.length)
      g.finish = g.tick
      return
    }
  }
  flight(s, (1 - t) * dt, params.L)
}

// Accumulate fractional time, never vary the size of a physics step.
export class FixedClock {
  remainder = 0
  advance(seconds, tick) {
    this.remainder += seconds
    while (this.remainder + 1e-10 >= dt) {
      tick()
      this.remainder -= dt
    }
  }
}
