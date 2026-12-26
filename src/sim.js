import { rallyState, serve, playCPU, chase, opponentContact, finishPoint, turn } from './rally.js'
import { createPad } from './courtPad.js'
import { createAssist, prepare } from './assist.js'
import { sub, dt } from './math.js'
import { controller, swing, react, spec } from './arm.js'
import { player, move } from './body.js'
import { assistMovement } from './movement.js'
import { flight, boundary, bounce, floorResult } from './flight.js'
import { sweep, strike } from './impact.js'
import { feed, feeds } from './feeds.js'
import { recordedController, stepRecorded } from './motion/playable.js'
import { stepTimed } from './motion/timed.js'
export const defaults = { inertia: spec.inertia, cor: 0.81, L: 4.6, sensitivity: 1 }
export function create({
  assisted = false,
  courtPad = false,
  opponent = false,
  watch = false,
  recorded = null,
  recordedTiming = false,
} = {}) {
  if (watch) courtPad = opponent = true
  if (recorded && !watch) {
    assisted = false
    courtPad = recordedTiming
  }
  const b = player(),
    c = controller()
  move(b, {}, c.target)
  swing(c, b, {}, defaults, true)
  return {
    b,
    c,
    ...(recorded && !watch ? { motion: {
      ...recordedController(recorded, b, c), timingControlled: recordedTiming,
    } } : {}),
    ...(opponent ? { cpu: create({ courtPad: true }), rally: rallyState(watch) } : {}),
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
  const r = g.rally
  if (r ? input.serve && (!g.s || g.result) : input.feed) {
    if (r) {
      if (g.result) {
        const fresh = create({ assisted: !!g.assist, courtPad: !!g.pad, recorded: g.motion?.id,
          recordedTiming: g.motion?.timingControlled })
        Object.assign(g, {
          b: fresh.b,
          c: fresh.c,
          assist: fresh.assist,
          pad: fresh.pad,
          motion: fresh.motion,
        })
      }
      g.cpu = create({ courtPad: true })
      serve(g)
    } else {
      g.delivery = input.feed === true ? feeds['High lift'] : input.feed
      g.s = feed(g.delivery)
    }
    g.closest = null
    g.pull = null
    g.release = g.tick
    g.hits = []
    g.result = null
    g.lock = 0
  }
  const { b, c, s, params } = g,
    prev = c.pose
  const cpuPrev = g.cpu?.c.pose
  if (r) playCPU(g, 'cpu')
  if (r?.watch) playCPU(g, 'you')
  else if (g.motion?.timingControlled) stepTimed(g, input)
  else if (g.motion) stepRecorded(g, input)
  else {
    if (input.moveAssist || g.footwork) input = assistMovement(g, input)
    if (g.assist)
      prepare(g, r && r.turn === 'you' && g.release === g.tick ? { ...input, feed: true } : input)
    else {
      move(b, input, c.arm)
      swing(c, b, input, params)
    }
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
  if (!g.hits.length && (!r || r.turn === 'you')) {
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
  const far = r?.turn === 'cpu'
  let contact
  if (g.lock <= 0 && !(r && s.invalid)) {
    if (far && Math.min(p.z, s.p.z) <= 0) contact = opponentContact(cpuPrev, g.cpu.c.pose, p, s.p)
    else if (!far && (!r || Math.max(p.z, s.p.z) >= 0)) contact = sweep(prev, c.pose, p, s.p)
  }
  if (!contact && !bounds) {
    if (
      (r ? p.z * s.p.z < 0 : p.z >= 0 && s.p.z < 0 && g.hits.length) &&
      (s.p.y < 0.8 || Math.abs(s.p.x) > 3.05)
    )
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
      if (far) react(g.cpu.c, { point: turn(hit.point), impulse: turn(hit.impulse) }, params)
      else react(c, hit, params)
      hit.time = (g.tick - (far ? g.cpu.release : g.release) + t) * dt
      hit.tick = g.tick
      if (r) {
        r.shots++
        r.turn = far ? 'you' : 'cpu'
        r.last = hit
        s.net = false
        if (far) {
          g.cpu.hits.push(hit)
          g.closest = null
          if (!r.watch) {
            g.hits = []
            g.pull = null
            g.release = g.tick + 1
          }
        } else g.hits.push(hit)
        if (!far || r.watch) chase(g)
      } else g.hits.push(hit)
      g.event = hit.kind
      g.lock = 0.012
    }
  } else {
    bounce(s, bounds)
    g.event = bounds.kind
    if (s.down) {
      g.result = r ? finishPoint(g) : floorResult(s, g.hits.length)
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
