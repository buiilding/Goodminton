import { create, step } from '../src/sim.js'
for (const action of [null, 'split', 'lunge', 'jump', 'dive'])
  for (let x of [0, 1]) {
    let g = create(),
      z = x ? 0 : -1,
      max = 0,
      dy = 0,
      speed = 0,
      min = 10,
      when = 0
    for (let i = 0; i < 920; i++) {
      const prev = g.b.pelvis.y
      step(g, { x, z, action: i === 0 ? action : null })
      for (let f of g.b.feet) max = Math.max(max, f.hip.distanceTo(f.p))
      min = Math.min(g.b.pelvis.y, min)
      dy = Math.max(dy, 480 * Math.abs(prev - g.b.pelvis.y))
      if (g.speed > speed) {
        speed = g.speed
        when = i
      }
    }
    console.log(action, x, ...[max, min, dy, speed].map((n) => n.toFixed(3)), when)
  }
