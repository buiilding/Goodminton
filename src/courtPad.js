import { v, clamp, dt, sub, add, ramp } from './math.js'
import { gravity, netTop, cork } from './flight.js'
import { spec } from './arm.js'

// Normalized pad coordinates, +Y away from the player. Pointer lock supplies
// relative motion, so the cursor stays put across feeds and footwork.
export const trailTicks = Math.round(0.75 / dt)
export const gapTicks = Math.round(0.1 / dt)
const speedTicks = Math.round(0.1 / dt)
export function createPad() {
  return { cursor: v(), trail: [], held: false, motion: [], last: -gapTicks, mark: null }
}
export function destination(pos) {
  return v(pos.x * 2.4, 0, -(3.55 + 2.85 * pos.y))
}
function trace(pad, tick, motion) {
  const p = pad.cursor,
    trail = pad.trail
  if (!trail.length || tick - pad.last > gapTicks) trail.push({ p: p.clone(), tick: tick - 1 })
  p.x = clamp(p.x + motion.x / 150, -1, 1)
  p.y = clamp(p.y + motion.y / 115, -1, 1)
  // Keep a short, bounded history with the latest endpoint at full precision.
  if (trail.length >= 2 && tick - trail.at(-2).tick < 4) trail.pop()
  trail.push({ p: p.clone(), tick })
  pad.last = tick
}

// Track the last 100 ms of deliberate motion. Net displacement lets
// back-and-forth jitter cancel out instead of adding power.
export function movePad(g, input, time, lead) {
  const { pad, assist: a, tick } = g
  if (input.feed || (!a.stroke && (input.dx || input.dy || input.centerPad || input.hold)))
    pad.mark = null
  if (input.centerPad) {
    pad.cursor.set(0, 0, 0)
    pad.trail = []
    pad.motion = []
  }
  const motion = v(input.dx ?? 0, -(input.dy ?? 0)).multiplyScalar(g.params.sensitivity)
  if (motion.lengthSq()) trace(pad, tick, motion)
  while (pad.trail.length && tick - pad.trail[0].tick > trailTicks) pad.trail.shift()

  // Losing focus cancels a hold. Only an explicit up event can swing.
  if (a.stroke || !(input.hold || (input.release && pad.held))) {
    pad.held = false
    pad.motion.length = 0
    return
  }
  pad.held = true
  if (motion.lengthSq()) pad.motion.push({ tick, motion })
  while (pad.motion.length && tick - pad.motion[0].tick >= speedTicks) pad.motion.shift()
  if (!input.release) return

  const delta = v()
  for (const sample of pad.motion) delta.add(sample.motion)
  pad.motion.length = 0
  pad.held = false
  pad.mark = pad.cursor.clone()
  // The release starts the forward arc immediately. Keep its duration
  // fixed and bound how far the arm can chase an early or late contact.
  a.stroke = {
    start: time,
    lead,
    point: a.point.clone(),
    face: a.face,
    speed: delta.length() / (speedTicks * dt),
    target: destination(pad.mark),
    intercept: clamp(time + lead, a.contact - 0.055, a.contact + 0.055),
  }
}

