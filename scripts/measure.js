import { create, step } from '../src/sim.js'
import { dt } from '../src/math.js'
const n = Number(process.argv[2] || 24)
let peak = 0
for (let start = 560; start < 760; start += 3) {
  const g = create()
  for (let i = 0; i < 1900 && !g.result; i++) {
    step(g, { dy: i < 90 ? -201 / 90 : i >= start && i < start + n ? 238 / n : 0, feed: i === 0 })
    peak = Math.max(peak, g.speed)
  }
  if (!g.hits.length) continue
  const h = g.hits[0]
  console.log(
    start,
    (start * dt).toFixed(3),
    h.kind,
    h.rho.toFixed(2),
    Math.round(h.exit * 3.6),
    h.angle.toFixed(1),
    g.result,
    ...g.s.p.toArray().map((x) => x.toFixed(2)),
  )
}
console.log('peak racket speed', peak)
