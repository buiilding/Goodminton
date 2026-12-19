import { add, sub, v, dt, ramp, ease, clamp, front } from './math.js'

// Classify the incoming flight once, in the receiver's court coordinates.
// Keep the side relative to the initial stance throughout the approach.
export function readFlight(path, b, sample) {
  const net = path.findIndex((p) => p.z >= 0)
  if (net < 1 || path[net].y < 1.51) return
  const crossing = sub(path[net], path[net - 1]).divideScalar(sample)
  const descending = (height) => path.findLast((p) => p.y >= height)
  const high = descending(2.12)
  const low = descending(1.08)
  if (high && high.z > 4.55 && high.x - b.p.x > 0.32 && high.x > 0.2) return 'overhead'
  if (low && low.z > 0 && low.z < 1.95 && low.x < b.p.x - 0.45 && low.z < b.p.z - 0.35)
    return 'forecourt'
  if (crossing.z > 9 && crossing.y < -1.15 && low?.z > 2 && low.z < 5.6) return 'defense'
}

// All phase times are local to the incoming shot. The wind-up can last
// much longer than the final stroke. Only the user's stroke unwinds the torso.
export function coordinate(g, time, incoming) {
  const { b, assist: a } = g
  if (!a.pattern && !b.technique) return
  const stroke = a.stroke
  const remaining = stroke ? stroke.start + stroke.lead - time : a.contact - time
  const active = a.pattern && (incoming || stroke) && remaining > -0.38
  if (!active && !b.technique) return
  if (active && (b.technique?.release !== g.release || b.technique?.kind !== a.pattern)) {
    b.technique = { release: g.release, weight: 0, stride: 0, gaze: front.clone() }
  }
  const t = b.technique
  const kind = active ? a.pattern : t.kind
  const rear = kind === 'overhead'
  const net = kind === 'forecourt'
  const hold = rear ? 0.06 : 0.11
  const fade = active ? ramp(-0.38, -hold, remaining) : 0
  t.weight += (fade - t.weight) * ease(fade ? 18 : 14, dt)
  if (!active && t.weight < 0.001) {
    delete b.technique
    return
  }
  t.kind = kind
  if (!active) {
    t.phase = 'recover'
    t.releasePlant = true
    return
  }
  const point = stroke?.point ?? a.point
  const delta = sub(point, b.p)
  delta.y = 0
  const distance = delta.length()
  const moving = b.u.dot(delta) > 0.1
  const approach = g.footwork?.goal
  const gap = approach ? approach.distanceTo(b.p) : Math.max(0, distance - 0.8)
  const margin = remaining - gap / 4.5 - b.u.length() / 15.5
  if (remaining > 0.3 || t.rushed == null) t.rushed = ramp(0.23, -0.09, margin)
  t.remaining = remaining
  t.time = time
  t.side ??= Math.sign(delta.x) || 1
  t.direction = delta.normalize()
  if (g.s) t.gaze.lerp(sub(g.s.p, b.head).normalize(), ease(17, dt)).normalize()
  t.load =
    ramp(0.48, 0.2, remaining) *
    (kind === 'defense' ? ramp(-0.16, 0, remaining) : ramp(-0.035, 0.14, remaining))
  t.rotate = stroke ? ramp(0.175, -0.045, remaining) : 0
  t.throw = stroke ? ramp(0.122, -0.065, remaining) : 0
  t.raise = ramp(1.16, 0.53, remaining)
  // Finish a player-driven approach with a reaching step. No impulse,
  // steering or extension of the root's range. E remains a full lunge.
  if (net && !t.plant && moving && distance < 2.12 && remaining < 0.49 && remaining > 0) {
    t.plant = t.direction.clone()
    t.plantTime = time
    t.duration = clamp(remaining - 0.025, 0.135, 0.39)
  }
  if (
    kind === 'defense' &&
    approach &&
    !t.block &&
    b.mode === 'ready' &&
    remaining < 0.37 &&
    remaining > 0.13 &&
    b.u.x * t.side > 0.01 &&
    Math.abs(approach.x - b.p.x) < 0.85 &&
    Math.abs(approach.z - b.p.z) < 0.42
  ) {
    const foot = b.feet.find((f) => f.side === t.side)
    t.block = { start: foot.p.clone(), duration: clamp(remaining - 0.044, 0.14, 0.24), age: 0 }
  }
  if (t.block) {
    if (b.mode !== 'ready' || b.u.x * t.side < -0.1 || !approach) t.block.cancelled = true
    t.block.age += dt
  }
  if (t.plant) {
    const away = b.u.dot(t.plant) < -0.2 || b.u.dot(t.direction) < -0.2
    if (away || b.mode !== 'ready') t.releasePlant = true
    const extension = t.releasePlant ? 0 : ramp(0, t.duration, time - t.plantTime)
    t.stride += (extension - t.stride) * ease(34, dt)
  }
  t.phase =
    remaining < -hold
      ? 'recover'
      : stroke && remaining < 0.15
        ? 'strike'
        : net && t.stride > 0.1
          ? 'lunge'
          : rear && time < 0.23
            ? 'pivot'
            : moving && gap > 0.3
              ? 'approach'
              : 'load'
}