// In horizontal distance x, slope changes by -g/vx² per metre and
// d(log vx)/dx = -sqrt(1+slope²)/L. Iterate the path length to estimate
// the racket request for two heights (the tape crossing and floor).
export function launchRequest(point, target, speed, face, L) {
  const d = sub(target, point)
  d.y = 0
  // A tight tumbling return from net height isn't reachable from the
  // baseline with the same wrist action. Leave room for the drop to fall.
  const depth = -target.z + 0.64 * ramp(1.7, 3.5, point.z) * ramp(2.6, 0.7, -target.z)
  d.z = -depth - point.z
  const range = Math.max(0.2, d.length())
  const fraction = clamp(point.z / (point.z + depth), 0.04, 0.96)
  const cross = range * fraction
  const aggressive = clamp((speed - 300) / 1800)
  const deep = ramp(0.6, 6.5, -target.z)
  const bias = 0.18 * (1 - aggressive) + 0.22 * face
  const height = Math.max(
    netTop(point.x + d.x * fraction) +
      0.09 +
      0.19 * ramp(2, 3.5, point.z) +
      0.38 * deep +
      0.8 * bias,
    point.y + cross * (-0.17 + 0.35 * deep + bias),
  )
  const n = 32,
    slopes = new Float64Array(n)
  let slope = 0,
    k = 0
  for (let pass = 0; pass < 5; pass++) {
    let area = 0,
      drop = 0,
      atNet = 0,
      drag = 1
    for (let i = 0; i < n; i++) {
      const x0 = (i * range) / n,
        x1 = ((i + 1) * range) / n
      const dx = x1 - x0
      const half = Math.exp((dx * Math.hypot(1, slopes[i])) / L)
      const q = drag * half
      slopes[i] = clamp(slope - k * (area + (dx * q) / 2), -3, 3)
      if (x0 <= cross && x1 >= cross) {
        const h = cross - x0
        atNet = drop + h * (area + (h * q) / 2)
      }
      drop += dx * (area + (dx * q) / 2)
      area += dx * q
      drag *= half * half
    }
    k = Math.max(
      0.001,
      (height - point.y + (point.y - cork) * fraction) / (fraction * drop - atNet),
    )
    slope = (height - point.y + k * atNet) / cross
  }
  const horizontal = Math.sqrt(gravity / k)
  const velocity = d.setLength(horizontal)
  velocity.y = slope * horizontal
  return velocity.clampLength(0, 35)
}

export function padPose(g, point, age) {
  const { params, b, assist: a } = g
  // While held, prepare in the same plane as the requested return.
  const stroke = a.stroke ?? { target: destination(g.pad.cursor), speed: 0, face: a.face }
  const incoming = stroke.incoming ?? a.approach
  // Freeze the requested velocity through impact and follow-through.
  if (!stroke.intent || age < -0.025)
    stroke.intent = launchRequest(point, stroke.target, stroke.speed, stroke.face, params.L)
  const intent = stroke.intent
  // Approximate a centered string impact with tangential speed retention
  // and a nominal normal impulse. The actual hit is still solved in strike().

  const n = add(intent, incoming, -0.58).normalize()
  const velocity = incoming.dot(n) + sub(intent, incoming).dot(n) / 1.63
  if (!stroke.shoulder || age < -0.06) stroke.shoulder = b.shoulder.clone()
  const radius = sub(point, stroke.shoulder)
  const low = ramp(1.96, 1.52, point.y)
  radius.x *= 1 + 1.1 * low
  radius.y -= 0.13 * low
  radius.z = Math.min(radius.z, -0.13 * low)
  radius.addScaledVector(n, -radius.dot(n))
  if (radius.lengthSq() < 0.002) radius.set(-1, 0, 0).addScaledVector(n, n.x)
  radius.normalize()
  const handTravel = 0.14 - 0.04 * low
  const rate = velocity / (spec.head + handTravel)
  const phase = clamp(age, -0.075, 0.075)
  const angle = clamp(rate * phase, -1.48, 1.48)
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const axis = add(radius.clone().multiplyScalar(cos), n, sin)
  const normal = add(n.clone().multiplyScalar(cos), radius, -sin)
  // Lead the wrist with the hand. Start driving forward on release
  // even when the wrist is still at the limit of its backswing.
  const draw = (1 - low) * 0.065 * (1 - ramp(-0.112, -0.046, age))
  const hand = add(point, radius, -spec.head).addScaledVector(n, handTravel * sin - cork - draw)
  const withdrawal = (1 - ramp(-0.122, -0.056, age) + ramp(0.07, 0.21, age)) * low
  hand.y -= withdrawal * 0.2
  hand.x += withdrawal * 0.205
  return { axis, normal, hand }
}
