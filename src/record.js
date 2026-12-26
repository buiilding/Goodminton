import { step } from './sim.js'
import { createPad } from './courtPad.js'
import { dt, v } from './math.js'
import { Quaternion } from 'three'

// Bounded input tape with full state checkpoints. Replays use the same solver.
function copy(a) {
  if (!a || typeof a !== 'object') return a
  if (a.clone) return a.clone()
  if (Array.isArray(a)) return a.map(copy)
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, copy(v)]))
}
export class Tape {
  chunks = []
  last = null
  snapshot() {
    const tape = new Tape()
    tape.chunks = this.chunks.map(({ state, inputs }) => ({ state, inputs: inputs.slice() }))
    return tape
  }
  record(g, input) {
    if (g.tick % 240 === 0 || !this.chunks.length) {
      this.chunks.push({ state: copy(g), inputs: [] })
      if (this.chunks.length > 25) this.chunks.shift()
    }
    this.chunks.at(-1).inputs.push(input)
    step(g, input)
    if (input.feed || input.serve) this.last = null
    if (g.finish === g.tick) this.last = this.snapshot()
  }
  save(release) {
    const start = Math.max(0, (release ?? 190) - 190)
    const n = Math.max(
      0,
      this.chunks.findLastIndex((c) => c.state.tick <= start),
    )
    const state = this.chunks[n]?.state
    const inputs = this.chunks.slice(n).flatMap((c) => c.inputs)
    return JSON.stringify({ format: 'rally-1', dt, start, state, inputs })
  }
  static load(text) {
    const data = JSON.parse(text, (key, value) => {
      if ((key === 'q' || key === 'pelvisQuaternion') && Array.isArray(value))
        return new Quaternion().fromArray(value)
      if (
        typeof value?.x === 'number' &&
        typeof value.y === 'number' &&
        typeof value.z === 'number'
      )
        return v(value.x, value.y, value.z)
      return value
    })
    if (
      data.format !== 'rally-1' ||
      data.dt !== dt ||
      !data.state?.c?.pose?.q?.isQuaternion ||
      !Array.isArray(data.inputs) ||
      data.inputs.length > 6000
    )
      throw Error('Invalid input tape')
    // Older Court pad recordings predate the early-slide and displacement fields.
    if (data.state.pad) data.state.pad = { ...createPad(), ...data.state.pad }
    const tape = new Tape()
    tape.start = data.start
    tape.chunks = [data]
    // Exercise every frame on a disposable copy before replacing the view.
    const probe = tape.replay(data.state.tick)
    while (probe.next()) {
      if (!Number.isFinite(probe.state.speed)) throw Error('Invalid controller data')
    }
    return tape
  }
  replay(start) {
    const index = Math.max(
      0,
      this.chunks.findLastIndex((chunk) => chunk.state.tick <= start),
    )
    if (!this.chunks.length) return
    const state = copy(this.chunks[index].state)
    const commands = this.chunks.slice(index).flatMap((c) => c.inputs)
    let i = 0
    const next = () => {
      if (i === commands.length) return false
      step(state, commands[i++])
      return true
    }
    while (state.tick < start && next()) {}
    return {
      state,
      next,
      get done() {
        return i === commands.length
      },
    }
  }
}
