import { v, clamp, ramp, dt, ease } from './math.js'

export const shoulderView = 'Shoulder Cam'
export const playViews = [shoulderView, 'Player Cam', 'Broadcast', 'Shuttle Cam']
export const studyViews = ['Side', 'Overhead', 'Baseline', 'Follow', 'Footwork']
export const cycleView = (active, views) => views[(views.indexOf(active) + 1) % views.length]

const maxYaw = (82 * Math.PI) / 180
const radius = 4.5
const restElevation = 0.53
const minElevation = 0.11

// Slow the orbit into contact. In manual mode use the approaching shuttle's
// distance to the hitting area, without needing a planned stroke.
function trackingRate(g) {
  const { assist, s, b, tick, release } = g
  if (!s || s.down) return 1
  if (g.hits.length) return ramp(0, 0.16, (tick - g.hits[0].tick) * dt)
  if (g.rally && g.rally.turn !== 'you') return 1
  const t = (tick - release) * dt
  const meet = assist?.stroke?.intercept ?? assist?.contact
  const point = assist?.stroke?.point ?? assist?.point
  if (point && meet != null && t >= 0) {
    // At an unreachable intercept the arm can still be preparing. Keep
    // following a lift that passes overhead instead of freezing on it.
    const gap = point.distanceTo(b.shoulder)
    const hold = ramp(1.85, 1.25, gap) * ramp(0.39, 0.2, meet - t) * ramp(0.25, 0.06, t - meet)
    return 1 - hold
  }
  const distance = Math.hypot(s.p.x - b.p.x - 0.2, s.p.z - b.p.z + 0.3, s.p.y - 1.7)
  return ramp(0.95, 2.25, distance)
}

// A fixed angle from the foot ray keeps the player low in the frame as
// the camera comes down to look up. Only extend the orbit when a high
// clear or a late miss would otherwise run out of room on screen.
function framingRadius(along, across, height, elevation, anchor, tanHalf, aspect) {
  const span = anchor + Math.atan(0.73 * tanHalf)
  const top = span - elevation
  const pitch = elevation - anchor
  const depth = along * Math.cos(pitch) - height * Math.sin(pitch)
  return Math.max(
    radius,
    (height * Math.cos(top) - along * Math.sin(top)) / Math.sin(span),
    (Math.abs(across) / (0.8 * tanHalf * aspect) - depth) / Math.cos(anchor),
  )
}

export function makeChaseCamera() {
  const base = v()
  let previous, tick, mode, yaw, elevation, distance, side, dip
  return (camera, g, view, switched = false) => {
    const { b, s } = g
    const reset = switched || previous !== g || mode !== view || tick > g.tick
    const elapsed = reset ? 0 : (g.tick - tick) * dt
    previous = g
    mode = view
    tick = g.tick
    base.lerp(b.p, reset ? 1 : ease(20, elapsed))

    const track = view === 'Shuttle Cam'
    camera.fov = (track ? 66 : 60) + clamp(1.26 - camera.aspect, 0, 0.6) * 34
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360)
    const anchor = Math.atan(0.56 * tanHalf)
    const shoulder = track ? 0.25 : 0.65 - clamp(base.x * 0.14, -0.36, 0.36)
    const active = track && s && (!s.down || (g.tick - g.finish) * dt < 0.35)
    const rate = active ? trackingRate(g) : 1
    const gain = reset ? 1 : ease(rate / 0.095, elapsed)
    const dx = active ? s.p.x - base.x : 0
    const forward = active ? base.z - s.p.z : 0
    const home = -Math.atan2(0.4 + base.x, 4.25 + base.z)
    let heading = track ? home : -0.18
    if (active) {
      // Cushion the bearing directly overhead. On a miss, keep turning
      // toward one sideline even if the shuttle crosses behind the body.
      if (reset || forward >= 0 || !side) side = Math.sign(dx || home) || 1
      const rear = ramp(0.25, 2.1, -forward)
      const bearing = Math.atan2(dx, Math.max(0.22, forward))
      const weight = ramp(0.35, 1.55, Math.hypot(dx, Math.max(0, forward)))
      const aim = home + weight * (bearing - 0.05 - home)
      heading = clamp(aim + rear * (side * maxYaw - aim), -maxYaw, maxYaw)
    }
    yaw = reset ? heading : yaw + clamp((heading - yaw) * gain, -2.7 * elapsed, 2.7 * elapsed)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const along = sin * dx + cos * forward
    let angle = restElevation
    let range = radius
    if (active) {
      const across = cos * dx - sin * forward - shoulder
      // Lead the rising shuttle by about one damping time. Keep the
      // ground in view for low shots and let the lens turn up on lifts.
      const height = s.p.y + clamp(s.u.y * 0.1, 0, 1.2)
      const rise = Math.atan2(height - 1.7, radius + Math.max(0, along))
      angle += 0.08 * ramp(1.6, 0.3, height)
      angle += (minElevation - angle) * ramp(0.02, 0.62, rise)
      range = framingRadius(along, across, height, angle, anchor, tanHalf, camera.aspect)
    }
    elevation = reset
      ? angle
      : elevation + clamp((angle - elevation) * gain, -1.8 * elapsed, 1.8 * elapsed)
    const expansion = range > distance ? ease(rate / 0.045, elapsed) : gain
    distance = reset ? range : distance + (range - distance) * expansion
    const behind = track ? distance * Math.cos(elevation) : 4.1
    camera.position.set(
      base.x + cos * shoulder - sin * behind,
      track ? distance * Math.sin(elevation) : 2.4,
      base.z + sin * shoulder + cos * behind,
    )
    const pitch = track ? anchor - elevation : -0.238
    let correction = 0
    if (active && along < 0) {
      // When the player overruns a low shot, make space below their shoes.
      const down = Math.atan2(camera.position.y - s.p.y, behind + along)
      correction = Math.max(0, pitch + down - Math.atan(0.8 * tanHalf))
    }
    dip = reset ? correction : Math.max(correction, dip * (1 - gain))
    camera.rotation.set(pitch - dip, -yaw, 0, 'YXZ')
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}