// Joint targets expressed relative to the shoulder. Stay compact while
// travelling. Release control to the existing torque-limited swing on input.
export function carryRacket(b, goal) {
  const t = b.technique
  if (!t || t.weight < 0.01 || t.remaining < -0.02) {
    goal.hand = goal.axis = goal.normal = null
    return
  }
  let hand, axis
  if (t.kind === 'overhead') {
    const lift = t.raise
    hand = v(0.27, 0.12 + lift * 0.22, -0.17 + lift * 0.26)
    axis = v(-0.09, 1, -0.16 + lift * 0.52)
  } else if (t.kind === 'forecourt') {
    const reach = t.stride
    hand = v(-0.23 - reach * 0.1, -0.095, -0.36 - reach * 0.12)
    axis = v(-0.68, 0.42 - reach * 0.46, -0.66)
  } else {
    hand = v(-0.15 + 0.085 * t.side, -0.19, -0.48)
    axis = v(0.36 * t.side, 0.58, -0.65)
  }
  goal.hand = add(b.shoulder, hand)
  goal.axis = axis.normalize()
  goal.normal = null
}

// The pelvis opens first. The chest stays coiled until the final acceleration.
export function posture(b) {
  const t = b.technique
  if (!t || b.mode === 'dive') return
  const { weight, load, stride, rotate, throw: swing, rushed, raise } = t
  if (t.kind === 'overhead') {
    const reach = raise * (1 - swing)
    return {
      weight,
      hip: 0.94 - 1.24 * rotate,
      chest: 1.08 + 0.31 * raise - 1.73 * swing,
      halfWidth: 0.32,
      sink: 0.064 * load * (1 - rushed),
      shift: v(0.02, 0, 0.085 * load - 0.075 * rotate),
      tilt: v(-0.055 * reach, 0, 0.086 * reach - 0.105 * swing),
      free: v(-0.18 + 0.2 * reach, 0.02 + 0.45 * reach - 0.25 * swing, -0.45 + 0.19 * swing),
    }
  }
  if (t.kind === 'forecourt') {
    const d = b.mode === 'lunge' ? b.dir : (t.plant ?? t.direction)
    const reach = Math.max(stride, b.reach)
    return {
      weight,
      hip: -0.61 - 1.05 * reach,
      chest: -0.89 - 0.92 * reach,
      halfWidth: 0.23,
      sink: 0.056 + 0.19 * stride,
      shift: d.clone().multiplyScalar(0.095 * stride),
      tilt: d.clone().multiplyScalar(0.095 + 0.14 * reach),
      free: v(-0.24, -0.12, 0.21).lerp(v(0.3, 0.08, 0.55), reach),
    }
  }
  return {
    weight,
    hip: 0,
    chest: 0.22 * t.side,
    halfWidth: 0.405,
    sink: 0.128 + 0.057 * load,
    shift: v(t.side * 0.095 * load, 0, 0),
    tilt: v(t.side * 0.063 * load, 0, -0.16),
    free: v(-0.43, -0.15, -0.15 + 0.31 * load),
  }
}

