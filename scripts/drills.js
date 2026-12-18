import { create, step } from '../src/sim.js'
import { feeds } from '../src/feeds.js'
// Probe other planes by replaying mouse displacements, without changing the controller.
for (const [name, prep, pull, mid] of [
  ['Flat drive', [226, 96], [-220, -71], 270],
  ['Backhand', [-289, 90], [215, -65], 316],
  ['Flat drive', [226, 96], [-220, -43], 270],
  ['Defense', [-287, 110], [180, -64], 240],
  ['High lift', [0, -205], [14, 222], 645],
  ['High lift', [0, -205], [-14, 222], 645],
]) {
  let counts = {},
    best = 2,
    example
  for (let t = mid - 40; t <= mid + 40; t += 2) {
    const g = create()
    for (let i = -200; i < 1800 && !g.result; i++) {
      const [dx, dy] =
        i < -110 ? prep.map((a) => a / 90) : i >= t && i < t + 36 ? pull.map((a) => a / 36) : []
      step(g, { dx, dy, feed: i === 0 && feeds[name] })
    }
    const h = g.hits[0]
    counts[g.result] = (counts[g.result] || 0) + 1
    if (h && h.rho < best) {
      best = h.rho
      example = [
        t,
        h.kind,
        h.exit.toFixed(1),
        h.angle.toFixed(1),
        g.result,
        g.s.p.toArray().map((n) => n.toFixed(2)),
      ]
    }
  }
  console.log(name, prep, pull, counts, example)
}
