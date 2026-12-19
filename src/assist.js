import { centerPad, movePad, updateAim, padPose } from './courtPad.js'
import { v, sub, add, clamp, ramp, dt, ease } from './math.js'
import { translate } from './flight.js'
import { netWeight, netPose } from './net.js'
import { readFlight, coordinate, carryRacket } from './technique.js'
import { move } from './body.js'
import { swing, spec } from './arm.js'

// Times are in simulation seconds. The shaft and hand servos trail the request.
const drive = 0.112,
  swingLead = drive + 0.011,
  sample = 4 * dt
const historyTicks = Math.round(0.125 / dt)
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
  a.pattern = readFlight(a.path, g.b, sample)
}
// Prefer a high interception slightly in front of the racket shoulder.
// This is an arm request only. The player may be metres out of reach.
function plan({ assist: a, b, pad, footwork, release }) {
  let best = Infinity
  const height = b.shoulder.y + 0.73
  // Use the same contact clock as a committed approach, including late pickups.
  const meet = a.pattern && footwork?.goal ? (footwork.meet - release) * dt : a.meet
  const chosen =
    meet == null ? null : clamp(Math.round((meet - a.start) / sample), 0, a.path.length - 1)
  const end = chosen == null ? a.path.length : chosen + 1
  for (let i = chosen ?? 0; i < end; i++) {
    const p = a.path[i]
    const depth = b.p.z - p.z
    const side = p.x - b.p.x - 0.18
    const cost = (p.y - height) ** 2 + 2.8 * (depth - 0.29) ** 2 + 0.52 * side ** 2
    if (cost < best) {
      best = cost
      a.point = p
      a.approach = i ? sub(p, a.path[i - 1]).divideScalar(sample) : v()
      a.contact = a.start + i * sample
      // Low, fast passes call for a compact preparation.
      a.lead = pad
        ? 0.216 + 0.034 * ramp(0.72, 1.3, a.contact)
        : 0.16 + 0.074 * ramp(0.72, 1.3, a.contact)
      a.cue = a.contact - a.lead
    }
  }
}
// Absorb some timing error in the duration of the wind-up. The final
// wrist acceleration still has to happen in real time.
function startStroke(a, time, aim, span, pad = false) {
  const timing = time - a.cue
  // Keep more of a slightly late gesture available for reading. Very late
  // strokes run out of preparation and have to start the wrist arc at once.
  const slack = Math.min(0.012, span * 0.5) * ramp(0, 0.06, timing)
  const catchUp = timing < 0 ? 0.67 * timing : Math.max(0.44 * timing, timing - 0.048)
  // An early Court pad gesture can only stretch the wind-up a little.
  // Compact preparations have less room to wait than full overheads.
  const extra = pad ? 0.008 + 0.034 * ramp(0.72, 1.3, a.contact) : 0.126
  const lead = clamp(a.lead - catchUp + slack, swingLead, a.lead + extra)
  const meet = time + lead
  return {
    start: time,
    lead,
    aim,
    span,
    lastMotion: 0,
    speed: 0,
    point: a.point.clone(),
    // Keep an early swing near the prepared contact point. If the wrist
    // arrives first, it follows through while the shuttle is still approaching.
    intercept: clamp(meet, a.contact - (pad ? 0.015 : 0.09), a.contact + 0.116),
  }
}

// Guide the hand during preparation. Stop correcting before impact so
// the racket still has to travel through the shuttle under its own momentum.
function adjustReach(stroke, s, time, drag) {
  const remaining = stroke.intercept - time
  if (remaining < 0.038 || time - stroke.start > stroke.lead - 0.038) return
  const f = { p: s.p.clone(), u: s.u.clone() }
  const steps = Math.ceil(remaining / sample)
  for (let i = 0; i < steps; i++) translate(f, remaining / steps, drag)
  stroke.incoming = f.u
  stroke.point.add(
    sub(f.p, stroke.point)
      .multiplyScalar(ease(65, dt))
      .clampLength(0, 7 * dt),
  )
}

