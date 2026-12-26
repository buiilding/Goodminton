import {
  v,
  add,
  sub,
  cross,
  clamp,
  dt,
  ease,
  ramp,
  up,
  front,
  error,
  integrateAxis,
  Q,
} from './math.js'
import { bend } from './body.js'

// Towler racket 3. Swing inertia about the grip, not the centre of mass.
export const spec = {
  mass: 0.094,
  balance: 0.313,
  grip: 0.09,
  inertia: 0.00963,
  polar: 0.00022,
  head: 0.455,
  width: 0.098,
  length: 0.125,
  rim: 0.005,
}
export function controller() {
  const target = v(0.19, 0.41)
  return {
    target,
    arm: target.clone(),
    rate: v(),
    shaft: direction(target, 1.92),
    w: v(),
    normal: front.clone(),
    grip: 0,
    recoil: v(),
    rollSpeed: 0,
  }
}
// Exponential map at the shoulder. Radius lays the arm back, azimuth chooses
// the plane of the stroke. Pulling inward unwinds that plane through the body.
function direction(xy, gain) {
  const r = xy.length(),
    a = r * gain
  return v(xy.x, xy.y, 0)
    .multiplyScalar(r ? Math.sin(a) / r : 0)
    .addScaledVector(front, Math.cos(a))
}
function wrist(b, xy) {
  const r = xy.length()
  const reach = 0.455 + 0.205 * ramp(0.12, 0.91, r) - 0.154 * ramp(1, 1.5, r)
  const d = direction(xy, 1.235)
  // Across the chest and below the hip, elbow flexion keeps the hand in front.
  d.z = Math.min(d.z, -0.42 * ramp(-0.2, -0.85, xy.x) - 0.24 * ramp(-0.48, -1, xy.y))
  const point = add(b.shoulder, d.normalize(), reach)
  point.y = Math.max(0.082, point.y)
  return point
}
function shaftGoal(xy) {
  const d = direction(xy, 1.92)
  // Thumb grip on the backhand limits retraction behind the trunk.
  d.z = Math.min(d.z, 1 - 1.32 * ramp(-0.55, -1.4, xy.x))
  return d.normalize()
}
function projectNormal(n, axis) {
  const p = add(n, axis, -n.dot(axis))
  return p.lengthSq() < 1e-9 ? cross(axis, up).normalize() : p.normalize()
}
export function racket(grip, axis, normal) {
  const n = projectNormal(normal, axis),
    side = cross(axis, n).normalize()
  return {
    grip,
    axis: axis.clone(),
    n,
    side,
    center: add(grip, axis, spec.head),
    q: Q(side, axis, n),
  }
}
export function swing(c, b, { dx = 0, dy = 0 }, params, init = false, goal) {
  // At the stop a continued straight pull shouldn't drift laterally.
  const delta = v(dx, -dy).multiplyScalar(params.sensitivity / 205)
  if (delta.lengthSq()) {
    const along = delta.clone().normalize()
    const perpendicular = add(c.target, along, -along.dot(c.target))
    const available = Math.sqrt(Math.max(0, 1.48 ** 2 - perpendicular.lengthSq()))
    c.target.addScaledVector(along, Math.min(delta.length(), available - c.target.dot(along)))
  }
  const want = sub(c.target, c.arm)
  const authority = 1 - 0.35 * b.prone - 0.22 * b.reach
  const velocity = want.multiplyScalar(49).clampLength(0, 22 * authority)
  c.rate.add(sub(velocity, c.rate).clampLength(0, 460 * authority * dt))
  c.arm.addScaledVector(c.rate, dt).clampLength(0, 1.49)
  c.grip += (ramp(-0.09, -0.61, c.arm.x) - c.grip) * ease(24, dt)

  const ideal = goal?.axis ?? shaftGoal(c.arm)
  const moment = params.inertia
  const angle = error(c.shaft, ideal)
  // Finite grip torque and braking distance. A fast reversal must first arrest
  // existing angular momentum. Proximal rotation leads the distal response.
  const accel = (authority * 13.4) / moment
  const speed = Math.min(
    goal?.limit ?? 65,
    angle.length() * 82,
    Math.sqrt(angle.length() * 1.73 * accel),
  )
  const dw = sub(angle.setLength(speed), c.w).clampLength(0, accel * dt)
  c.w.add(dw).clampLength(0, 65)
  integrateAxis(c.shaft, c.w, dt)
  c.w.addScaledVector(c.shaft, -c.shaft.dot(c.w))
  let hand = goal?.hand ?? wrist(b, c.arm)
  if (goal) {
    // Control the hand relative to the shoulder, including recovery back to ready.
    const offset = sub(hand, b.shoulder).clampLength(0, 0.66)
    const velocity = sub(offset, goal.offset)
      .multiplyScalar(96)
      .clampLength(0, (goal.limit ? 3.5 : 8) * authority)
    goal.velocity.add(sub(velocity, goal.velocity).clampLength(0, 280 * authority * dt))
    goal.offset.addScaledVector(goal.velocity, dt).clampLength(0, 0.66)
    hand = add(b.shoulder, goal.offset)
    hand.y = Math.max(0.082, hand.y)
  }
  c.recoil.multiplyScalar(Math.exp(-dt * 42))
  hand.add(c.recoil)
  if (goal) hand = add(b.shoulder, sub(hand, b.shoulder).clampLength(0, 0.665))
  // Keep the distal hoop above the floor by limiting wrist depression.
  const minY = clamp((0.104 - hand.y) / (spec.head + spec.length), -1, 1)
  if (c.shaft.y < minY) {
    c.shaft.y = 0
    c.shaft.setLength(Math.sqrt(1 - minY * minY))
    c.shaft.y = minY
    c.w.multiplyScalar(0.8)
  }
  const neutral = projectNormal(goal?.normal ?? front, c.shaft)
  const carried = projectNormal(c.normal, c.shaft)
  const transverse = c.arm.x * c.rate.y - c.arm.y * c.rate.x
  const roll =
    clamp(0.045 * transverse, -0.75, 0.75) + 0.18 * b.turn - 0.13 * c.arm.x + 0.1 * c.grip
  if (!goal?.normal) neutral.applyAxisAngle(c.shaft, roll)
  if (neutral.dot(carried) < 0) neutral.negate()
  const twistDelta = error(carried, neutral).dot(c.shaft)
  c.rollSpeed += clamp(twistDelta * 43 - c.rollSpeed, -860 * dt, 860 * dt)
  c.normal = init ? neutral : carried.applyAxisAngle(c.shaft, clamp(c.rollSpeed, -28, 28) * dt)
  const pole = goal?.pole?.clone() ?? v(0.76 - 0.95 * c.grip, -1, 0.86)
  const t = b.technique
  if (t?.kind === 'overhead') pole.lerp(v(1, -0.24, 0.87), t.weight * (1 - t.throw))
  if (t?.kind === 'forecourt') pole.lerp(v(0.42, -1, 0.05), t.weight)
  c.elbow = bend(b.shoulder, hand, pole, 0.316, 0.355)
  if (c.elbow.y < 0.045) c.elbow = bend(b.shoulder, hand, v(0.76, 0.54, 0.8), 0.316, 0.355)
  b.com
    .addScaledVector(b.shoulder, 0.016)
    .addScaledVector(c.elbow, 0.024)
    .addScaledVector(hand, 0.01)
  c.desired = goal?.hand
    ? add(goal.hand, ideal, spec.head)
    : add(wrist(b, c.target), shaftGoal(c.target), spec.head)
  c.pose = racket(hand, c.shaft, c.normal)
}

export function react(c, impact, params) {
  const impulse = impact.impulse.clone().negate()
  const dw = cross(sub(impact.point, c.pose.grip), impulse)
  const twist = dw.dot(c.shaft)
  c.rollSpeed += clamp(twist / (spec.polar + 0.001), -32, 32)
  c.w.addScaledVector(add(dw, c.shaft, -twist), 1 / (params.inertia + 0.006))
  c.recoil.addScaledVector(impulse, 0.033)
}
