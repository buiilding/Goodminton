import { create, step } from '../sim.js'
import { feeds } from '../feeds.js'
import { dt } from '../math.js'

function copy(value) {
  if (!value || typeof value !== 'object') return value
  if (value.clone) return value.clone()
  if (Array.isArray(value)) return value.map(copy)
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]))
}

// Run the existing controller and physics once; no replacement procedural pose.
export function makeProceduralComparison() {
  const g = create({ courtPad: true }),
    frames = []
  let contactTime = null
  for (let i = 0; i < 2400; i++) {
    const input = g.hits.length ? {} : { x: 1, z: 1, moveAssist: true }
    if (i === 0) input.feed = feeds['Rear corner']
    if (g.pull === null && i * dt >= g.assist.cue) input.hit = true
    step(g, input)
    if (g.hits.length && contactTime === null) contactTime = i * dt
    if (i % 5 === 0) frames.push(copy({ b: g.b, c: g.c }))
  }
  const origin = frames[Math.round(contactTime * 96)].b.p.clone()
  return {
    frames,
    contactTime,
    origin,
    sample(time) {
      return frames[Math.max(0, Math.min(frames.length - 1, Math.round(time * 96)))]
    },
  }
}
