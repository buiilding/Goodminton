import { v, sub, add, cross, up, integrateAxis, error } from './math.js'

export const mass = 0.005,
  cork = 0.013,
  gravity = 9.81
export const netTop = (x) => 1.524 + 0.026 * (x / 3.05) ** 2
export function launch(p, u) {
  return {
    p: p.clone(),
    u: u.clone(),
    nose: u.clone().normalize(),
    w: v(),
    spin: 0,
    roll: 0,
    net: false,
    down: false,
  }
}
// Midpoint integration of dv/dt = g - |v|v / L. Attitude is a reduced,
// underdamped weathervane model, integrated separately from the point mass.
export function translate(s, h, L) {
  const m = s.u.clone().multiplyScalar(1 - (h * 0.5 * s.u.length()) / L)
  m.y -= gravity * h * 0.5
  s.p.addScaledVector(m, h)
  s.u.addScaledVector(m, (-h * m.length()) / L)
  s.u.y -= gravity * h
}
export function flight(s, h, L = 4.6) {
  translate(s, h, L)
  const speed = s.u.length()
  if (speed > 0.001) {
    const f = Math.min(330, 5.6 * speed + 4)
    s.w.addScaledVector(error(s.nose, s.u.clone().normalize()), h * f * f)
    s.w.multiplyScalar(Math.exp(-0.65 * f * h)).clampLength(0, 450)
    integrateAxis(s.nose, s.w, h)
  }
  s.spin += (speed * 2 - s.spin) * (1 - Math.exp(-h * (1 + speed * 0.4)))
  s.roll += s.spin * h
}

export function floorResult(s, hits) {
  if (!hits) return 'Miss'
  if (s.invalid) return 'Fault'
  if (s.p.z > 0) return s.net ? 'Net' : 'Short'
  if (Math.abs(s.p.x) > 2.59 || s.p.z < -6.7) return 'Out'
  return 'In'
}

// Sweep a point against a sphere, used for cylindrical tape and posts
// after removing their longitudinal component.
function root(a, d, r) {
  const b = a.dot(d),
    c = a.lengthSq() - r * r,
    l = d.lengthSq()
  if (b >= 0 || b * b < l * c) return Infinity
  return Math.max(0, (-b - Math.sqrt(b * b - l * c)) / l)
}
export function boundary(a, b) {
  const d = sub(b, a)
  let hit
  function check(t, n, kind) {
    if (t >= 0 && t <= 1 && (!hit || t < hit.t)) hit = { t, n, kind }
  }
  if (d.y < 0) check(Math.max(0, (cork - a.y) / d.y), up, 'floor')
  if (Math.min(a.z, b.z) > 0.06 || Math.max(a.z, b.z) < -0.06) return hit
  const top = netTop(a.x)
  if (Math.abs(a.x) <= 3.05 + cork) {
    const tape = v(0, a.y - top + 0.006, a.z),
      step = v(0, d.y, d.z)
    const t = root(tape, step, cork + 0.006)
    if (t <= 1) check(t, add(tape, step, t).normalize(), 'tape')
    if (a.z * d.z < 0) {
      const f = Math.max(0, (Math.sign(a.z) * cork - a.z) / d.z)
      const y = a.y + f * d.y
      if (y <= top - 0.006 && y > top - 0.76 - cork) check(f, v(0, 0, Math.sign(a.z)), 'mesh')
    }
  }
  for (const x of [-3.05, 3.05]) {
    const r = v(a.x - x, 0, a.z),
      step = v(d.x, 0, d.z)
    const t = root(r, step, cork + 0.022)
    if (t <= 1 && a.y + d.y * t < 1.56) check(t, add(r, step, t).normalize(), 'post')
  }
  return hit
}
export function bounce(s, hit) {
  s.p.addScaledVector(hit.n, 0.0001)
  if (hit.kind === 'floor') {
    s.down = true
    s.p.y = cork
    s.u.set(0, 0, 0)
    return
  }
  const mesh = hit.kind === 'mesh'
  s.net = true
  s.u
    .addScaledVector(hit.n, -(mesh ? 1.12 : 1.34) * s.u.dot(hit.n))
    .multiplyScalar(mesh ? 0.33 : 0.78)
  s.w.addScaledVector(cross(s.nose, s.u), 4)
}
