import { acceleration, deceleration, runSpeed } from './body.js'
import { predictFlight } from './landing.js'
import { dt, ramp, sub, v } from './math.js'

// Estimate a run with acceleration, optional cruising and a full stop.
// The body solver still handles each step, including landing and balance.
function travelTime(b, delta) {
  const distance = delta.length()
  if (!distance) return 0
  const speed = runSpeed(delta.z / distance)
  const initial = b.u.dot(delta) / distance
  const peak = Math.min(
    speed,
    Math.sqrt((2 * distance + initial ** 2 / acceleration) / (1 / acceleration + 1 / deceleration)),
  )
  const runUp = (peak ** 2 - initial ** 2) / (2 * acceleration)
  const cruise = Math.max(0, distance - runUp - peak ** 2 / (2 * deceleration))
  return Math.max(0, peak - initial) / acceleration + cruise / peak + peak / deceleration
}

// Accept the nearest WASD heading and its neighbors. Players also read
// the shuttle and its landing circle, which can be offset from their feet.
const headingLimit = Math.cos((70 * Math.PI) / 180)
const reviewTicks = Math.round(0.05 / dt)

function toward(direction, dx, dz) {
  return direction.x * dx + direction.z * dz > headingLimit * Math.hypot(dx, dz)
}

// Find the best playable contact first. A nearby alternative along the
// same flight can suit a sideways step better than a diagonal.
function stance(g, direction) {
  const { b, s, params } = g
  const path = predictFlight(s, params.L, g.tick - 1)
  const floor = path.at(-1)?.p
  if (!floor) return null
  const towardLanding = toward(direction, floor.x - b.p.x, floor.z - b.p.z)
  let best = Infinity
  let aligned = Infinity
  let choice = null
  for (const { p, tick } of path) {
    if (p.z < 0.08 || p.y < 0.35 || p.y > 2.5 || Math.abs(p.x) > 3.5 || p.z > 7.2) continue
    const high = ramp(1.55, 2.1, p.y)
    const backhand = ramp(-0.15, -0.55, p.x - b.p.x) * (1 - high)
    const side = 0.32 - 0.68 * backhand
    const target = v(p.x - side, 0, p.z + 0.4 - 0.1 * high)
    const delta = sub(target, b.p)
    const time = (tick - g.tick + 1) * dt
    const late = Math.max(0, travelTime(b, delta) + 0.09 - time)
    const cost = (p.y - 2.14) ** 2 + 0.09 * delta.lengthSq() + 12 * late ** 2
    best = Math.min(best, cost)
    if (cost >= aligned) continue
    const direct = toward(direction, delta.x, delta.z)
    const readingFlight = towardLanding || toward(direction, p.x - b.p.x, p.z - b.p.z)
    const progress = direction.dot(delta)
    // For a shuttle already within reach, pressing toward its landing
    // spot should brake the player instead of running past the cork.
    if (!direct && (!readingFlight || (progress <= 0 && delta.length() > 0.35))) continue
    aligned = cost
    choice = { goal: progress <= 0 ? b.p.clone() : target, meet: tick }
  }
  return aligned <= best + 0.32 ? choice : null
}

export function assistMovement(g, input) {
  const { x = 0, z = 0 } = input
  const { b, s, rally, release, params } = g
  let plan = g.footwork
  if (!input.moveAssist || (!x && !z) || input.action || !s || s.invalid) {
    g.footwork = null
    return input
  }
  const incoming = !s.down && !g.hits.length && (!rally || rally.turn === 'you')
  const same = plan && plan.release === release && plan.x === x && plan.z === z
  if (!incoming) {
    // Keep a held direction from restarting a sprint through the stroke.
    if (same && plan.goal) return { ...input, x: 0, z: 0 }
    g.footwork = null
    return input
  }
  if (!same || plan.drag !== params.L || plan.net !== s.net) {
    plan = { release, x, z, drag: params.L, net: s.net, goal: null, review: g.tick }
    g.footwork = plan
  }
  if (g.tick >= (plan.review ?? 0)) {
    plan.review = g.tick + reviewTicks
    const delta = plan.goal && sub(plan.goal, b.p)
    // Recheck a rejected direction while held. If a turn or landing
    // delayed the run, look for a later take. Keep settled feet planted.
    const remaining = plan.meet == null ? 0 : (plan.meet - g.tick) * dt
    const delayed =
      delta && delta.length() > 0.18 && remaining > 0.18 && travelTime(b, delta) > remaining + 0.04
    if (!delta || (delayed && !g.assist?.stroke)) {
      const choice = stance(g, v(x, 0, z).normalize())
      if (choice) Object.assign(plan, choice)
    }
  }
  if (!plan.goal) return input
  const delta = sub(plan.goal, b.p)
  const distance = delta.length()
  // Momentum can carry the feet across the target on a reversal. Finish
  // the correction while the original keys are still held.
  if (distance < 0.01) return { ...input, x: 0, z: 0 }
  // v² = 2ad, reserving some braking capacity for lateral corrections.
  const speedLimit = Math.min(Math.sqrt(2 * deceleration * 0.88 * distance), 18 * distance)
  return { ...input, x: delta.x, z: delta.z, speedLimit }
}
