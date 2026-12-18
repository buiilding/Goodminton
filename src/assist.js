import { v, sub, add, clamp, ramp, dt, ease } from './math.js'
import { translate } from './flight.js'
import { move } from './body.js'
import { swing, spec } from './arm.js'

// Times are in simulation seconds. The shaft and hand servos trail the request.
const drive = 0.112,
  lead = drive + 0.011,
  sample = 4 * dt
const speedWindow = 24
const neutral = v(0.19, 0.41)
export function createAssist(b, c) {
  return {
    phase: 'ready',
    face: 0,
    trim: v(),
    stretch: v(),
    samples: [],
    goal: { offset: sub(c.pose.grip, b.shoulder), velocity: v() },
  }
}

// Cache the free flight only. A net deflection invalidates this estimate.
function forecast(g, time) {
  const { s, assist: a, params } = g
  const f = { p: s.p.clone(), u: s.u.clone() }
  a.path = []
  a.start = time
  a.drag = params.L
  a.net = s.net
  while (f.p.y > 0 && a.path.length < 600) {
    a.path.push(f.p.clone())
    translate(f, sample, params.L)
  }
}
// Prefer a high interception slightly in front of the racket shoulder.
// This is an arm request only. The player may be metres out of reach.
function plan(a, b) {
  let best = Infinity
  const height = b.shoulder.y + 0.73
  for (let i = 0; i < a.path.length; i++) {
    const p = a.path[i]
    const depth = b.p.z - p.z
    const side = p.x - b.p.x - 0.18
    const cost = (p.y - height) ** 2 + 2.8 * (depth - 0.29) ** 2 + 0.52 * side ** 2
    if (cost < best) {
      best = cost
      a.point = p
      a.cue = a.start + i * sample - lead
    }
  }
}
// One bounded adjustment to the prepared point when the swipe begins.
// The arc starts immediately, even outside this interval.
function commitPoint(a, time) {
  const j = clamp(
    (clamp(time, a.cue - 0.1, a.cue + 0.105) + lead - a.start) / sample,
    0,
    a.path.length - 1,
  )
  return a.path[Math.floor(j)].clone().lerp(a.path[Math.ceil(j)], j % 1)
}

function gesture(a, input, gain) {
  const motion = v(input.dx ?? 0, -(input.dy ?? 0)).multiplyScalar(gain)
  // Drawing back on the mousepad must not cancel the next forward swipe.
  if (motion.y < 0 && !a.stroke) a.samples = []
  else a.samples.push(motion)
  if (a.samples.length > speedWindow) a.samples.shift()
  const sum = v()
  for (const d of a.samples) sum.add(d)
  return { motion, sum, speed: sum.length() / (speedWindow * dt) }
}

// The wrist rolls through an arc. Gesture speed sets the requested angular
// velocity through the middle, while the physical arm limits acceleration.
function arc(age, speed) {
  const u = clamp(age / drive)
  const omega = 10.65 + 27.6 * clamp((speed - 310) / 1170)
  if (age <= drive) return -(1 - u) * (1.08 + (omega * drive - 1.08) * u * u)
  const t = age - drive
  return 1.45 * (1 - Math.exp((-omega * t) / 1.45))
}

