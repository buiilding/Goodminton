import { launch, translate, boundary, bounce } from './flight.js'
import { dt, v } from './math.js'

// Advance an untouched shuttle through the same fixed steps as the live one.
// Rotation does not feed back into translation in the current flight model.
export function predictFlight(s, drag, tick) {
  const f = launch(s.p, s.u)
  const p = v(),
    u = v()
  const samples = []
  for (let i = 1; i <= 5 / dt; i++) {
    p.copy(f.p)
    u.copy(f.u)
    translate(f, dt, drag)
    const hit = boundary(p, f.p)
    if (hit) {
      // Preserve the corner in the path at a net, tape or post deflection.
      f.p.copy(p)
      f.u.copy(u)
      translate(f, hit.t * dt, drag)
      bounce(f, hit)
      samples.push({ tick: tick + i - 1 + hit.t, p: f.p.clone() })
      if (f.down) return samples
      translate(f, (1 - hit.t) * dt, drag)
    }
    // Render at 80 Hz spacing while integrating at the full physics rate.
    if (i % 6 === 0) samples.push({ tick: tick + i, p: f.p.clone() })
  }
  return []
}

// The same shuttle can change direction many times in one rally. Cache one
// uninterrupted flight and trim it against simulation time, including replay.
export function makeFlightGuide() {
  let shuttle, stroke, drag, samples, next
  return (g) => {
    const { s, tick, rally } = g
    if (!s || s.down || (rally && !rally.shots)) return null
    const lastHit = rally ? rally.last : g.hits.at(-1)
    if (shuttle !== s || stroke !== lastHit || drag !== g.params.L) {
      shuttle = s
      stroke = lastHit
      drag = g.params.L
      samples = predictFlight(s, drag, tick)
      next = 0
    }
    while (next < samples.length && samples[next].tick <= tick) next++
    if (next === samples.length) return null
    const incoming = rally ? rally.turn === 'you' : !g.hits.length
    const path = [s.p]
    for (let i = next; i < samples.length; i++) path.push(samples[i].p)
    return {
      landing: incoming ? samples.at(-1).p : null,
      path,
    }
  }
}
