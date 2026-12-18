import { launch, translate, boundary, bounce } from './flight.js'
import { dt, v } from './math.js'

// Advance an untouched shuttle through the same fixed steps as the live one.
// Rotation does not feed back into translation in the current flight model.
export function predictLanding(s, drag) {
  const f = launch(s.p, s.u)
  const p = v(),
    u = v()
  for (let i = 0; i < 5 / dt; i++) {
    p.copy(f.p)
    u.copy(f.u)
    translate(f, dt, drag)
    const hit = boundary(p, f.p)
    if (!hit) continue
    // Resolve net, tape and post impacts at the fractional time of impact.
    f.p.copy(p)
    f.u.copy(u)
    translate(f, hit.t * dt, drag)
    bounce(f, hit)
    if (f.down) return f.p
    translate(f, (1 - hit.t) * dt, drag)
  }
  return null
}

// A rally reuses the shuttle. Each incoming stroke gets a new release tick.
export function makeLandingGuide() {
  let shuttle, release, drag, landing
  return (g) => {
    const { s } = g
    if (!s || s.down || g.hits.length || (g.rally && g.rally.turn !== 'you')) return null
    if (shuttle !== s || release !== g.release || drag !== g.params.L) {
      shuttle = s
      release = g.release
      drag = g.params.L
      landing = predictLanding(s, drag)
    }
    return landing
  }
}
