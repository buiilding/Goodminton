import { translate, netTop, cork } from './flight.js'
import { clamp, ramp } from './math.js'

// Seek a comfortable contact on the way down. Prefer midcourt for a flat
// pass, a high take for a lift and an earlier pickup for a short net return.
// All samples come from a copy of the flight, independent of player input.
export function predictZone(s, drag) {
  const f = { p: s.p.clone(), u: s.u.clone() }
  let best = Infinity,
    zone = null
  for (let i = 0; i < 600 && f.p.y > cork; i++) {
    const before = f.p.z
    translate(f, 1 / 120, drag)
    const { x, y, z } = f.p
    if (before < 0 && z >= 0 && y < netTop(x) + cork) return null
    if (z > 8.2 || Math.abs(x) > 4.3 || z < 0.1 || f.u.y > 0 || y > 2.48 || y < 0.35) continue
    const height = clamp(y, 1.42, 2.12)
    const cost = (y - height) ** 2 + 0.012 * (z - 3.4) ** 2
    if (cost >= best) continue
    best = cost
    const high = ramp(1.55, 2.1, y)
    // Leave space for the racket in front and to the side. Low shots on
    // the left can be played across the body without running around them.
    const side = 0.23 + 0.09 * high - ramp(-0.18, -0.62, x) * (0.55 - 0.46 * high)
    zone = {
      x: x - side,
      z: z + 0.38 - 0.07 * high,
      width: 0.5 - 0.03 * high,
      depth: 0.5 - 0.04 * high,
    }
  }
  return zone
}

export const stretchScale = 1.9

// Keep the aim fixed as the athlete moves. A new flight, change in drag or
// net deflection invalidates it. Nothing here writes to the simulation.
export function makePositionGuide() {
  let shuttle, release, drag, net, zone
  return (g) => {
    const { s, b } = g
    if (!s || s.down || s.invalid || g.hits.length || (g.rally && g.rally.turn !== 'you'))
      return null
    if (s !== shuttle || release !== g.release || drag !== g.params.L || net !== s.net) {
      shuttle = s
      release = g.release
      drag = g.params.L
      net = s.net
      zone = predictZone(s, drag)
    }
    if (!zone || s.p.z > zone.z + zone.depth || (s.p.y < 0.35 && s.u.y < 0)) return null
    const dx = (zone.x - b.p.x) / zone.width
    const dz = (zone.z - b.p.z) / zone.depth
    const radius = Math.hypot(dx, dz)
    const status = radius <= 1 ? 'balanced' : radius <= stretchScale ? 'stretch' : 'far'
    const direction = []
    if (Math.abs(dz) > radius * 0.38) direction.push(dz > 0 ? 'back' : 'forward')
    if (Math.abs(dx) > radius * 0.38) direction.push(dx > 0 ? 'right' : 'left')
    return { ...zone, status, direction: direction.join(' ') }
  }
}
