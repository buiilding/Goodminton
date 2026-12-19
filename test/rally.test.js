import { test } from 'node:test'
import assert from 'node:assert/strict'
import { create, step } from '../src/sim.js'
import { dt, v } from '../src/math.js'
import { Tape } from '../src/record.js'
import { finishPoint, rallyState, turn } from '../src/rally.js'

const singles = () => create({ courtPad: true, opponent: true })
function play(g, aim, tape) {
  const contacts = []
  const start = g.tick
  const record = (input) => (tape ? tape.record(g, input) : step(g, input))
  record({ serve: true })
  while (!g.result && g.tick - start < 8000) {
    const r = g.rally
    const ready =
      aim &&
      r.turn === 'you' &&
      !g.assist.stroke &&
      g.pull === null &&
      g.tick >= g.release &&
      (g.tick + 1 - g.release) * dt >= g.assist.cue
    record(ready ? { hit: true, dx: aim[0], dy: aim[1] } : {})
    if (r.last?.tick === g.tick) {
      const spot = r.last.point
      const head = r.turn === 'you' ? turn(g.cpu.c.pose.center) : g.c.pose.center
      assert.ok(spot.distanceTo(head) < 0.18)
      contacts.push(r.last)
    }
  }
  assert.ok(g.result)
  assert.equal(g.rally.shots, contacts.length)
  return contacts
}
test('the serve falls onto the CPU racket, then flies across to an idle player', () => {
  const g = singles()
  step(g, { serve: true })
  assert.equal(g.rally.shots, 0)
  assert.equal(g.s.u.z, 0)
  for (let i = 0; i < 900 && !g.result; i++) step(g, i === 60 ? { serve: true } : {})
  assert.equal(g.rally.start, 1)
  assert.equal(g.rally.shots, 1)
  assert.equal(g.rally.last.kind, 'Strings')
  assert.ok(g.rally.last.point.z < 0 && g.rally.last.point.y < 1.15)
  assert.ok(g.s.p.z > 2 && g.s.p.z < 6.7)
  assert.equal(g.result, 'CPU wins')
  assert.equal(g.rally.cpu, 1)
  assert.deepEqual(g.b.p, v(0, 0, 3.85))
  for (let i = 0; i < 100; i++) step(g)
  assert.equal(g.rally.cpu, 1)
  play(g, null)
  assert.equal(g.rally.cpu, 2)
})
test('a rally alternates real impacts, resets player timing and replays from inputs', () => {
  const g = singles(),
    tape = new Tape()
  const hits = play(g, [0, 0], tape)
  assert.ok(hits.length >= 5)
  for (const [i, h] of hits.entries()) {
    assert.ok(i % 2 === 0 ? h.point.z < 0 : h.point.z > 0)
    assert.ok(h.impulse.length() > 0)
    if (i) assert.ok(h.tick > hits[i - 1].tick)
  }
  assert.deepEqual(g.b.p, v(0, 0, 3.85))
  const saved = Tape.load(tape.save(g.rally.start))
  const replay = saved.replay(saved.start)
  while (replay.next()) {}
  assert.deepEqual(replay.state.s.p, g.s.p)
  assert.deepEqual(replay.state.cpu.b.p, g.cpu.b.p)
  assert.deepEqual(replay.state.rally, g.rally)
})
test('a tight short return can beat the CPU before it gets into reach', () => {
  const g = singles()
  const hits = play(g, [-150, 115])
  assert.equal(hits.length, 2)
  assert.equal(g.result, 'You win')
  assert.equal(g.rally.you, 1)
  assert.ok(g.cpu.b.p.z < 2.5 && g.cpu.b.p.x > 0.7)
  assert.ok(g.s.p.z < 0 && g.s.p.z > -1.5 && g.s.p.x < -2)
  play(g, null)
  assert.equal(g.rally.you, 1)
  assert.equal(g.rally.cpu, 1)
})
test('singles scoring checks the correct half, sidelines, net and service miss', () => {
  for (const receiver of ['cpu', 'you']) {
    const z = receiver === 'you' ? 1 : -1
    for (const [x, depth, net, expected] of [
      [2.59, 6.7, false, 'In'],
      [2.61, 2, false, 'Out'],
      [0, 6.75, false, 'Out'],
      [0, -0.2, true, 'Net'],
      [0, -1, false, 'Short'],
    ]) {
      const rally = { ...rallyState(), turn: receiver, shots: receiver === 'you' ? 3 : 2 }
      finishPoint({ rally, s: { p: v(x, 0, z * depth), net } })
      assert.equal(rally.reason, expected)
      assert.equal(rally[receiver], expected === 'In' ? 0 : 1)
      assert.equal(rally.cpu + rally.you, 1)
    }
  }
  const rally = rallyState()
  finishPoint({ rally, s: { p: v(0, 0, -3.36) } })
  assert.equal(rally.you, 1)
})

test('spectators see real contacts on both halves and the winner serves next', () => {
  const g = create({ watch: true })
  const servers = new Set()
  let winner = 'cpu'
  for (let point = 0; point < 4; point++) {
    step(g, { serve: true })
    const r = g.rally
    assert.equal(r.server, winner)
    servers.add(r.server)
    assert.equal(r.shots, 0)
    assert.equal(g.s.p.z < 0, winner === 'cpu')
    let count = 0
    while (!g.result && g.tick - r.start < 16000) {
      const far = r.turn === 'cpu'
      step(g)
      if (r.last?.tick !== g.tick) continue
      count++
      assert.equal(r.last.point.z < 0, far)
      assert.ok(r.last.impulse.length() > 0)
      assert.equal(r.turn, far ? 'you' : 'cpu')
    }
    assert.ok(g.result && count >= 2)
    assert.equal(r.shots, count)
    assert.equal(r.you + r.cpu, point + 1)
    winner = r.winner
    assert.equal(g.result, winner === 'you' ? 'Orange wins' : 'Blue wins')
  }
  assert.equal(servers.size, 2)
})

test('spectator controls cannot steer either player and a saved point replays exactly', () => {
  const g = create({ watch: true })
  const clean = create({ watch: true })
  const tape = new Tape()
  for (let i = 0; i < 8000 && !g.result; i++) {
    const input = i ? {} : { serve: true }
    tape.record(g, { ...input, action: 'jump', x: 1, moveAssist: true, hit: true, dx: 25 })
    step(clean, input)
  }
  assert.ok(g.result)
  assert.deepEqual(g.rally, clean.rally)
  const saved = Tape.load(tape.save(g.rally.start))
  const replay = saved.replay(saved.start)
  while (replay.next()) {}
  assert.deepEqual(replay.state.s, g.s)
  assert.deepEqual(replay.state.b, g.b)
  assert.deepEqual(replay.state.cpu.b, g.cpu.b)
  assert.deepEqual(replay.state.rally, g.rally)
})
