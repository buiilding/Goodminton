import { v, dt, clamp, sub, ramp } from './math.js'
import { launch, translate } from './flight.js'
import { prepare } from './assist.js'
import { sweep } from './impact.js'
import { bend } from './body.js'

const reaction = 0.185
const base = v(0, 0, 3.55)
export const serveSpot = v(-0.34, 1.62, -3.36)
const freeHand = v(0.29, 1.64, 3.42)

// Both athletes use +Z as their own half. A half turn (not a reflection)
// keeps right-handed strokes right-handed on the opposite court.
export const turn = (p) => v(-p.x, p.y, -p.z)

export function rallyState(watch = false) {
  return { watch, you: 0, cpu: 0, shots: 0, turn: 'cpu', start: null, reason: null }
}

// A real drop into the server's moving strings starts each point.
export function serve(g) {
  const r = g.rally
  r.start = g.tick
  r.turn = r.server = r.watch && r.winner ? r.winner : 'cpu'
  r.shots = 0
  r.reason = null
  r.last = null
  const far = r.server === 'cpu'
  g.s = launch(far ? serveSpot.clone() : turn(serveSpot), v(0, -0.04, 0))
  const cpu = far ? g.cpu : g
  cpu.release = g.tick
  cpu.pull = null
  cpu.assist.meet = 0.32
  cpu.timing = 0
  cpu.goal = cpu.b.p.clone()
  const point = r.you + r.cpu
  // Keep the first serve central. Subsequent points vary direction and depth.
  cpu.pad.cursor.set(-0.15 + 0.29 * Math.sin(point * 2.3), 0.38 + 0.12 * Math.sin(point * 1.7), 0)
  cpu.loft = 1
}

