import { Quaternion } from 'three'
import { v, sub, add, dt, ramp, clamp, up, Q } from '../math.js'
import { move, bend } from '../body.js'
import { swing, racket } from '../arm.js'
import { retarget } from './retarget.js'
import { motionAsset } from './library.js'

export function copyPose(value) {
  if (!value || typeof value !== 'object') return value
  if (value.clone) return value.clone()
  if (Array.isArray(value)) return value.map(copyPose)
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copyPose(v)]))
}

export function recordedController(id, b, c) {
  motionAsset(id)
  return {
    id,
    base: copyPose({ b, c }),
    active: false,
    elapsed: 0,
    weight: 0,
    lowerWeight: 0,
    lowerAllowed: false,
    yaw: 0,
    face: 0,
    phase: 'ready',
    goal: { offset: sub(c.pose.grip, b.shoulder), velocity: v() },
  }
}

// Spherical direction blending avoids shrinking segments and antipodal zero vectors.
function directionBlend(a, b, weight) {
  const from = a.clone().normalize(),
    to = b.clone().normalize()
  return from.applyQuaternion(
    new Quaternion().identity().slerp(new Quaternion().setFromUnitVectors(from, to), weight),
  )
}

export function place(recorded, origin, anchor, yaw) {
  const rotation = new Quaternion().setFromAxisAngle(up, yaw)
  const point = (p) => p.sub(origin).applyQuaternion(rotation).add(anchor)
  const b = recorded.b,
    c = recorded.c
  for (const k of ['p', 'pelvis', 'chest', 'shoulder', 'left', 'head', 'freeElbow', 'free'])
    point(b[k])
  for (const f of b.feet) {
    for (const k of ['p', 'hip', 'knee']) point(f[k])
    f.toe.applyQuaternion(rotation)
  }
  b.pelvisQuaternion.premultiply(rotation)
  b.technique.gaze.applyQuaternion(rotation)
  point(c.elbow)
  c.pose = racket(
    point(c.pose.grip),
    c.pose.axis.applyQuaternion(rotation),
    c.pose.n.applyQuaternion(rotation),
  )
  return recorded
}

export function blendBody(base, source, w, legs) {
  const b = copyPose(base.b),
    r = source.b
  if (!w) return { b, hand: base.c.pose.grip.clone(), pole: sub(base.c.elbow, b.shoulder) }
  b.p.lerp(r.p, legs)
  b.pelvis.lerp(r.pelvis, legs)
  const hipAcross = directionBlend(
    sub(base.b.feet[1].hip, base.b.feet[0].hip),
    sub(r.feet[1].hip, r.feet[0].hip),
    w,
  )
  for (let i = 0; i < 2; i++) {
    const f = b.feet[i],
      rf = r.feet[i]
    // Transition through a small lifted step rather than dragging a loaded shoe.
    const distance = Math.hypot(f.p.x - rf.p.x, f.p.z - rf.p.z)
    f.p.lerp(rf.p, legs)
    f.p.y += Math.sin(Math.PI * legs) * Math.min(0.09, distance * 0.3)
    f.p.y = Math.max(0.083, f.p.y)
    f.planted = legs === 1 ? rf.planted : legs === 0 ? f.planted : false
    f.pitch = (f.pitch ?? 0) * (1 - legs) + rf.pitch * legs
    f.toe = directionBlend(f.toe, rf.toe, legs)
  }
  // Reach-limit the pelvis before solving knees; the feet remain at their targets.
  for (const f of b.feet) {
    const h = add(b.pelvis, hipAcross, f.side * 0.103)
    const distance = Math.hypot(h.x - f.p.x, h.z - f.p.z)
    b.pelvis.y = Math.min(
      b.pelvis.y,
      f.p.y + Math.sqrt(Math.max(0.01, 0.899 ** 2 - distance ** 2)) - hipAcross.y * f.side * 0.103,
    )
  }
  const spine = directionBlend(sub(base.b.chest, base.b.pelvis), sub(r.chest, r.pelvis), w)
  b.chest = add(b.pelvis, spine, 0.518)
  const across = directionBlend(sub(base.b.shoulder, base.b.left), sub(r.shoulder, r.left), w)
  across.addScaledVector(spine, -across.dot(spine)).normalize()
  b.shoulder = add(b.chest, across, 0.196)
  b.left = add(b.chest, across, -0.196)
  b.head = add(b.chest, sub(base.b.head, base.b.chest).lerp(sub(r.head, r.chest), w))
  b.freeElbow = add(
    b.left,
    directionBlend(sub(base.b.freeElbow, base.b.left), sub(r.freeElbow, r.left), w),
    0.316,
  )
  b.free = add(
    b.freeElbow,
    directionBlend(sub(base.b.free, base.b.freeElbow), sub(r.free, r.freeElbow), w),
    0.353,
  )
  const elbowDirection = directionBlend(
    sub(base.c.elbow, base.b.shoulder),
    sub(source.c.elbow, r.shoulder),
    w,
  )
  const elbow = add(b.shoulder, elbowDirection, 0.316)
  const hand = add(
    elbow,
    directionBlend(sub(base.c.pose.grip, base.c.elbow), sub(source.c.pose.grip, source.c.elbow), w),
    0.355,
  )
  for (let i = 0; i < 2; i++) {
    const f = b.feet[i]
    f.hip = add(b.pelvis, hipAcross, f.side * 0.103)
    const reach = sub(f.p, f.hip)
    if (reach.length() > 0.8999) f.p = add(f.hip, reach.setLength(0.8999))
    const pole = directionBlend(
      sub(base.b.feet[i].knee, base.b.feet[i].hip),
      sub(r.feet[i].knee, r.feet[i].hip),
      legs,
    )
    f.knee = bend(f.hip, f.p, pole, 0.45, 0.45)
    // During transitions use a floor-safe shoe pitch, continuous at both ends.
    const clearance =
      0.014 +
      Math.hypot(0.065 * Math.cos(f.pitch), 0.146 * Math.sin(f.pitch)) -
      0.044 * Math.max(0, Math.sin(f.pitch))
    if (clearance > f.p.y) f.pitch *= clamp((f.p.y - 0.079) / Math.max(0.001, clearance - 0.079))
  }
  const hipUp = spine.clone().addScaledVector(hipAcross, -spine.dot(hipAcross)).normalize()
  b.pelvisQuaternion = Q(hipAcross, hipUp, hipAcross.clone().cross(hipUp))
  b.technique = { kind: 'recorded', phase: 'clear', gaze: r.technique.gaze.clone(), weight: w }
  // Diagnostic mass approximation, not a root-force solver.
  b.com = b.pelvis.clone().lerp(b.chest, 0.47)
  return { b, hand, pole: elbowDirection }
}

