import { stretchScale } from './position.js'
import { serveSpot } from './rally.js'
import { destination } from './courtPad.js'
import * as T from 'three'
import { v, sub, add, clamp, up, ease, front } from './math.js'
import { netTop } from './flight.js'
import { spec } from './arm.js'
import { machineZ } from './feeds.js'

const yAxis = v(0, 1)
export function makeView(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.03, 80)
  scene.background = new T.Color(0x10212c)
  scene.fog = new T.Fog(0x112630, 12, 32)
  scene.add(new T.HemisphereLight(0xf5fcff, 0xacc6d2, 1.9))
  const light = new T.DirectionalLight(0xfff6e6, 2.05)
  light.position.set(-4, 9, 4)
  scene.add(light)
  // Match the reference's near/far baseline widths (60% and 33% at 16:9).
  // Only viewport size changes this camera. Reserve space for the controls.
  const broadcast = new T.PerspectiveCamera(19.4, 1, 0.03, 80)
  broadcast.position.set(0, 5.48, 22.8)
  broadcast.lookAt(0, 1.17, 0)
  broadcast.updateMatrixWorld()
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    broadcast.aspect = camera.aspect
    const availableHeight = Math.max(0.2, 0.5 - 74 / innerHeight)
    broadcast.zoom = Math.min(1, availableHeight / 0.416, camera.aspect / 1.25)
    broadcast.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  const boxG = new T.BoxGeometry(),
    ballG = new T.SphereGeometry(1, 18, 12),
    rodG = new T.CylinderGeometry(1, 1, 1, 12)
  const basic = (color, opacity = 1) =>
    new T.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 })
  const matte = (color) => new T.MeshStandardMaterial({ color, roughness: 0.93 })
  function mesh(geo, mat, parent = scene) {
    const m = new T.Mesh(geo, mat)
    parent.add(m)
    return m
  }
  function box(p, size, mat, parent) {
    const m = mesh(boxG, mat, parent)
    m.position.copy(p)
    m.scale.copy(size)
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
  function ring(radius, width, color) {
    const m = mesh(new T.RingGeometry(radius - width, radius, 48), basic(color, 0.85))
    m.rotation.x = -Math.PI / 2
    return m
  }
  const white = basic(0xeef6f1),
    accent = basic(0xd3fc57),
    steel = matte(0x445769),
    dark = matte(0x152232)
  box(v(0, -0.03, 0), v(48, 0.05, 48), matte(0x233e4e))
  box(v(0, -0.01, 0), v(6.1, 0.02, 13.4), matte(0x18847d))
  for (const side of [-1, 1]) {
    for (const x of [3.03, 2.57]) box(v(x * side, 0.001, 0), v(0.04, 0.002, 13.4), white)
    for (const z of [6.68, 5.92, 2]) box(v(0, 0.001, z * side), v(6.1, 0.002, 0.04), white)
    box(v(0, 0.001, 4.34 * side), v(0.04, 0.002, 4.64), white)
    box(v(3.05 * side, 0.775, 0), v(0.044, 1.55, 0.044), dark)
    box(v(3.05 * side, 0.06, 0), v(0.17, 0.12, 0.33), steel)
    box(v(3.05 * side, 1.52, 0), v(0.048, 0.06, 0.048), accent)
  }
  // Parabolic sag. One batched grid, decimated for distant viewing.
  const strings = []
  for (let i = 0; i <= 160; i++) {
    const x = -3.05 + (6.1 * i) / 160,
      h = netTop(x)
    strings.push(v(x, h, 0), v(x, h - 0.76, 0))
  }
  for (let i = 0; i < 16; i++) {
    const a = -3.05 + (6.1 * i) / 16,
      b = a + 6.1 / 16
    box(
      v((a + b) / 2, (netTop(a) + netTop(b)) / 2 - 0.019, 0),
      v(b - a + 0.002, 0.038, 0.009),
      white,
    ).rotation.z = Math.atan((netTop(b) - netTop(a)) / (b - a))
    for (let j = 1; j <= 20; j++)
      strings.push(v(a, netTop(a) - 0.038 * j, 0), v(b, netTop(b) - 0.038 * j, 0))
  }
  scene.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(strings),
      new T.LineBasicMaterial({ color: 0x081a25, transparent: true, opacity: 0.44 }),
    ),
  )
  const feeder = new T.Group()
  scene.add(feeder)
  feeder.position.z = machineZ
  const tube = box(v(0, 0.5, 0), v(0.055, 1, 0.055), steel, feeder)
  const gun = box(v(), v(0.34, 0.26, 0.4), dark, feeder)
  const muzzle = box(v(), v(0.23, 0.092, 0.04), accent, feeder)
  for (const side of [-1, 1]) line(v(0, 0.35, 0), v(0.25 * side, 0.04, 0), 0.027, steel, feeder)
  shadow(0.35, 0.22, 0.4, feeder).position.set(0, 0.006, 0)
  function athlete(far) {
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
        shoe.rotation.y = Math.atan2(f.toe.x, f.toe.z)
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
    return (player, depth) => {
      root.visible = !!player
      if (!player) return
      const { b, c } = player,
        pose = c.pose
      hoop.material = depth ? blueHoop : accent
      ground.position.set(b.p.x, 0.003, b.p.z)
      ground.material.opacity = 0.27 - b.air * 0.23
      feet.forEach((fn, i) => fn(b.feet[i]))
      pelvis.position.copy(b.pelvis)
      pelvis.rotation.y = -b.hipTurn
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
      cap.position.copy(b.head).add(v(0, 0.046, 0.015))
      racket.position.copy(pose.grip)
      racket.quaternion.copy(pose.q)
    }
  }
  const human = athlete(false),
    opponent = athlete(true)
  const shuttle = new T.Group()
  scene.add(shuttle)
  const skirt = mesh(new T.CylinderGeometry(0.012, 0.033, 0.061, 16, 1, true), white, shuttle)
  skirt.position.y = -0.039
  white.side = T.DoubleSide
  ball(0.013, accent, shuttle)
  line(v(0, -0.014), v(0, -0.009), 0.015, dark, shuttle)
  const mark = ring(0.114, 0.023, 0xdeff66),
    shade = shadow(0.076, 0.076, 0.65)
  // Drop both true world positions onto the court. The dashed guides
  // share the camera with the athlete and disappear behind solid geometry.
  function dropLine(color) {
    const geometry = new T.BufferGeometry().setFromPoints([v(), up])
    const material = new T.LineDashedMaterial({
      color,
      dashSize: 0.052,
      gapSize: 0.055,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    })
    const m = new T.Line(geometry, material)
    m.computeLineDistances()
    scene.add(m)
    return (point, visible) => {
      m.visible = visible
      if (!visible) return
      m.position.set(point.x, 0.012, point.z)
      m.scale.y = Math.max(0.001, point.y - 0.032)
      material.scale = m.scale.y
    }
  }
  const shuttleDrop = dropLine(0xd2fa64),
    headDrop = dropLine(0x65dcff)
  const headMark = ring(0.112, 0.024, 0x65dcff)
  headMark.material.opacity = 1
  const stringSpot = ball(0.022, basic(0x48ccff))
  const blueHoop = basic(0x65dcff)
  const debug = new T.Group()
  scene.add(debug)
  const normal = new T.ArrowHelper(front, v(), 0.36, 0x76daff, 0.075, 0.04)
  debug.add(normal)
  const imprint = ball(0.016, basic(0xff642d), debug)
  const hitVector = new T.ArrowHelper(front, v(), 0.5, 0xff7733, 0.075, 0.04)
  debug.add(hitVector)
  const desired = ball(0.042, basic(0xfa62c5), debug),
    com = ball(0.05, basic(0x74ceff), debug)
  const actual = ball(0.02, accent, debug)
  const dots = Array.from({ length: 16 }, () => ball(0.029, basic(0xfff590), debug))
  debug.traverse((o) => {
    o.renderOrder = 5
    if (o.material) o.material.depthTest = false
  })
  function track(color) {
    const geom = new T.BufferGeometry()
    const pos = new T.BufferAttribute(new Float32Array(600 * 3), 3)
    geom.setAttribute('position', pos)
    const m = new T.Line(geom, new T.LineBasicMaterial({ color, transparent: true, opacity: 0.77 }))
    m.frustumCulled = false
    scene.add(m)
    return (samples, index, limit) => {
      let count = 0
      while (count < limit && samples[samples.length - 1 - count]?.[index]) count++
      for (let i = 0; i < count; i++) {
        const p = samples[samples.length - count + i][index]
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      geom.setDrawRange(0, count)
      pos.needsUpdate = true
    }
  }
  const racketPath = track(0xf975cb),
    shuttlePath = track(0xe2ff89)
  const aboveFrame = mesh(new T.ConeGeometry(0.084, 0.115, 3), accent)
  const padTarget = mesh(new T.RingGeometry(0.14, 0.178, 40), basic(0xffbd56))
  padTarget.rotation.x = -Math.PI / 2
  const pin = ball(0.036, basic(0xffbd56))
  // The inner oval is a stance target. The dashed perimeter marks the
  // estimated stretch range. The dot follows the player's actual base.
  const zoneGroup = new T.Group()
  scene.add(zoneGroup)
  const colors = { balanced: 0x67ff99, stretch: 0xffd259, far: 0xff6c62 }
  function zoneBand(inner, outer, color, opacity, dashed = false) {
    const geo = new T.RingGeometry(inner, outer, 96)
    // Skip alternate pairs of wedges (two triangles per wedge).
    if (dashed) geo.setIndex(Array.from(geo.index.array).filter((_, i) => i % 24 < 12))
    const band = mesh(geo, basic(color, opacity), zoneGroup)
    band.rotation.x = -Math.PI / 2
  }
  zoneBand(0, 1, colors.balanced, 0.26)
  zoneBand(0.895, 1, colors.balanced, 0.98)
  zoneBand(1, stretchScale, colors.stretch, 0.095)
  zoneBand(stretchScale - 0.077, stretchScale, colors.stretch, 0.9, true)
  const footMark = ball(0.061, basic(colors.balanced))
  footMark.scale.y *= 0.75
  const footEdge = ring(0.085, 0.038, 0x083338)
  const projected = v()
  let lastCam
  function draw(g, ui, elapsed, history, zone) {
    const { b, c, s } = g,
      pose = c.pose
    const y = (g.s && !g.s.down && !g.rally ? g.delivery : ui.feed)[3]
    tube.position.y = y / 2
    tube.scale.y = y
    gun.position.y = y
    muzzle.position.set(0, y, 0.205)
    feeder.visible = !g.rally
    zoneGroup.visible = footMark.visible = footEdge.visible = !!zone
    if (zone) {
      zoneGroup.position.set(zone.x, 0.004, zone.z)
      zoneGroup.scale.set(zone.width, 1, zone.depth)
      footMark.material.color.set(colors[zone.status])
      footMark.position.set(b.p.x, 0.045, b.p.z)
      footEdge.position.set(b.p.x, 0.012, b.p.z)
    }
    human(g, ui.depth)
    opponent(g.cpu, false)
    mark.visible = shade.visible = !!s
    shuttle.visible = !!s || !!g.rally
    if (g.rally && !s) {
      shuttle.position.copy(serveSpot)
      shuttle.quaternion.setFromUnitVectors(up, v(-0.05, -0.02, 0.06).normalize())
      shuttle.scale.setScalar(1.5)
    }
    if (s) {
      shuttle.position.copy(s.p)
      shuttle.quaternion.setFromUnitVectors(up, s.nose)
      shuttle.rotateY(s.roll)
      // Keep the bright cork readable at the far end without cancelling
      // the change in angular size as it approaches the player.
      const distance = (ui.cam === 0 ? broadcast : camera).position.distanceTo(s.p)
      const scale =
        ui.cam === 0
          ? 1.6 * Math.sqrt(distance / 22.8)
          : ui.depth
            ? 1.44 * Math.sqrt(distance / 4.5)
            : distance * 0.235
      shuttle.scale.setScalar(s.down ? 1 : clamp(scale, 1, 3.9))
      shade.position.set(s.p.x, 0.006, s.p.z)
      mark.position.set(s.p.x, 0.007, s.p.z)
      mark.material.opacity = 0.92
      mark.scale.setScalar(s.down ? 2.1 : 1)
      mark.material.color.set(
        s.down && (g.rally ? g.result !== 'You win' : g.result !== 'In') ? 0xff9d70 : 0xdeff66,
      )
    }
    padTarget.visible = pin.visible = !!g.pad
    if (g.pad) {
      const p = destination(g.pad.mark ?? g.pad.cursor)
      padTarget.position.set(p.x, 0.013, p.z)
      pin.position.copy(padTarget.position)
    }
    const compare = ui.depth && !s?.down && !g.hits.length && (!g.rally || g.rally.turn === 'you')
    headMark.visible = stringSpot.visible = compare
    headMark.position.set(pose.center.x, 0.009, pose.center.z)
    stringSpot.position.copy(pose.center)
    headDrop(pose.center, compare)
    shuttleDrop(s?.p, !!s && compare)
    debug.visible = ui.debug
    if (ui.debug) {
      const impact = g.hits.at(-1)
      imprint.visible = hitVector.visible = !!impact
      if (impact) {
        imprint.position.copy(impact.point)
        hitVector.position.copy(impact.point)
        hitVector.setDirection(impact.normal)
      }
      desired.position.copy(c.desired)
      actual.position.copy(pose.center)
      com.position.copy(b.com)
      normal.position.copy(pose.center)
      normal.setDirection(pose.n)
      const joints = [
        b.head,
        b.pelvis,
        b.chest,
        b.shoulder,
        b.left,
        c.elbow,
        pose.grip,
        b.freeElbow,
        b.free,
        ...b.feet.flatMap((f) => [f.hip, f.knee, f.p]),
      ]
      dots.forEach((d, i) => {
        d.visible = !!joints[i]
        if (d.visible) d.position.copy(joints[i])
      })
    }
    racketPath(history, 0, ui.paths ? 100 : 0)
    shuttlePath(history, 1, s ? (ui.paths ? 600 : 12) : 0)
    // Keep the entire far court ahead of the fog in the long-lens view.
    scene.fog.near = ui.cam === 0 ? 31 : 12
    scene.fog.far = ui.cam === 0 ? 46 : 32
    // Indicate exceptionally high lifts without moving the broadcast camera.
    aboveFrame.visible = false
    if (ui.cam === 0) {
      if (s && projected.copy(s.p).project(broadcast).y > 1) {
        projected.y = 1 - 30 / innerHeight
        aboveFrame.position.copy(projected).unproject(broadcast)
        aboveFrame.quaternion.copy(broadcast.quaternion)
        aboveFrame.visible = true
      }
      lastCam = ui.cam
      renderer.render(scene, broadcast)
      return
    }
    const base = ui.depth
      ? v(b.p.x * 0.9 + 2.33, 2.68, b.p.z + 4.0)
      : v(b.p.x * 0.88 + 0.64, 2.54, b.p.z + 4.62)
    const lift = s && !s.down ? clamp((s.p.y - 3.25) * 0.3, 0, 1.42) : 0

    let target = v(b.p.x * 0.57 + 0.24, 1.06 + lift, b.p.z - 3.45),
      fov = 55 + lift * 6
    if (ui.depth) {
      // Pull back for high, deep feeds. Settle before overhead contact so
      // camera travel doesn't obscure the final movement of the strings.
      const high = s && !s.down ? clamp((s.p.y - 3.2) * 0.34, 0, 1.55) : 0
      const deep = high
        ? clamp((s.p.y - 4.65 + (s.p.z - b.p.z + 1.45) * 0.78) * 0.86, 0, 2.4) * clamp(high * 3)
        : 0
      base.z += high * 1.25 + deep
      base.y += high * 0.25 + deep * 0.4
      target.set(b.p.x * 0.68 - 0.47, 1.16 + high * 1.3 + deep * 0.22, b.p.z - 2.4)
      fov = 56 + high * 6 + deep * 3
    } else base.z += lift * 1.26
    if (ui.cam === 1) {
      base.set(10.7, 3.35, 0)
      target.set(0, 1.8, 0)
      fov = 57
    }
    if (ui.cam === 2) {
      base.set(0, 12.8, 4.5)
      target.set(0, 0, 0)
      fov = 65
    }
    if (ui.cam === 3) {
      base.set(0, 3.95, 10.7)
      target.set(0, 1.3, 2)
      fov = 52
    }
    const smooth = ui.cam === lastCam ? ease(14, elapsed) : 1
    lastCam = ui.cam
    camera.position.lerp(base, smooth)
    const aim = (camera.userData.aim ??= target.clone())
    aim.lerp(target, smooth)
    camera.lookAt(aim)
    camera.fov += (fov + clamp(1.26 - camera.aspect, 0, 0.6) * 34 - camera.fov) * smooth
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }
  function screen(world) {
    const p = world.clone().project(lastCam === 0 ? broadcast : camera)
    return { x: ((1 + p.x) * innerWidth) / 2, y: ((1 - p.y) * innerHeight) / 2 }
  }
  return { draw, screen }
}
