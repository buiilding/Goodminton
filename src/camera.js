import { v, clamp, ramp, dt, ease } from './math.js'

export const playViews = ['Shuttle Cam', 'Player Cam', 'Broadcast']
export const studyViews = ['Side', 'Overhead', 'Baseline', 'Follow']
export const cycleView = (active, views) => views[(views.indexOf(active) + 1) % views.length]

const maxYaw = (40 * Math.PI) / 180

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

// A level, court-relative orbit. Translate with the feet even when the
// shuttle crosses directly overhead and rotation is held steady.
export function makeChaseCamera() {
  const base = v()
  let previous, tick, mode, yaw, pitch, pull
  return (camera, g, view, switched = false) => {
    const { b, s } = g
    const reset = switched || previous !== g || mode !== view || tick > g.tick
    const elapsed = reset ? 0 : (g.tick - tick) * dt
    previous = g
    mode = view
    tick = g.tick
    base.lerp(b.p, reset ? 1 : ease(20, elapsed))

    const track = view === 'Shuttle Cam'
    const active = track && s && (!s.down || (g.tick - g.finish) * dt < 0.35)
    // Keep the racket shoulder clear of the center line. Look partway
    // across court on wide runs so the net remains a directional reference.
    const home = track ? -Math.atan2(1.5 + 0.52 * base.x, 4.25 + base.z) : -0.18
    let heading = home,
      extra = 0,
      tilt = 0.238
    if (active) {
      const dx = s.p.x - base.x
      const forward = base.z - s.p.z
      // A positive depth floor prevents a 180 degree turn on a late clear.
      heading = clamp(home + 0.74 * Math.atan2(dx, 3.2 + Math.max(0, forward)), -maxYaw, maxYaw)
      const along = Math.sin(heading) * dx + Math.cos(heading) * forward
      const height = s.p.y + clamp(s.u.y * 0.145, 0, 1.65)
      // Back away before high shots reach the player. Keep a little extra
      // room if the shuttle goes past the shoulder on a missed return.
      const lift = clamp((height - 2.4 - 0.165 * (4.1 + along)) / 0.93, 0, 5)
      extra = Math.max(lift, clamp(-along - 0.65, 0, 5))
      tilt +=
        0.055 * ramp(1.85, 0.35, s.p.y) -
        0.04 * lift +
        0.13 * ramp(1, 4, -along) * ramp(3, 0, s.p.y)
      tilt += 0.04 * ramp(2.5, 1.5, s.p.y) * ramp(4, 1.5, base.z)
    }

    const gain = reset ? 1 : ease((track ? trackingRate(g) : 1) / 0.12, elapsed)
    yaw = reset ? heading : yaw + clamp((heading - yaw) * gain, -1.65 * elapsed, 1.65 * elapsed)
    pitch = reset ? tilt : pitch + clamp((tilt - pitch) * gain, -0.85 * elapsed, 0.85 * elapsed)
    pull = reset ? extra : pull + (extra - pull) * gain

    const distance = 4.1 + pull
    const shoulder = 0.65 - clamp(base.x * 0.14, -0.36, 0.36)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    camera.position.set(
      base.x + cos * shoulder - sin * distance,
      2.4 + 0.38 * pull,
      base.z + sin * shoulder + cos * distance,
    )
    camera.rotation.set(-pitch, -yaw, 0, 'YXZ')
    camera.fov = 60 + Math.min(7, 2.5 * pull) + clamp(1.26 - camera.aspect, 0, 0.6) * 34
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}