// Set landing locations in world space. The leg solver remains responsible
// for reach, contact locking and the supported height of the pelvis.
export function stepTarget(b, f, goal, hips, pose) {
  const t = b.technique
  const side = f.side
  const target = add(b.p, hips, side * pose.halfWidth)
  if (t.kind === 'forecourt' && t.plant && !t.releasePlant) {
    const long = add(b.p, t.plant, side > 0 ? 0.54 : -0.59)
    long.x += side * 0.04
    target.lerp(long, side < 0 ? 1 : ramp(0, 0.48, t.stride))
  }
  if (t.kind === 'defense' && side === t.side) target.x += side * t.load * 0.095
  if (t.kind === 'overhead') {
    target.z += side * (0.08 - 0.24 * t.rotate)
    if (b.u.z > 0.3) {
      // Right foot opens, then the left closes the distance in a chassé.
      const gather = ramp(0.5, 3.8, b.u.length())
      target.addScaledVector(hips, side > 0 ? 0.055 * gather : 0.18 * gather)
    }
  }
  goal.lerp(target, pose.weight)
}

// Commit once, from a supported left foot, to a single right heel strike.
// A reversal or explicit action immediately gives control back to normal gait.
export function finishLunge(b, f) {
  const t = b.technique
  if (
    !t?.plant ||
    t.releasePlant ||
    b.mode !== 'ready' ||
    t.weight < 0.65 ||
    t.remaining < -0.11 ||
    t.remaining > 0.36
  )
    return false
  const [left, right] = b.feet
  if (!t.takeoff) {
    if (!left.planted || t.remaining < 0.12) return false
    t.takeoff = right.p.clone()
    t.flight = Math.max(0.135, t.remaining - 0.034)
    t.lift = t.time
  }
  if (f === left) {
    // Allow the trailing shoe to roll over and drag when the leg runs out.
    const back = sub(left.p, b.p)
    back.y = 0
    if (back.length() > 0.62 || !left.planted) {
      left.planted = false
      left.p.copy(b.p).add(back.clampLength(0, 0.62))
      left.p.y = 0.083 + 0.045 * t.stride * ramp(-0.11, -0.025, t.remaining)
    }
    return true
  }
  const phase = clamp((t.time - t.lift) / t.flight)
  if (phase < 1 || !f.planted) {
    const landing = add(b.p, t.plant, 0.54)
    landing.x += 0.04
    landing.y = 0.083
    f.p.lerpVectors(t.takeoff, landing, ramp(0, 1, phase))
    f.p.y += 0.136 * Math.sin(Math.PI * phase)
    f.planted = phase === 1
    f.start = null
  }
  f.pitch = 0.38 * ramp(0.45, 0.95, phase) * ramp(-0.048, 0.035, t.remaining)
  return true
}

// On a short defensive push the outside foot receives the body once.
// Only use the player's actual travel for reach, even after a late split.
export function blockStep(b, f) {
  const t = b.technique
  const block = t?.block
  if (!block || block.cancelled || t.phase === 'recover' || b.mode !== 'ready') return false
  if (f.side !== t.side) {
    if (f.start || f.p.y > 0.084) return false
    const trail = sub(f.p, b.p)
    trail.y = 0
    if (trail.length() > 0.59) {
      f.planted = false
      f.p.copy(b.p).add(trail.setLength(0.59))
      f.p.y = 0.083
    }
    return true
  }
  const phase = clamp(block.age / block.duration)
  if (phase < 1 || !f.planted || block.age <= dt) {
    const end = add(b.p, v(0.51 * t.side, 0.083, -0.045))
    f.p.lerpVectors(block.start, end, ramp(0, 1, phase))
    f.p.y += 0.092 * Math.sin(Math.PI * phase)
    f.planted = phase === 1
    f.start = null
  }
  return true
}
