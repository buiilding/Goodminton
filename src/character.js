import * as T from 'three'
import { v, sub, add, clamp, front } from './math.js'
import { spec } from './arm.js'
const yAxis = v(0, 1)
export function makeAthlete(scene, far = false) {
  const ballG = new T.SphereGeometry(1, 18, 12),
    rodG = new T.CylinderGeometry(1, 1, 1, 12)
  const basic = (color, opacity = 1) =>
    new T.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 })
  const matte = (color) => new T.MeshStandardMaterial({ color, roughness: 0.93 })
  function mesh(geo, mat, parent = scene) {
    const m = new T.Mesh(geo, mat)
    parent.add(m)
    return m
  }
  function ball(radius, mat, parent) {
    const m = mesh(ballG, mat, parent)
    m.scale.setScalar(radius)
    return m
  }
  function line(a, b, r, mat, parent) {
    const m = mesh(rodG, mat, parent)
    m.scale.set(r, a.distanceTo(b), r)
    m.position.lerpVectors(a, b, 0.5)
    m.quaternion.setFromUnitVectors(yAxis, sub(b, a).normalize())
    return m
  }
  function shadow(w, d, opacity, parent) {
    const m = mesh(new T.CircleGeometry(1, 32), basic(0x00171d, opacity), parent)
    m.rotation.x = -Math.PI / 2
    m.scale.set(w, d, 1)
    return m
  }
  const white = basic(0xeef6f1),
    accent = basic(0xd3fc57),
    dark = matte(0x152232),
    blueHoop = basic(0x65dcff)
  const root = new T.Group()
  if (far) root.rotation.y = Math.PI
  scene.add(root)
  const skin = matte(0xc67c52),
    shirt = matte(far ? 0x49bcff : 0xff5a24),
    shorts = matte(0x18243a),
    sock = matte(0xf1f5ef),
    hair = matte(0x291f24)
  function limb(mat, r1, r2 = r1) {
    const m = mesh(new T.CylinderGeometry(r2, r1, 1, 14), mat, root)
    return (a, b) => {
      m.position.lerpVectors(a, b, 0.5)
      m.scale.y = a.distanceTo(b)
      m.quaternion.setFromUnitVectors(yAxis, sub(b, a).normalize())
    }
  }
  const torso = mesh(new T.CylinderGeometry(1, 0.78, 1, 18), shirt, root)
  const pelvis = ball(1, shorts, root)
  pelvis.scale.set(0.186, 0.135, 0.131)
  const collar = limb(shirt, 0.074),
    neck = limb(skin, 0.062),
    head = ball(1, skin, root),
    cap = ball(1, hair, root)
  head.scale.set(0.098, 0.128, 0.106)
  cap.scale.set(0.105, 0.102, 0.112)
  const feet = [0, 1].map(() => {
    const thigh = limb(skin, 0.079, 0.056),
      hem = limb(shorts, 0.098, 0.092),
      knee = ball(0.057, skin, root)
    const shin = limb(skin, 0.059, 0.036),
      socks = limb(sock, 0.047, 0.052),
      shoe = ball(1, sock, root)
    const contact = shadow(0.119, 0.188, 0.39, root)
    shoe.scale.set(0.074, 0.065, 0.146)
    return (f) => {
      thigh(f.hip, f.knee)
      hem(f.hip, f.hip.clone().lerp(f.knee, 0.52))
      knee.position.copy(f.knee)
      shin(f.knee, f.p)
      socks(f.p, f.p.clone().lerp(f.knee, 0.33))
      shoe.position.copy(add(f.p, f.toe, 0.043))
      shoe.position.y -= 0.014
      const pitch = f.pitch ?? 0
      shoe.rotation.set(-pitch, Math.atan2(f.toe.x, f.toe.z), 0, 'YXZ')
      shoe.position.y += 0.044 * Math.max(0, Math.sin(pitch))
      contact.position.set(shoe.position.x, 0.005, shoe.position.z)
      contact.rotation.z = shoe.rotation.y
      contact.material.opacity = clamp(0.48 - f.p.y, 0.04, 0.5)
    }
  })
  const arms = [0, 1].map(() => {
    const shoulder = ball(0.072, shirt, root),
      upper = limb(skin, 0.053, 0.04),
      sleeve = limb(shirt, 0.071, 0.062)
    const fore = limb(skin, 0.046, 0.028),
      elbow = ball(0.042, skin, root),
      palm = ball(0.052, skin, root),
      band = limb(sock, 0.037)
    return (a, b, c) => {
      shoulder.position.copy(a)
      upper(a, b)
      sleeve(a, a.clone().lerp(b, 0.41))
      fore(b, c)
      elbow.position.copy(b)
      palm.position.copy(c)
      band(c.clone().lerp(b, 0.15), c.clone().lerp(b, 0.27))
    }
  })
  const ground = shadow(0.43, 0.26, 0.25, root)
  const racket = new T.Group()
  root.add(racket)
  line(v(0, -spec.grip), v(0, 0.087), 0.016, dark, racket)
  line(v(0, 0.087), v(0, spec.head - spec.length), 0.007, white, racket)
  const hoop = mesh(new T.TorusGeometry(1, 0.052, 8, 56), accent, racket)
  hoop.position.y = spec.head
  hoop.scale.set(spec.width, spec.length, 0.1)
  const bed = []
  for (let i = -8; i <= 8; i++) {
    const h = i / 9,
      k = Math.sqrt(1 - h * h)
    for (const swap of [true, false])
      for (const sign of [-1, 1])
        bed.push(
          v((swap ? h : sign * k) * spec.width, spec.head + (swap ? sign * k : h) * spec.length),
        )
  }
  racket.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(bed),
      new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62 }),
    ),
  )
  const update = (player, depth) => {
    root.visible = !!player
    if (!player) return
    const { b, c } = player,
      pose = c.pose
    hoop.material = depth ? blueHoop : accent
    ground.position.set(b.p.x, 0.003, b.p.z)
    ground.material.opacity = 0.27 - b.air * 0.23
    feet.forEach((fn, i) => fn(b.feet[i]))
    pelvis.position.copy(b.pelvis)
    if (b.pelvisQuaternion) pelvis.quaternion.copy(b.pelvisQuaternion)
    else pelvis.rotation.set(0, -b.hipTurn, 0)
    const spine = sub(b.chest, b.pelvis),
      side = sub(b.shoulder, b.left).normalize()
    torso.position.lerpVectors(b.pelvis, b.chest, 0.51)
    torso.scale.set(0.205, spine.length() + 0.042, 0.137)
    torso.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(side, spine.normalize(), side.clone().cross(spine)),
    )
    arms[0](b.shoulder, c.elbow, pose.grip)
    arms[1](b.left, b.freeElbow, b.free)
    collar(b.shoulder, b.left)
    neck(b.chest, b.head)
    head.position.copy(b.head)
    const gaze = b.technique
    const look = front.clone()
    if (gaze) look.lerp(gaze.gaze, gaze.weight).normalize()
    head.quaternion.setFromUnitVectors(front, look)
    cap.quaternion.copy(head.quaternion)
    cap.position.copy(b.head).add(v(0, 0.046, 0.015).applyQuaternion(head.quaternion))
    racket.position.copy(pose.grip)
    racket.quaternion.copy(pose.q)
  }
  update.root = root
  return update
}
