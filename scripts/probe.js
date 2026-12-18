import { feeds, feed } from '../src/feeds.js'
import { flight } from '../src/flight.js'
import { dt } from '../src/math.js'
for (const [name, values] of Object.entries(feeds)) {
  const s = feed(values)
  let z = 0,
    peak = 0,
    rows = []
  for (let i = 1; i < 3000; i++) {
    flight(s, dt)
    peak = Math.max(peak, s.p.y)
    if (s.p.z >= z || s.p.y <= 0.013) {
      rows.push([i * dt, ...s.p.toArray()].map((n) => n.toFixed(2)).join(' '))
      z += 0.5
    }
    if (s.p.y <= 0.013) break
  }
  console.log(name, peak.toFixed(2), rows.join(' | '))
}