// This controller deliberately never reads g.s, g.closest, forecasts, or CPU aim.
// Inputs set the start time and heading. The ordinary sweep/strike path owns hits.
export function stepRecorded(g, input) {
  const m = g.motion,
    asset = motionAsset(m.id),
    base = m.base
  m.yaw = clamp(m.yaw - (input.dx ?? 0) * 0.0025 * g.params.sensitivity, -0.35, 0.35)
  m.face = clamp(m.face + ((input.face ?? 0) * 0.22 - m.face) * 0.08, -0.22, 0.22)
  // Live movement stays under the existing acceleration, braking and court bounds.
  move(base.b, { x: input.x, z: input.z, action: m.active ? undefined : input.action }, base.c.arm)
  swing(base.c, base.b, {}, g.params)
  if (input.hit && !m.active) {
    m.active = true
    m.elapsed = 0
    m.anchor = base.b.p.clone()
    m.swingYaw = m.yaw
    m.swingFace = m.face
    m.lowerAllowed = base.b.u.length() < 0.25 && base.b.air === 0 && base.b.mode === 'ready'
    m.lowerWeight = 0
    g.pull = (g.tick - (g.release ?? g.tick)) * dt
  }
  let target = base,
    hand = base.c.pose.grip.clone(),
    pole = sub(base.c.elbow, base.b.shoulder)
  m.weight = 0
  if (m.active) {
    const duration = asset.end - asset.start
    const time = Math.min(asset.end, asset.start + m.elapsed)
    m.weight = ramp(0, 0.3, m.elapsed) * ramp(duration, duration - 0.55, m.elapsed)
    if (input.x || input.z || base.b.u.length() > 0.35) m.lowerAllowed = false
    m.lowerWeight = Math.max(
      0,
      Math.min(m.weight, m.lowerWeight + (m.lowerAllowed ? dt / 0.3 : -dt / 0.28)),
    )
    target = place(retarget(asset.clip, time, asset.cache), asset.origin, m.anchor, m.swingYaw)
    // Upper-body motion follows the controlled root once the player moves away.
    const shift = base.b.p
      .clone()
      .sub(m.anchor)
      .multiplyScalar(1 - m.lowerWeight)
    for (const k of ['p', 'pelvis', 'chest', 'shoulder', 'left', 'head', 'freeElbow', 'free'])
      target.b[k].add(shift)
    target.c.elbow.add(shift)
    target.c.pose = racket(target.c.pose.grip.add(shift), target.c.pose.axis, target.c.pose.n)
    const blend = blendBody(base, target, m.weight, m.lowerWeight)
    Object.assign(g.b, blend.b)
    hand = blend.hand
    pole = blend.pole
    m.phase =
      m.elapsed < 0.3
        ? 'blending in'
        : time < asset.contact
          ? 'preparing'
          : m.elapsed > duration - 0.55
            ? 'blending out'
            : 'follow-through'
    m.timeUntilContactEstimate = asset.contact - time
    m.elapsed += dt
    if (m.elapsed > duration) {
      m.active = false
      m.phase = 'ready'
      m.weight = m.lowerWeight = 0
    }
  } else {
    Object.assign(g.b, copyPose(base.b))
    delete g.b.pelvisQuaternion
    delete g.b.technique
    m.phase = 'ready'
  }
  const q = base.c.pose.q.clone().slerp(target.c.pose.q, m.weight)
  const axis = v(0, 1).applyQuaternion(q)
  const normal = v(0, 0, 1)
    .applyQuaternion(q)
    .applyAxisAngle(v(1, 0, 0), (m.swingFace ?? 0) * m.weight)
  Object.assign(m.goal, { hand, axis, normal, pole, limit: m.weight > 0.9 ? null : 18 })
  swing(g.c, g.b, {}, g.params, false, m.goal)
}
