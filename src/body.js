import { v, sub, add, clamp, dt, ease, ramp, up, front } from './math.js'
import { posture, stepTarget, finishLunge, blockStep } from './technique.js'
import { gravity } from './flight.js'

// Analytic two-link IK. All endpoints supplied by the controller, never by the shuttle.
export function bend(a, b, pole, l1, l2) {
  const d = sub(b, a),
    r = Math.max(0.001, d.length())
  d.divideScalar(r)
  const k = clamp((l1 * l1 - l2 * l2 + r * r) / (2 * r), -l1, l1)
  const side = add(pole, d, -pole.dot(d))
  if (side.lengthSq() < 1e-9) side.set(1, 0, 0)
  const origin = add(a, d, k)
  const span = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  const desired = side.setLength(span)
  // The hinge moves on a circle about the end-to-end axis. Clamp to the
  // nearest floor-safe point on that circle without changing either length.
  const minY = 0.058 - origin.y
  if (desired.y < minY) {
    const vertical = add(up, d, -d.y)
    const height = clamp(minY / Math.max(1e-6, vertical.length()), -span, span)
    vertical.normalize()
    const lateral = v().crossVectors(d, vertical)
    const sign = desired.dot(lateral) < 0 ? -1 : 1
    desired.copy(vertical).multiplyScalar(height)
    desired.addScaledVector(lateral, sign * Math.sqrt(Math.max(0, span ** 2 - height ** 2)))
  }
  return origin.add(desired)
}
export function player() {
  const p = v(0, 0, 3.85)
  const feet = [-1, 1].map((side) => ({
    side,
    p: add(p, v(side * 0.29, 0.083, side * -0.05)),
    planted: true,
  }))
  return {
    p,
    u: v(),
    feet,
    air: 0,
    vy: 0,
    load: 0,
    landing: 0,
    turn: 0,
    hipTurn: 0,
    lean: v(),
    mode: 'ready',
    age: 1,
    dir: front.clone(),
    reach: 0,
    prone: 0,
    next: 1,
    delay: 0,
  }
}
export const acceleration = 10.8,
  deceleration = 15.5
export const runSpeed = (z) => 5.15 - Math.max(0, z) * 0.8

