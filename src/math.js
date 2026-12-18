// World space, SI. Looking down -Z, right handed player.
import { Vector3, Quaternion, Matrix4 } from 'three'
export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const sub = (a, b) => a.clone().sub(b)
export const add = (a, b, k = 1) => a.clone().addScaledVector(b, k)
export const cross = (a, b) => v().crossVectors(a, b)
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const ramp = (a, b, x) => {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
export const ease = (hz, dt) => 1 - Math.exp(-hz * dt)
export const Q = (x, y, z) =>
  new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)).normalize()
export const dt = 1 / 480
export const up = v(0, 1),
  front = v(0, 0, -1)
export function integrateAxis(axis, w, h) {
  const speed = w.length()
  if (speed > 1e-8) axis.applyAxisAngle(w.clone().divideScalar(speed), h * speed).normalize()
}
// Rotate a direction towards a second direction, represented as an axis-angle vector.
export function error(a, b) {
  const k = cross(a, b)
  if (k.lengthSq() < 1e-16 && a.dot(b) < 0)
    return cross(a, Math.abs(a.y) < 0.95 ? up : front).setLength(Math.PI)
  return k.setLength(Math.atan2(k.length(), a.dot(b)))
}