export function prepare(g, input) {
  const { assist: a, b, c, s, params } = g
  const time = (g.tick - (g.release ?? 0)) * dt
  const incoming = s && !s.down && !g.hits.length
  if (input.feed) {
    a.stroke = null
    a.samples = []
    a.trim.set(0, 0, 0)
  }
  a.face += ((input.face ?? 0) - a.face) * ease(40, dt)
  if (a.stroke && time - a.stroke.start > 0.34) {
    a.stroke = null
    a.samples = []
  }
  if (incoming && !a.stroke) {
    if (input.feed || a.drag !== params.L || a.net !== s.net) {
      forecast(g, time)
      plan(a, b)
    } else if (g.tick % 8 === 0 && time < a.cue - 0.12) plan(a, b)
  }
  const { motion, sum, speed } = gesture(a, input, params.sensitivity)
  const ready = incoming && time > a.cue - 0.68 && time < a.cue + 0.24
  if (incoming && !a.stroke && sum.y > 5 && sum.y > 0.21 * Math.abs(sum.x)) {
    g.pull = time
    a.stroke = { start: time, point: commitPoint(a, time), speed, aim: sum.clone() }
  }
  const stroke = a.stroke,
    goal = a.goal
  if (a.phase === 'ready' && (ready || stroke)) {
    // Preserve small corrections to the prepared contact point. Larger
    // movements still change the free racket position before preparation.
    a.trim.copy(c.target).sub(neutral).multiplyScalar(0.075).clampLength(0, 0.065)
  }
  goal.limit = stroke && time - stroke.start < 0.23 ? null : 10
  if (!ready && !stroke) {
    if (a.phase !== 'ready') c.target.copy(neutral)
    a.phase = 'ready'
    a.stretch.lerp(v(), ease(14, dt))
    goal.axis = goal.hand = goal.normal = null
    move(b, input, c.arm, a.stretch)
    swing(c, b, input, params, false, goal)
    return
  }
  const age = stroke ? time - stroke.start : 0
  a.phase = stroke ? (age < lead ? 'swing' : 'follow') : 'prepare'
  if (stroke && age < lead && incoming) {
    stroke.speed = Math.max(stroke.speed, speed)
    if (motion.y > 0 && age > 0) stroke.aim.add(motion)
  } else if (!stroke) {
    a.trim.addScaledVector(motion, 0.00042).clampLength(0, 0.075)
  }
  requestPose(a, b, c, age, input)
  swing(c, b, {}, params, false, goal)
}

function requestPose(a, b, c, age, input) {
  const { stroke, goal } = a
  // Let the wrist unwind most of the setup offset through the forward stroke.
  const point = add(stroke?.point ?? a.point, a.trim, 1 - 0.75 * ramp(0, 0.09, age))
  const rel = sub(point, b.p)
  const high = ramp(1.35, 2.1, rel.y - b.air)
  const wind = 1 - ramp(0, 0.15, age)
  c.target.set(clamp(rel.x, -0.9, 0.9) * wind, high * (wind * 1.26 + 0.1), 0)
  const reach = v(rel.x - 0.18, 0, rel.z + 0.25)
    .multiplyScalar(0.27)
    .clampLength(0, 0.19)
  a.stretch.lerp(reach, ease(20, dt))
  move(b, input, c.arm, a.stretch)
  const yaw = stroke?.aim.clone().normalize().x ?? 0
  // A forward contact closes the face, late contact opens it. A low
  // scoop and a gentle wrist action naturally keep the face more open.
  const face = (a.face < 0 ? 0.27 : 0.219) * a.face
  const contactDepth = clamp((rel.z + 0.18) * 0.6, -0.17, 0.19)
  const touch = 0.14 * (1 - ramp(300, 800, stroke?.speed ?? 0))
  const scoop = 0.35 * ramp(2.05, 0.93, rel.y - b.air)
  const pitch = 0.18 + face + contactDepth + touch + scoop
  const forward = v(0.317 * yaw - 0.049 * high, Math.tan(pitch), -1).normalize()
  // The shaft and string normal turn together in the swing plane.
  // Project the reach so the two stay perpendicular throughout the arc.
  const radius = sub(point, b.shoulder)
  radius.addScaledVector(forward, -radius.dot(forward))
  if (radius.lengthSq() < 0.001) radius.set(1, 0, 0).addScaledVector(forward, -forward.x)
  radius.normalize()
  const theta = stroke ? arc(age, stroke.speed) : -1.08
  const sin = Math.sin(theta),
    cos = Math.cos(theta)
  goal.axis = add(radius.clone().multiplyScalar(cos), forward, sin)
  goal.normal = add(forward.clone().multiplyScalar(cos), radius, -sin)
  goal.hand = add(point, radius, -spec.head).addScaledVector(forward, 0.14 * sin)
}