// The offset is in camera space, so the athlete stays on the chosen
// side as the view pans. The default looks down the court, independent
// of the avatar's torso rotation and the direction of travel.
export function makeShoulderCamera() {
  const base = v()
  const distance = 1.52
  let previous, tick, side, offset, yaw, pitch, tracking
  return (camera, g, ui, switched = false) => {
    const { b, s } = g
    const reset = switched || previous !== g || tick > g.tick
    const elapsed = reset ? 0 : (g.tick - tick) * dt
    const nextSide = ui.playerRight ? -1 : 1
    const changed = tracking !== ui.tracking || side !== nextSide
    previous = g
    tick = g.tick
    tracking = ui.tracking
    side = nextSide
    const snap = reset || (changed && !elapsed)
    base.lerp(b.p, reset ? 1 : ease(30, elapsed))
    camera.fov = 62 + clamp(1.25 - camera.aspect, 0, 0.6) * 35
    const width = distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect
    const targetOffset = side * Math.min(1.05, 0.49 * width)
    const gain = ease(12, elapsed)
    offset = snap ? targetOffset : offset + (targetOffset - offset) * gain
    const height = 1.54 + 0.6 * b.air - 0.18 * b.reach - 0.74 * b.prone
    const home = -Math.atan2(targetOffset, 6.5)
    let heading = home
    let tilt = -0.09
    if (tracking && s && !s.down) {
      const dx = s.p.x - base.x
      const forward = base.z - s.p.z
      // Dampen direction changes directly over the shoulder. The camera
      // can turn side-on without reversing the player's court controls.
      heading = clamp(
        Math.atan2(dx - targetOffset * 0.75, Math.max(0, forward) + 0.9),
        -maxYaw,
        maxYaw,
      )
      const along = dx * Math.sin(heading) + forward * Math.cos(heading)
      const rise = s.p.y + clamp(s.u.y * 0.08, -0.2, 0.8) - height
      // Leave room above the cork for high feeds passing close to the shoulder.
      tilt += 0.95 * Math.atan2(rise, Math.max(0.8, distance + along))
    }
    yaw = snap ? heading : yaw + clamp((heading - yaw) * gain, -3.5 * elapsed, 3.5 * elapsed)
    pitch = snap ? tilt : pitch + clamp((tilt - pitch) * gain, -2.8 * elapsed, 2.8 * elapsed)
    // Orbit vertically around shoulder height, preserving lens and radius.
    const orbit = clamp((pitch + 0.09) * 0.72, -0.48, 0.79)
    const behind = distance * Math.cos(orbit)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    camera.position.set(
      base.x + cos * offset - sin * behind,
      Math.max(0.28, height - distance * Math.sin(orbit)),
      base.z + sin * offset + cos * behind,
    )
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}