function gesture(a, input, gain, incoming, time) {
  const motion = v(input.dx ?? 0, -(input.dy ?? 0)).multiplyScalar(gain)
  if (!incoming) return motion
  if (!a.stroke) {
    // Start at the bottom of the draw. Keep lateral motion that precedes
    // the upward component, even when the two arrive in separate frames.
    if (motion.y < 0) a.samples = []
    else if (a.samples.length || motion.lengthSq()) a.samples.push(motion)
    if (a.samples.length > historyTicks) a.samples.shift()
    while (a.samples.length && !a.samples[0].lengthSq()) a.samples.shift()
    const sum = v()
    for (const d of a.samples) sum.add(d)
    // Finger taps have a smaller run-up than overhead strokes.
    const scale = 1 - 0.5 * netWeight(a.point)
    if (sum.y < 6 * scale || sum.length() < 10 * scale) return motion
    a.stroke = startStroke(a, time, sum, a.samples.length * dt)
    a.samples = []
  }
  const stroke = a.stroke
  const age = time - stroke.start
  // Once the hand stops or draws back, ignore any recovery movement.
  stroke.reverse = Math.max(0, (stroke.reverse ?? 0) - motion.y)
  if (age - stroke.lastMotion > 0.04 || stroke.reverse > 3) stroke.finished = true
  if (
    age > 0 &&
    !stroke.finished &&
    age < Math.min(0.2, stroke.lead - 0.026) &&
    motion.lengthSq()
  ) {
    stroke.aim.add(motion)
    stroke.lastMotion = age
  }
  if (age < stroke.lead - 0.026) {
    // A short finger flick can generate power without a long mouse stroke.
    // Retain a floor on the duration to limit isolated input spikes.
    const minSpan = 0.085 - 0.033 * netWeight(a.point)
    const duration = Math.max(minSpan, stroke.span + stroke.lastMotion)
    stroke.speed = stroke.aim.length() / duration
  }
  return motion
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

export function prepare(g, input, receiving = true) {
  const { assist: a, b, c, s, params } = g
  const time = (g.tick - (g.release ?? 0)) * dt
  const incoming =
    receiving && s && !s.down && !g.hits.length && (!g.rally || g.rally.turn === 'you')
  if (input.feed) a.trim.set(0, 0, 0)
  a.face += ((input.face ?? 0) - a.face) * ease(40, dt)
  // On a soft pickup, keep the racket compact until the shuttle has
  // separated. Returning to the extended ready pose too soon can hit it twice.
  const hold = a.stroke && g.hits.length ? 0.22 * netWeight(a.stroke.point) : 0
  if (input.feed || (a.stroke && time - a.stroke.start > a.stroke.lead + 0.215 + hold)) {
    // Also cover a new feed interrupting recovery. A fresh pre-aim survives.
    if (g.pad && a.stroke) centerPad(g.pad)
    a.stroke = null
    a.samples = []
  }
  if (incoming && !a.stroke) {
    if (input.feed || a.drag !== params.L || a.net !== s.net) {
      forecast(g, time)
      plan(g)
    } else if (g.tick % 8 === 0 && (time < a.cue - 0.12 || (a.pattern && g.footwork?.goal))) plan(g)
  }
  let motion = v()
  if (g.pad) {
    if (movePad(g, input, time, incoming)) a.stroke = startStroke(a, time, v(), dt, true)
    updateAim(g, time, input)
  } else motion = gesture(a, input, params.sensitivity, incoming, time)
  coordinate(g, time, incoming)
  const ready =
    incoming && (!g.pad || g.pull === null) && time > a.cue - 0.68 && time < a.cue + 0.24
  const stroke = a.stroke,
    goal = a.goal
  if (!g.pad && a.phase === 'ready' && (ready || stroke)) {
    // Preserve small corrections to the prepared contact point. Larger
    // movements still change the free racket position before preparation.
    a.trim.copy(c.target).sub(neutral).multiplyScalar(0.075).clampLength(0, 0.065)
  }
  goal.limit = stroke && time - stroke.start < stroke.lead + 0.095 ? null : 10
  if (stroke && a.pattern && time - stroke.start < stroke.lead - 0.09) goal.limit = 20
  if (!ready && !stroke) {
    if (a.phase !== 'ready') c.target.copy(neutral)
    a.phase = 'ready'
    a.stretch.lerp(v(), ease(14, dt))
    goal.axis = goal.hand = goal.normal = null
    move(b, input, c.arm, a.stretch)
    if (incoming && a.pattern && g.pull == null) carryRacket(b, goal)
    swing(c, b, g.pad ? {} : input, params, false, goal)
    return
  }
  const age = stroke ? time - stroke.start : 0
  a.phase = stroke ? (age < stroke.lead ? 'swing' : 'follow') : 'prepare'
  if (stroke && incoming) {
    if (age === 0) g.pull = stroke.start
    adjustReach(stroke, s, time, params.L)
  } else if (!stroke) {
    a.trim.addScaledVector(motion, 0.00042).clampLength(0, 0.075)
  }
  // The preparatory motion has variable length. Zero marks the start of
  // the forward wrist arc, which has the same duration for every swipe.
  const arcTime = stroke ? age - stroke.lead + swingLead : 0
  requestPose(g, arcTime, input)
  swing(c, b, {}, params, false, goal)
}

function requestPose(g, age, input) {
  const { assist: a, b, c } = g
  const { stroke, goal } = a
  // Let the wrist unwind most of the setup offset through the forward stroke.
  const point = add(stroke?.point ?? a.point, a.trim, 1 - 0.86 * ramp(0, 0.09, age))
  const rel = sub(point, b.p)
  const high = ramp(1.35, 2.1, rel.y - b.air)
  const wind = 1 - ramp(0, 0.15, age)
  c.target.set(clamp(rel.x, -0.9, 0.9) * wind, high * (wind * 1.26 + 0.1), 0)
  const reach = v(rel.x - 0.18, 0, rel.z + 0.25)
    .multiplyScalar(0.27)
    .clampLength(0, 0.19)
  a.stretch.lerp(reach, ease(20, dt))
  move(b, input, c.arm, a.stretch)
  if (!stroke && a.pattern) {
    carryRacket(b, goal)
    return
  }
  if (g.pad && stroke) {
    Object.assign(goal, padPose(g, point, age - drive, a.face))
    return
  }
  const yaw = stroke?.aim.clone().normalize().x ?? 0
  // A forward contact closes the face, late contact opens it. A low
  // scoop and a gentle wrist action naturally keep the face more open.
  const face = (a.face < 0 ? 0.27 : 0.219) * a.face
  const contactDepth = clamp((rel.z + 0.18) * 0.6, -0.17, 0.19)
  const touch = (0.14 + 0.12 * yaw ** 2) * (1 - ramp(300, 800, stroke?.speed ?? 0))
  const scoop = 0.35 * ramp(2.05, 0.93, rel.y - b.air)
  const pitch = 0.18 + face + contactDepth + touch + scoop
  // A shorter swing needs more face rotation for the same lateral placement.
  // Compensate for the right-handed overhead grip on straight swipes.
  const soft = 1 - ramp(300, 1450, stroke?.speed ?? 0)
  const steering = (0.319 + 0.146 * soft) * yaw - (0.061 + 0.024 * soft) * high
  const forward = v(steering, Math.tan(pitch), -1).normalize()
  // The shaft and string normal turn together in the swing plane.
  // Project the reach so the two stay perpendicular throughout the arc.
  const radius = sub(point, b.shoulder)
  radius.addScaledVector(forward, -radius.dot(forward))
  if (radius.lengthSq() < 0.001) radius.set(1, 0, 0).addScaledVector(forward, -forward.x)
  radius.normalize()
  // Begin drawing the wrist back as soon as the swipe registers.
  const coil = stroke && age < 0 ? Math.min(0.22, -age * 5, (age + stroke.lead - swingLead) * 5) : 0
  const theta = stroke ? arc(Math.max(0, age), stroke.speed) - coil : -1.08
  const sin = Math.sin(theta),
    cos = Math.cos(theta)
  goal.axis = add(radius.clone().multiplyScalar(cos), forward, sin)
  goal.normal = add(forward.clone().multiplyScalar(cos), radius, -sin)
  goal.hand = add(point, radius, -spec.head).addScaledVector(forward, 0.14 * sin)
  const weight = netWeight(point)
  if (weight > 0) {
    const compact = netPose(
      point,
      b,
      stroke,
      age - drive,
      yaw,
      face,
      stroke?.incoming ?? a.approach,
    )
    goal.hand.lerp(compact.hand, weight)
    goal.axis.lerp(compact.axis, weight).normalize()
    goal.normal.lerp(compact.normal, weight).normalize()
  }
}
