import { v, add, sub, clamp, ramp } from './math.js'
import { spec } from './arm.js'
import { cork } from './flight.js'

// Blend by actual interception geometry. A high overhead near the service
// line should still have the usual preparation and pronation.
export function netWeight(point) {
  return ramp(2.7, 1.55, point.z) * ramp(2.38, 1.78, point.y)
}

// Compact wrist action. The shuttle brings most of the energy on soft
// touches. Estimate the required face and grip motion for a centered hit.
// No landing search or outgoing velocity is applied to the shuttle.
export function netPose(point, b, stroke, arcTime, yaw, face, incoming) {
  const speed = stroke?.speed ?? 0
  const power = clamp((speed - 240) / 1080)
  const effort = power * power * (2 - power)
  // Tune the gesture in m/s. Lower contacts need more lift, and wider
  // brushes need more sideways speed to cover the extra distance.
  const low = clamp(1.36 - point.y, -0.4, 0.75)
  const depth = clamp(point.z - 0.95, -0.65, 1)
  const wide = ramp(0.78, 0.99, Math.abs(yaw))
  const lift = 2.96 + 3.0 * low + 1.2 * depth + 0.22 * yaw * yaw
  const push =
    2.4 + 0.85 * wide + 1.27 * depth + 0.32 * yaw * yaw + 0.002 * clamp(speed - 200, -50, 150)
  const flickSpeed = 17.57 + 4.3 * depth
  const forward = push + (flickSpeed * 0.84 - push) * effort
  const across = (5.2 + 1.55 * effort + 3.1 * wide * (1 - effort)) * yaw
  const up = lift + (flickSpeed * 0.545 - lift) * effort
  const intent = v(across, up, -forward)
  // For a centered cork, the strings remove about 42% of tangential
  // motion. Solve for the impulse direction, then the normal head speed
  // using the nominal rebound factor. Frame hits and spin still use strike().
  const n = add(intent, incoming, -0.58).normalize()
  const velocity = incoming.dot(n) + sub(intent, incoming).dot(n) / 1.63
  const tilt = Math.asin(n.y) + face
  n.y = 0
  n.setLength(Math.cos(tilt))
  n.y = Math.sin(tilt)
  // Prefer a low, lateral shaft across the body. The face is perpendicular
  // to it, with the final axis and grip subject to the shared arm servos.
  const radius = sub(point, b.shoulder)
  radius.y -= 0.13
  radius.z = Math.min(-0.13, radius.z)
  radius.x *= 2.1
  radius.addScaledVector(n, -radius.dot(n))
  if (radius.lengthSq() < 0.002) radius.set(-1, 0, 0).addScaledVector(n, n.x)
  radius.normalize()

  // The hand contributes a short push along the face normal. A negative
  // speed lets the strings give way when cushioning a fast approach.
  const handTravel = 0.1
  const rate = velocity / (spec.head + handTravel)
  const duration = 0.075
  const phase = clamp(arcTime, -duration, duration)
  const theta = rate * phase
  const sin = Math.sin(theta),
    cos = Math.cos(theta)
  const axis = add(radius.clone().multiplyScalar(cos), n, sin)
  const normal = add(n.clone().multiplyScalar(cos), radius, -sin)
  const hand = add(point, radius, -spec.head).addScaledVector(n, handTravel * sin - cork)
  const withdrawal = stroke ? 1 - ramp(-0.122, -0.056, arcTime) + ramp(0.07, 0.21, arcTime) : 1
  hand.y -= withdrawal * 0.2
  hand.x += withdrawal * 0.205
  return { axis, normal, hand }
}
