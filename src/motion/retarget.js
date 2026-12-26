import { bend } from '../body.js'
import { racket } from '../arm.js'
import { v, sub, add, Q, clamp } from '../math.js'
import { sampleClip, bracket } from './clip.js'

export const dimensions = Object.freeze({
  thigh: 0.45,
  shin: 0.45,
  spine: 0.518,
  hipHalf: 0.103,
  shoulderHalf: 0.196,
  upperArm: 0.316,
  rightForearm: 0.355,
  leftForearm: 0.353,
  ankle: 0.083,
})
const direction = (a, b) => sub(b, a).normalize()

// Deterministic offline-style foot targets: scrubbing never depends on playback history.
// Pressure alone does not lock a moving/pivoting foot. Only quiet stance intervals lock.
export function prepareRetarget(clip) {
  const d = dimensions,
    lengths = clip.quality.sourceBoneLengthsMeters
  const scale = (d.thigh + d.shin) / ((lengths[2] + lengths[3] + lengths[5] + lengths[6]) / 2)
  const feet = clip.times.map((time, i) =>
    [6, 3].map((j) => {
      const p = v()
        .fromArray(clip.positions[i], j * 3)
        .multiplyScalar(scale)
      p.y = d.ankle + (clip.positions[i][j * 3 + 1] - d.ankle) * scale
      p.y = Math.max(d.ankle, p.y)
      return p
    }),
  )
  const lockWeight = clip.times.map(() => [0, 0])
  for (let side = 0; side < 2; side++) {
    let start = 0
    while (start < feet.length) {
      if (clip.footPlants[start][side] !== 1) {
        start++
        continue
      }
      let end = start + 1
      while (end < feet.length && clip.footPlants[end][side] === 1) end++
      if (clip.times[end - 1] - clip.times[start] >= 0.09) {
        const anchor = feet[start][side].clone()
        anchor.y = d.ankle
        for (let i = start; i < end; i++) {
          const weight = clamp(
            Math.min(
              (clip.times[i] - clip.times[start]) / 0.06,
              (clip.times[end - 1] - clip.times[i]) / 0.06,
            ),
          )
          const w = weight * weight * (3 - 2 * weight)
          feet[i][side].lerp(anchor, w)
          lockWeight[i][side] = w
        }
      }
      start = end
    }
  }
  return { scale, feet, lockWeight }
}

export function retarget(clip, time, cache, sample = sampleClip(clip, time)) {
  const d = dimensions,
    s = sample.positions,
    q = sample.quaternions
  const pelvis = s[0].clone().multiplyScalar(cache.scale)
  pelvis.y = d.ankle + (s[0].y - d.ankle) * cache.scale
  const hipAcross = direction(s[4], s[1])
  const shoulderAcross = direction(s[18], s[14])
  const sourceChest = s[14].clone().lerp(s[18], 0.5)
  const spine = direction(s[0], sourceChest)
  // Orthogonal chest frame prevents shear in the existing cylinder torso.
  shoulderAcross.addScaledVector(spine, -shoulderAcross.dot(spine)).normalize()
  const [a, b, u] = bracket(clip.times, time)
  const feet = [-1, 1].map((side, i) => ({
    side,
    p: cache.feet[a][i].clone().lerp(cache.feet[b][i], u),
    planted: sample.contacts[i] === 1,
    lockWeight: cache.lockWeight[a][i] * (1 - u) + cache.lockWeight[b][i] * u,
  }))
  // Lower the pelvis only as much as needed for fixed-length legs.
  for (const f of feet) {
    const hip = add(pelvis, hipAcross, f.side * d.hipHalf)
    const horizontal = Math.hypot(hip.x - f.p.x, hip.z - f.p.z)
    const maxHeight =
      f.p.y +
      Math.sqrt(Math.max(0.01, 0.899 ** 2 - horizontal ** 2)) -
      hipAcross.y * f.side * d.hipHalf
    pelvis.y = Math.min(pelvis.y, maxHeight)
  }
  const chest = add(pelvis, spine, d.spine)
  const shoulder = add(chest, shoulderAcross, d.shoulderHalf)
  const left = add(chest, shoulderAcross, -d.shoulderHalf)
  const elbow = add(shoulder, direction(s[14], s[15]), d.upperArm)
  const hand = add(elbow, direction(s[15], s[16]), d.rightForearm)
  const freeElbow = add(left, direction(s[18], s[19]), d.upperArm)
  const free = add(freeElbow, direction(s[19], s[20]), d.leftForearm)
  for (let i = 0; i < 2; i++) {
    const f = feet[i],
      kneeIndex = i === 0 ? 5 : 2,
      footIndex = i === 0 ? 6 : 3
    f.hip = add(pelvis, hipAcross, f.side * d.hipHalf)
    const delta = sub(f.p, f.hip)
    if (delta.length() > 0.8999) f.p = add(f.hip, delta.setLength(0.8999))
    // Recorded knee plane selects the anatomical IK branch, rather than a fixed pole.
    f.knee = bend(f.hip, f.p, sub(s[kneeIndex], s[i === 0 ? 4 : 1]), d.thigh, d.shin)
    // PNS feet point +Z in the reference pose. Preserve pitch without sinking shoes.
    f.toe = v(0, 0, 1).applyQuaternion(q[footIndex])
    f.pitch = Math.asin(clamp(f.toe.y, -1, 1))
    f.toe.y = 0
    f.toe.normalize()
    const clearance = (pitch) =>
      0.014 +
      Math.hypot(0.065 * Math.cos(pitch), 0.146 * Math.sin(pitch)) -
      0.044 * Math.max(0, Math.sin(pitch))
    // Continuously limit the existing shoe ellipsoid's pitch at the floor.
    // A hard reset to zero here would make heels pop during a landing.
    if (clearance(f.pitch) > f.p.y) {
      const sign = Math.sign(f.pitch)
      let lo = 0,
        hi = Math.abs(f.pitch)
      for (let n = 0; n < 20; n++) {
        const mid = (lo + hi) / 2
        if (clearance(mid * sign) > f.p.y) hi = mid
        else lo = mid
      }
      f.pitch = lo * sign
    }
  }
  const head = add(chest, direction(sourceChest, s[12]), 0.195)
  const forward = v(0, 0, 1).applyQuaternion(q[12])
  // The dataset has no racket tracker. Fixed hand-to-grip bind approximates a
  // forehand grip: shaft follows the hand's -X axis, with modest dorsal cant.
  const axis = v(-1, 0.18, 0).normalize().applyQuaternion(q[16])
  const normal = v(0, 0, 1).applyQuaternion(q[16])
  const pose = racket(hand, axis, normal)
  const hipUp = spine.clone().addScaledVector(hipAcross, -spine.dot(hipAcross)).normalize()
  return {
    b: {
      p: v(pelvis.x, 0, pelvis.z),
      pelvis,
      chest,
      shoulder,
      left,
      head,
      freeElbow,
      free,
      feet,
      air: 0,
      hipTurn: Math.atan2(hipAcross.z, hipAcross.x),
      pelvisQuaternion: Q(hipAcross, hipUp, hipAcross.clone().cross(hipUp)),
      technique: { gaze: forward, weight: 1 },
    },
    c: { elbow, pose },
    source: sample,
  }
}
