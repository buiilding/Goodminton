import { v, add, sub, cross, clamp, dt } from './math.js'
import { spec } from './arm.js'
import { cork, mass } from './flight.js'

const X = spec.width,
  Y = spec.length
// Sweep the cork centre in racket space. The distance bound advances by at
// most the current clearance / upper bound on relative travel. Slerp includes
// the curved path of the rim, even with zero grip translation.
export function sweep(a, b, p, end, h = dt) {
  const travel = sub(end, p),
    dg = sub(b.grip, a.grip)
  const rd = sub(travel, dg)
  const r0 = sub(p, a.grip)
  const angle = a.q.angleTo(b.q)
  const limit = rd.length() + angle * (r0.length() + rd.length())
  if (p.distanceTo(a.center) > Y + cork + spec.rim + limit) return
  let t = 0
  for (let j = 0; j < 40 && t <= 1; j++) {
    const q = a.q.clone().slerp(b.q, t)
    const local = add(r0, rd, t).applyQuaternion(q.clone().invert())
    local.y -= spec.head
    const { x, y, z } = local
    const rho = Math.hypot(x / X, y / Y)
    const edge = v(x, y, 0).multiplyScalar(rho ? 1 / rho : 0)
    if (!rho) edge.x = X
    const ring = sub(local, edge)
    const frameGap = ring.length() - spec.rim - cork
    const faceGap = rho <= 1 ? Math.abs(z) - cork : Infinity
    if (Math.min(frameGap, faceGap) < 1e-6) {
      const frame = frameGap <= faceGap
      const normal = frame ? ring.normalize() : v(0, 0, Math.sign(z) || 1)
      const offset = frame ? add(edge, normal, spec.rim) : v(x, y, 0)
      const lever = add(offset, v(0, spec.head)).applyQuaternion(q)
      const point = add(add(a.grip, dg, t), lever)
      const delta = b.q.clone().multiply(a.q.clone().invert())
      const omega = v(delta.x, delta.y, delta.z).setLength((angle / h) * (delta.w < 0 ? -1 : 1))
      const velocity = dg.clone().divideScalar(h).add(cross(omega, lever))
      return {
        t,
        normal: normal.applyQuaternion(q),
        point,
        lever,
        velocity,
        offset,
        axis: v(0, 1).applyQuaternion(q),
        rho,
        frame,
      }
    }
    if (limit < 1e-10) return
    // The minimum radius bounds the radial distance to the ellipse.
    const lower = Math.hypot(Math.abs(rho - 1) * X, z) - spec.rim - cork
    t += Math.max(1e-7, Math.min(faceGap, Math.max(lower, frameGap * 0.72)) / limit)
  }
}

// Free racket inverse mass along a direction: 1/m + (r × n)^T I^-1 (r × n).
// Parallel-axis conversion is required since swingweight is measured at grip.
export function inverseMass(hit, n, I) {
  const d = spec.balance - spec.grip
  const k = cross(add(hit.lever, hit.axis, -d), n)
  const axial = k.dot(hit.axis) ** 2
  return 1 / spec.mass + (k.lengthSq() - axial) / (I - spec.mass * d * d) + axial / spec.polar
}
export function strike(s, hit, params) {
  const { normal: n, velocity, frame, rho, offset } = hit
  const rel = sub(s.u, velocity),
    closing = -rel.dot(n)
  if (closing <= 0) return
  const inv = inverseMass(hit, n, params.inertia)
  const e = frame ? 0.34 : params.cor * (1 - 0.24 * rho ** 2)
  const j = ((1 + e) * closing) / (1 / mass + inv)
  const tang = add(rel, n, closing)
  const speed = tang.length()
  const tangent = tang.clone().normalize()
  const jt = Math.min(
    j * (frame ? 0.34 : 0.23),
    (speed * 0.46) / (1 / mass + inverseMass(hit, tangent, params.inertia)),
  )
  const impulse = add(n.clone().multiplyScalar(j), tangent, -jt)
  s.u.addScaledVector(impulse, 1 / mass)
  s.w.addScaledVector(cross(s.nose, impulse), 1050).clampLength(0, 350)
  s.spin += cross(n, tang).dot(hit.axis) * 4
  return {
    ...hit,
    impulse,
    exit: s.u.length(),
    effectiveMass: 1 / inv,
    angle: (Math.atan2(s.u.y, Math.hypot(s.u.x, s.u.z)) * 180) / Math.PI,
    speed: velocity.length(),
    kind: frame ? 'Frame' : rho > 0.58 ? 'Off-center' : 'Strings',
    offset,
  }
}
