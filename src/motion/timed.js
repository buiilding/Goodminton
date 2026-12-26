import { v, sub, dt, clamp, ramp, ease } from '../math.js'
import { swing } from '../arm.js'
import { prepare } from '../assist.js'
import { assistMovement } from '../movement.js'
import { movePad, centerPad } from '../courtPad.js'
import { motionAsset } from './library.js'
import { retarget } from './retarget.js'
import { copyPose, place, blendBody } from './playable.js'

// Logical phase boundary in the original recording, not a separate animation.
// Leave at least 220 ms before the estimated contact for a deliberate swing.
export function preparationEnd(asset) {
  const acceleration = asset.clip.events.find((e) => e.name === 'acceleration')?.time
  return clamp(
    Math.min(acceleration ?? asset.contact, asset.contact - 0.22),
    asset.start,
    asset.contact,
  )
}

// Incoming flight may initiate preparation only. Once committed, the source clock
// runs at 1x from its current frame: no forecast, catch-up, or contact correction.
export function stepTimed(g, input) {
  const m = g.motion,
    asset = motionAsset(m.id),
    base = m.base,
    stop = preparationEnd(asset),
    time = (g.tick - (g.release ?? g.tick)) * dt
  m.sourceTime ??= asset.start

  // Keep the original movement assistance and its procedural locomotion under
  // the recorded torso. The background arm is only a blend target, never a hit.
  const planning = { ...g, b: base.b, c: base.c }
  const movement = input.moveAssist || g.footwork ? assistMovement(planning, input) : input
  g.footwork = planning.footwork
  prepare(planning, {
    ...movement,
    feed: g.release === g.tick,
    dx: 0,
    dy: 0,
    hit: false,
    centerPad: false,
  })
  const a = g.assist
  // Track the pad at any time; the old timing-window gesture gate is bypassed.
  movePad(g, input, time, false)
  const motion = v(input.dx ?? 0, -(input.dy ?? 0)).multiplyScalar(g.params.sensitivity)
  g.pad.draw.add(motion)
  const incoming =
    !!g.s && !g.s.down && !g.s.invalid && !g.result && !g.hits.length &&
    (!g.rally || g.rally.turn === 'you')
  const overhead =
    incoming && a.point?.y > 1.85 && a.point.x > base.b.p.x - 0.45 &&
    a.pattern !== 'forecourt' && a.pattern !== 'defense'
  const available = m.usedRelease !== g.release || g.release == null
  const preparing = overhead && available && a.contact - time > -0.12 && a.contact - time < 1.5
  // A deliberate forward gesture triggers now, including early/late attempts.
  // X is retained as an accessibility alternative; it does not schedule a hit.
  const gesture = input.hit || (motion.y > 0 && g.pad.cursor.y >= 0.25 && g.pad.draw.y >= 9)
  const canSwing = !m.committed && available && (!g.rally || g.rally.turn === 'you')
  m.face += ((input.face ?? 0) * 0.22 - m.face) * ease(25, dt)
  const yaw = -0.35 * clamp(g.pad.cursor.x / Math.max(0.25, g.pad.cursor.y), -1, 1)
  if (gesture && canSwing) {
    m.committed = true
    m.usedRelease = g.release
    m.triggerTick = g.tick
    m.triggerSourceTime = m.sourceTime
    m.swingYaw = yaw
    m.swingFace = m.face
    g.pull = time
    m.aim = g.pad.cursor.clone()
  }
  if (m.committed) g.pad.mark = m.aim.clone()
  // Turning the selected heading has a finite rate; a single mouse event must
  // not teleport a loaded hand/racket sideways through the shuttle.
  m.yaw += clamp((m.committed ? m.swingYaw : yaw) - m.yaw, -1.8 * dt, 1.8 * dt)
  m.active = !!m.committed || preparing || m.weight > 0
  if (m.committed) {
    m.sourceTime = Math.min(asset.end, m.sourceTime + dt)
    m.phase = m.sourceTime < asset.contact ? 'swing' : 'follow-through'
  } else if (preparing) {
    // Ease into a loaded pose instead of snapping to a stopped frame. Background
    // locomotion continues; a missed opportunity relaxes back to ready below.
    m.sourceTime = Math.min(stop, m.sourceTime + dt * clamp((stop - m.sourceTime) / 0.10))
    m.phase = stop - m.sourceTime < 0.035 ? 'loaded' : 'preparing'
  } else m.phase = m.weight > 0 ? 'relaxing' : 'ready'
  const postureWeight = ['dive', 'lunge'].includes(base.b.mode) ? 0 : 1
  const targetWeight = postureWeight * (
    m.committed ? ramp(asset.end, asset.end - 0.45, m.sourceTime) : preparing ? 1 : 0
  )
  m.weight += clamp(targetWeight - m.weight, -dt / 0.3, dt / 0.25)
  m.timeUntilContactEstimate = asset.contact - m.sourceTime
  m.cue = Number.isFinite(a.contact) ? a.contact - Math.max(0, m.timeUntilContactEstimate) : null

  let target = base,
    hand = base.c.pose.grip.clone(),
    pole = sub(base.c.elbow, base.b.shoulder)
  if (m.weight > 0) {
    target = place(retarget(asset.clip, m.sourceTime, asset.cache), asset.origin, base.b.p, m.yaw)
    // Court-pad travel and feet stay procedural; recorded hip/torso/arms blend
    // over them with fixed lengths and knee IK. No root snap to an intercept.
    const blend = blendBody(base, target, m.weight, 0)
    Object.assign(g.b, blend.b)
    hand = blend.hand
    pole = blend.pole
  } else {
    Object.assign(g.b, copyPose(base.b))
    delete g.b.pelvisQuaternion
    if (!base.b.technique) delete g.b.technique
  }
  const q = base.c.pose.q.clone().slerp(target.c.pose.q, m.weight)
  Object.assign(m.goal, {
    hand,
    pole,
    axis: v(0, 1).applyQuaternion(q),
    normal: v(0, 0, 1).applyQuaternion(q).applyAxisAngle(
      v(1, 0, 0), (m.committed ? m.swingFace : m.face) * m.weight,
    ),
    limit: m.weight > 0.9 ? null : 18,
  })
  swing(g.c, g.b, {}, g.params, false, m.goal)
  if ((m.committed && m.sourceTime >= asset.end) || (!preparing && !m.committed && !m.weight)) {
    if (m.committed) centerPad(g.pad)
    m.committed = false
    m.active = false
    m.weight = 0
    m.sourceTime = asset.start
    m.phase = 'ready'
  }
}