const durations = { lunge: 0.74, dive: 1.44 }
export function move(b, { x = 0, z = 0, action, speedLimit = Infinity }, intent, stretch) {
  const dir = v(x, 0, z).normalize()
  if (!b.u.lengthSq() && Math.abs(dir.x) > 0.5) b.next = Math.sign(dir.x)
  b.age += dt
  b.delay -= dt
  b.landing = Math.max(0, b.landing - dt)
  b.load = Math.max(0, b.load - dt / 0.16)
  if (b.age > durations[b.mode]) b.mode = 'ready'
  if (action && b.mode === 'ready' && !b.landing && b.delay <= 0) {
    b.mode = action
    b.age = 0
    b.load = 0
    b.dir = dir.lengthSq() ? dir.clone() : front.clone()
    if (action === 'jump' || action === 'split') {
      b.vy = action === 'jump' ? 3.02 : 0.89
      if (action === 'jump' && dir.lengthSq()) b.u.addScaledVector(dir, 1.1).clampLength(0, 5.85)
    } else if (action === 'dive') {
      b.vy = 1.03
      b.u.addScaledVector(b.dir, 3.6).clampLength(0, 5.85)
    } else if (action === 'lunge') {
      b.u.addScaledVector(b.dir, 1.45).clampLength(0, 5.8)
      b.lead = b.technique?.kind === 'forecourt' && b.dir.z < -0.35 ? 1 : b.dir.x < -0.45 ? -1 : 1
      const lead = b.feet.find((f) => f.side === b.lead)
      lead.takeoff = lead.p.clone()
    }
  }
  const dive = b.mode === 'dive',
    lunge = b.mode === 'lunge'
  const t = b.age
  b.prone = dive ? ramp(0, 0.36, t) * ramp(1.42, 0.56, t) : 0
  b.reach = lunge ? ramp(0, 0.29, t) * ramp(0.74, 0.31, t) : 0
  if (b.vy || b.air > 0) {
    b.vy -= gravity * dt
    b.air += b.vy * dt
    if (b.air <= 0) {
      b.air = 0
      b.vy = 0
      if (!dive) {
        b.load = b.mode === 'split' ? 1 : 0
        b.landing = b.load ? 0.055 : 0.17
        b.delay = 0.19
        b.mode = 'ready'
      }
    }
  } else {
    const top = Math.min(runSpeed(dir.z), speedLimit)
    let target = dir.clone().multiplyScalar(top)
    const braking = b.u.dot(sub(target, b.u)) < 0
    let force = (braking ? deceleration : acceleration) + b.load * 14
    if (b.landing > 0.055) force *= 0.37
    if (lunge) {
      target = b.dir.clone().multiplyScalar(4 * ramp(0.32, 0.09, t))
      force = t < 0.38 ? 18 : 6
    }
    if (dive) {
      target = v()
      force = 9
    }
    const dv = sub(target, b.u).clampLength(0, force * dt)
    b.u.add(dv)
    if (dir.lengthSq() && b.load > 0) b.load = Math.max(0, b.load - dv.length() * 0.17)
    b.lean.lerp(dv.multiplyScalar(0.012 / dt), ease(13, dt))
  }
  b.p.addScaledVector(b.u, dt)
  for (const [k, lo, hi] of [
    ['z', 0.24, 8.6],
    ['x', -4.65, 4.65],
  ]) {
    if (b.p[k] < lo || b.p[k] > hi) {
      b.p[k] = clamp(b.p[k], lo, hi)
      b.u[k] = 0
    }
  }
  b.effort = (b.effort ?? 0) * (1 - ease(22, dt)) + ease(22, dt) * b.u.length()
  const speed = b.effort,
    lateral = Math.abs(b.u.x)
  const crossing = speed > 3.4 || b.u.z > 2.4
  b.gait =
    b.mode !== 'ready'
      ? b.mode
      : speed < 0.2
        ? 'base'
        : crossing
          ? 'crossover'
          : lateral > 1
            ? 'chassé'
            : 'step'
  const wind = ramp(0.4, 1.32, intent.y)
  const travel = clamp(b.u.x * 0.155, -0.78, 0.78)
  const reachTurn = (b.reach + b.prone) * Math.asin(b.dir.x)
  const aim = clamp(
    wind * 0.92 + clamp(intent.x, -1, 1) * 0.39 + travel * 0.58 + reachTurn,
    -1.35,
    1.35,
  )
  const tPose = b.technique
  const pose = posture(b)
  const blend = pose?.weight ?? 0
  const hipAim = (travel + aim * 0.36) * (1 - blend) + (pose?.hip ?? 0) * blend
  b.hipTurn += (hipAim - b.hipTurn) * ease(13, dt)
  b.turn += (aim * (1 - blend) + (pose?.chest ?? 0) * blend - b.turn) * ease(18, dt)
  if (pose && b.mode === 'ready' && blend > 0.45) {
    if (tPose.kind === 'overhead' && b.u.z > 0.4) b.gait = tPose.rushed > 0.6 ? 'run' : 'chassé'
    if (tPose.kind === 'forecourt' && tPose.stride > 0.2) b.gait = 'lunge'
    if (tPose.kind === 'defense') b.gait = speed < 0.2 ? 'brace' : 'side step'
  }
  const scissor =
    b.mode === 'jump' ? wind * (1 - ramp(0.13, 0.44, t)) - ramp(0.15, 0.48, t) * 0.72 : 0
  const hips = v(Math.cos(b.hipTurn), 0, Math.sin(b.hipTurn))
  const spread = 0.248 + 0.09 * (b.load + Number(b.mode === 'split')) - 0.12 * ramp(1.4, 4, speed)
  const approach =
    pose &&
    b.mode === 'ready' &&
    blend > 0.4 &&
    speed > 0.5 &&
    (tPose.kind === 'overhead' || tPose.kind === 'forecourt')
  const stepTime = approach
    ? clamp(0.215 - 0.017 * speed, 0.13, 0.2)
    : clamp(0.156 - 0.018 * speed, 0.065, 0.16)
  let worst = 0.085,
    foot
  for (const f of b.feet) {
    const side = f.side
    const goal = add(b.p, hips, side * spread)
    goal.z += side * (-0.05 + scissor * 0.34)
    // A quick lateral start opens the lead foot. At running speed the
    // narrower base makes room for the trailing leg to cross in front.
    if (b.mode === 'ready' && Math.abs(dir.x) > 0.5) {
      const lead = Math.sign(dir.x) === side
      if (lead) goal.x += dir.x * 0.154 * ramp(3.5, 1.8, speed)
      else goal.z -= 0.13 * ramp(2.4, 4.7, speed)
    }
    f.pitch = 0
    if (finishLunge(b, f) || blockStep(b, f)) continue
    if (pose && (b.mode === 'ready' || b.mode === 'split')) stepTarget(b, f, goal, hips, pose)
    goal.y = 0.083
    if (lunge) {
      const leading = side === b.lead
      const span = leading ? 0.425 : 0.61
      goal.addScaledVector(b.dir, span * side * b.lead * ramp(0.72, 0.39, t))
      if (leading && t <= 0.38) {
        const phase = clamp(t / 0.284)
        if (phase < 1 || !f.planted || f.start) {
          const stride = ramp(0, 1, phase)
          f.p.lerpVectors(f.takeoff, goal, stride)
          f.p.y += Math.sin(Math.PI * phase) * 0.138
          f.start = null
          f.planted = phase === 1
        }
        continue
      }
      if (!leading && t < 0.38) {
        // The back shoe rolls onto the toe and trails once the stride
        // exceeds the available rear leg extension.
        const hip = add(b.p, hips, side * 0.103)
        const trailing = sub(f.p, hip)
        trailing.y = 0
        const maxStride = 0.426 + 0.222 * b.reach
        if (!f.planted || trailing.length() > maxStride) {
          f.planted = false
          f.start = null
          f.p.copy(hip).add(trailing.clampLength(0, maxStride))
          f.p.y = 0.083 + 0.062 * b.reach
        }
        continue
      }
    }
    if (dive) goal.addScaledVector(b.dir, -b.prone * 0.76)
    if (b.air > 0 || b.prone > 0.02) {
      goal.y += b.air + (b.mode === 'jump' ? 0.18 * Math.sin(Math.PI * clamp(t / 0.62)) : 0)
      f.p.lerp(goal, ease(42, dt))
      f.start = null
      f.planted = false
      continue
    }
    if (!f.start && !f.planted) {
      f.p.y = Math.max(0.083, f.p.y - dt * 1.9)
      f.planted = f.p.y <= 0.083
      if (!f.planted) continue
    }
    if (f.start) {
      const ahead = add(goal, b.u, stepTime * ((approach ? 1.11 : 1.46) - f.phase))
      f.goal.lerp(ahead, ease(19, dt) * (1 - f.phase))
      f.phase = clamp(f.phase + dt / f.duration)
      f.p.lerpVectors(f.start, f.goal, ramp(0, 1, f.phase))
      f.p.y += Math.sin(Math.PI * f.phase) * (0.072 + speed * 0.014)
      if (f.phase >= 1) {
        f.start = null
        f.planted = true
        b.next = -side
      }
    } else {
      f.want = add(goal, b.u, stepTime * (approach ? 1.11 : 1.45))
      const opening = speed < 0.5 && Math.abs(dir.x) > 0.5 && side === Math.sign(dir.x)
      const priority =
        pose &&
        tPose.kind === 'forecourt' &&
        tPose.remaining > 0.29 &&
        tPose.remaining < 0.48 &&
        side === -1
      const urgency =
        f.want.distanceTo(f.p) +
        (side === b.next ? 0.04 : 0) +
        (opening ? 0.16 : 0) +
        (priority ? 0.21 : 0)
      if (urgency > worst) {
        worst = urgency
        foot = f
      }
    }
  }
  // A running step has brief flight between supports. The trailing
  // shoe can lift before the leading shoe lands at higher speeds.
  const overlap = approach ? ramp(0.9, 3.9, speed) * 0.45 : 0
  if (foot && b.feet.every((f) => f.planted || (overlap && f.start && f.phase >= 1 - overlap))) {
    foot.start = foot.p.clone()
    foot.goal = foot.want
    foot.phase = 0
    foot.duration = stepTime
    foot.planted = false
  }
  // Drop the pelvis toward the support polygon as the legs spread.
  const compress =
    (pose && !lunge && !b.air ? pose.sink * blend : 0) +
    b.landing * 0.89 +
    0.046 * b.load +
    0.045 * ramp(1, 5, speed)
  b.sink = ((b.sink ?? 0) - compress) * Math.exp(-31 * dt) + compress
  let height = 0.865 + b.air - b.reach * 0.27 - b.prone * 0.71 - b.sink
  const center = pose ? add(b.p, pose.shift, blend) : b.p
  for (const f of b.feet) {
    const h = add(center, hips, f.side * 0.103)
    // Running through a plant can leave the rear shoe too far behind
    // to wait for the opposite foot. Lift it before the knee straightens.
    if (pose && f.planted && b.mode === 'ready' && f.p.distanceToSquared(h) > 0.68 ** 2) {
      f.start = f.p.clone()
      f.goal = add(b.p, b.u, 0.12).addScaledVector(hips, f.side * 0.18)
      f.goal.y = 0.083
      f.phase = 0
      f.duration = 0.12
      f.planted = false
    }
    // Limit leg extension during an interrupted airborne step.
    if (!f.planted) {
      const delta = sub(f.p, h)
      delta.y = 0
      delta.clampLength(0, 0.87)
      f.p.x = h.x + delta.x
      f.p.z = h.z + delta.z
    }
    const dx = h.x - f.p.x,
      dz = h.z - f.p.z
    height = Math.min(height, f.p.y + Math.sqrt(Math.max(0.025, 0.89 ** 2 - dx * dx - dz * dz)))
  }
  if (b.pelvis) height = Math.min(height, b.pelvis.y + dt * 3.7)
  b.pelvis = add(center, up, height)
  b.filtered = (b.filtered ?? v()).lerp(b.u, ease(26, dt))
  const tilt = add(b.lean, b.filtered, 0.019)
    .multiplyScalar(1 - b.reach * 0.8)
    .addScaledVector(b.dir, b.prone * 0.58 + b.reach * 0.296)
  tilt.z += -0.077 + wind * 0.12
  if (pose) tilt.lerp(pose.tilt.clone().addScaledVector(b.lean, 0.44), blend)
  if (stretch) tilt.addScaledVector(stretch, 1 - blend * 0.82)
  const spine = tilt.clone().clampLength(0, 0.508)
  spine.y = Math.sqrt(0.518 ** 2 - spine.lengthSq())
  b.chest = add(b.pelvis, spine)
  const across = v(Math.cos(b.turn), 0, Math.sin(b.turn))
  across.addScaledVector(spine, -across.dot(spine) / spine.lengthSq()).normalize()
  b.shoulder = add(b.chest, across, 0.196)
  b.left = add(b.chest, across, -0.196)
  b.head = add(b.chest, spine, 0.28).add(v(0, 0.046, -0.045))
  b.free = add(b.left, v(-0.24 - 0.13 * wind, -0.25 + wind * 0.57, -0.32 + 0.32 * b.reach))
  b.free.addScaledVector(b.dir, -0.45 * b.reach)
  if (pose) b.free.lerp(add(b.left, pose.free), blend)
  b.free = add(b.left, sub(b.free, b.left).clampLength(0, 0.66))
  b.free.y = Math.max(0.065, b.free.y)
  b.freeElbow = bend(b.left, b.free, v(-1, -1, 0.8), 0.316, 0.353)
  for (const f of b.feet) {
    f.hip = add(b.pelvis, hips, f.side * 0.103)
    const pole = v(f.side * 0.35, 0, -1).applyAxisAngle(up, -b.hipTurn)
    if (pose && tPose.kind === 'forecourt' && tPose.plant) {
      const toe = f.side > 0 ? tPose.plant : v(-0.96, 0, 0.25)
      pole.lerp(toe, tPose.stride * blend)
    }
    if (lunge || dive) pole.lerp(b.dir, b.reach + b.prone)
    f.knee = bend(f.hip, f.p, pole, 0.45, 0.45)
    if (pose && tPose.kind === 'forecourt' && f.side < 0 && !f.planted && tPose.takeoff)
      f.pitch = -0.45 * tPose.stride * blend
    f.toe = pole.normalize()
  }
  // Approximate segment mass fractions. The estimate is diagnostic,
  // separate from the controlled ground projection b.p.
  b.com = b.pelvis.clone().lerp(b.chest, 0.47).multiplyScalar(0.5).addScaledVector(b.head, 0.08)
  for (const f of b.feet) {
    b.com.addScaledVector(f.hip, 0.05).addScaledVector(f.knee, 0.077).addScaledVector(f.p, 0.033)
  }
  b.com
    .addScaledVector(b.left, 0.016)
    .addScaledVector(b.freeElbow, 0.024)
    .addScaledVector(b.free, 0.01)
}