// Plan in the receiver’s local frame after each return. Prefer a high
// contact, but allow a later pickup if the athlete needs time to travel.
export function chase(g) {
  const far = g.rally.turn === 'cpu'
  const cpu = far ? g.cpu : g
  const opponent = far ? g.b : g.cpu.b
  const b = cpu.b
  const f = far ? { p: turn(g.s.p), u: turn(g.s.u) } : { p: g.s.p.clone(), u: g.s.u.clone() }
  let best = Infinity
  cpu.goal = b.p.clone()
  cpu.assist.meet = null
  for (let i = 1; i < 400 && f.p.y > 0; i++) {
    translate(f, 1 / 120, g.params.L)
    const p = f.p
    if (p.z < 0.1 || p.y < 0.32 || p.y > 2.48) continue
    const goal = v(clamp(p.x - 0.32, -3.3, 3.3), 0, clamp(p.z + 0.4, 0.65, 7.4))
    const delta = sub(goal, b.p)
    const t = i / 120
    const run = Math.max(0, t - reaction - 0.02)
    // Distance under the same acceleration and top speed as the footwork solver.
    const capacity = run < 0.46 ? 5.4 * run * run : 4.97 * (run - 0.23)
    const shortfall = Math.max(0, delta.length() - capacity - 0.22)
    const cost = 6 * shortfall ** 2 + (p.y - 1.94) ** 2 + 0.2 * delta.lengthSq() + 0.1 * t
    if (cost < best) {
      best = cost
      cpu.goal = goal
      cpu.assist.meet = t
    }
  }
  // Leave clearly long or wide shots alone. Close calls still invite a swing.
  if (Math.abs(f.p.x) > 2.88 || f.p.z > 7) {
    cpu.goal = base
    cpu.assist.meet = null
  }
  // Each CPU sees its own local court. A player standing to their
  // right leaves the receiver's right side open across the net.
  const index = Math.floor(g.rally.shots / 2)
  const side =
    Math.abs(opponent.p.x) > 0.45
      ? Math.sign(opponent.p.x)
      : (index + g.rally.you + g.rally.cpu) % 2
        ? 1
        : -1
  if (g.rally.watch) {
    // Break symmetric exchanges with changing angles and pace. Replay
    // needs the same choices from a mid-rally checkpoint.
    const { shots, you, cpu: blue } = g.rally
    const phase = shots * 2.4 + (you + blue) * 1.7
    const attack = clamp((shots - 1) / 6)
    const drop = opponent.p.z > 4.9 || (opponent.p.z > 2.6 && Math.cos(phase) > 0.48)
    const reach = 0.38 + attack * 0.34 + 0.26 * Math.abs(Math.sin(phase))
    const depth = drop ? -0.52 - 0.43 * attack : 0.55 + 0.38 * Math.sin(phase * 1.4)
    cpu.pad.cursor.set(side * reach, depth, 0)
    cpu.timing = Math.sin(phase * 3.1) * (0.018 + 0.038 * attack)
    cpu.loft = drop ? -0.18 : Math.sin(phase) > 0.35 ? 1 : 0.12
  } else {
    const width = index === 1 ? 0.14 : index % 3 === 0 ? 0.65 : 0.42
    const short = opponent.p.z > 5.1 || (index % 4 === 0 && opponent.p.z > 2.4)
    const deep = opponent.p.z < 2.4 || index % 3 === 0
    cpu.pad.cursor.set(side * width, short ? -0.48 : deep ? 0.48 : 0.25, 0)
    cpu.loft = short ? 0 : 0.75
  }
  cpu.hits = []
  cpu.release = g.tick + 1
  cpu.pull = null
}
function steer(b, goal) {
  const d = sub(goal, b.p)
  const speed = b.u.length()
  d.addScaledVector(b.u, -speed / 31)
  if (d.length() < 0.06) return {}
  return { x: d.x, z: d.z }
}
export function playCPU(g, side) {
  const far = side === 'cpu'
  const cpu = far ? g.cpu : g
  const r = g.rally
  const incoming = g.s && !g.s.down && r.turn === side && cpu.assist.meet != null
  if (far) {
    cpu.tick = g.tick
    cpu.params = g.params
    cpu.s = incoming ? { p: turn(g.s.p), u: turn(g.s.u), net: g.s.net } : null
  }
  const time = (cpu.tick - (cpu.release ?? cpu.tick)) * dt
  let input = {}
  if (incoming) {
    if (r.shots && time > reaction) input = steer(cpu.b, cpu.goal)
    if (cpu.tick === cpu.release) {
      input.feed = true
      if (r.watch && r.shots && cpu.b.u.length() < 1.2) input.action = 'split'
    }
    input.face = cpu.loft
    if (time >= cpu.assist.cue + (cpu.timing ?? 0) && !cpu.assist.stroke && cpu.pull === null)
      input.hit = true
  } else if (r.start !== null && !g.result && !cpu.assist.stroke) input = steer(cpu.b, base)
  prepare(cpu, input, !!incoming)
  if (!r.shots && !g.result && side === (r.server ?? 'cpu')) {
    const b = cpu.b
    b.free.lerp(freeHand, r.start == null ? 1 : 1 - ramp(0, 0.22, time))
    b.freeElbow = bend(b.left, b.free, v(-1, -1, 0.8), 0.316, 0.353)
  }
}

// Rotate the impact into world coordinates before resolving the impulse.
export function opponentContact(prev, pose, p, end) {
  const hit = sweep(prev, pose, turn(p), turn(end))
  if (!hit) return
  for (const key of ['normal', 'axis', 'point', 'velocity', 'lever']) hit[key] = turn(hit[key])
  return hit
}
export function finishPoint(g) {
  const r = g.rally,
    s = g.s
  const out = Math.abs(s.p.x) > 2.59 || Math.abs(s.p.z) > 6.7
  const landedOn = s.p.z > 0 ? 'you' : 'cpu'
  const good = !out && !s.invalid && r.shots > 0 && landedOn === r.turn
  const striker = r.turn === 'you' ? 'cpu' : 'you'
  const winner = !r.shots || good ? striker : r.turn
  r[winner]++
  r.reason = s.invalid
    ? 'Fault'
    : out
      ? 'Out'
      : !r.shots
        ? 'Service miss'
        : !good
          ? s.net
            ? 'Net'
            : 'Short'
          : 'In'
  if (r.watch) {
    r.winner = winner
    return winner === 'you' ? 'Orange wins' : 'Blue wins'
  }
  return winner === 'you' ? 'You win' : 'CPU wins'
}
