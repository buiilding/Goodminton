// Orthographic side view. One scale for height and court depth, net to the right.
// These coordinates are observations only. Nothing feeds back into the stroke.
export function gapText(delta) {
  const cm = (n) => Math.round(Math.abs(n) * 100)
  return (
    [
      [delta.z, 'behind', 'ahead'],
      [delta.y, 'above', 'below'],
      [delta.x, 'right', 'left'],
    ]
      .filter(([n]) => cm(n) > 0)
      .map(([n, pos, neg]) => cm(n) + ' cm ' + (n > 0 ? pos : neg))
      .join(' · ') || 'Centered'
  )
}

export function makeDepthView(canvas) {
  const ctx = canvas.getContext('2d')
  const lime = '#d2fa64',
    blue = '#65dcff'
  const w = 300,
    h = 210,
    anchor = 97,
    floor = 192,
    scale = 47
  canvas.width = w * 2
  canvas.height = h * 2
  ctx.scale(2, 2)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  function path(color, thickness, ...points) {
    ctx.strokeStyle = color
    ctx.lineWidth = thickness
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.stroke()
  }
  function dot([x, y], radius, color) {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  function label(text, x, y, color, align = 'left') {
    ctx.fillStyle = color
    ctx.font = '600 13px "Inter Tight Variable", sans-serif'
    ctx.textAlign = align
    ctx.fillText(text, x, y)
  }
  return function draw(g, enabled, history, prediction) {
    canvas.hidden = !enabled
    if (!enabled) return
    const { b, c, s } = g
    const missed = g.result === 'Miss' || (g.result === 'CPU wins' && g.rally?.reason === 'In')
    const miss = missed && g.closest?.head ? g.closest : null
    const root = miss?.base ?? b.p.z
    const xy = (p) => [anchor + (root - p.z) * scale, floor - p.y * scale]
    const head = miss?.head ?? c.pose.center
    const grip = miss?.grip ?? c.pose.grip
    const shuttle = miss?.cork ?? s?.p
    const [rx, ry] = xy(head)
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.beginPath()
    ctx.rect(8, 30, w - 16, h - 32)
    ctx.clip()
    for (let i = 1; i <= 3; i++) {
      const y = floor - i * scale
      path('#ffffff15', 1, [10, y], [w - 10, y])
    }
    path('#7797a2', 1, [10, floor], [w - 10, floor])
    for (let i = -1; i <= 4; i++) {
      const x = anchor + i * scale
      path('#7797a2', 1, [x, floor], [x, floor + 4])
    }
    if (prediction) path('#b2edff99', 1.6, ...prediction.map(xy))
    if (!miss) {
      for (const f of b.feet) path('#7292a5', 5, xy(f.p), xy(f.knee), xy(f.hip))
      path('#829fae', 3.5, xy(b.left), xy(b.freeElbow), xy(b.free))
      path('#ee7547', 10, xy(b.pelvis), xy(b.chest))
      dot(xy(b.head), 5, '#c6d6dd')
      path('#e3edf1', 4, xy(b.shoulder), xy(c.elbow), xy(grip))
      if (s && history.length > 1) {
        const trail = history
          .slice(-32)
          .filter((p) => p[1])
          .map((p) => xy(p[1]))
        if (trail.length > 1) path('#d2fa6477', 1.8, ...trail)
      }
    }
    ctx.setLineDash([2, 4])
    path('#65dcff88', 1, [rx, ry], [rx, floor])
    ctx.setLineDash([])
    path(blue, 2.5, xy(grip), [rx, ry])
    dot([rx, ry], 5, blue)
    dot([rx, ry], 2, '#123244')
    path(blue, 3, [rx - 4, floor], [rx + 4, floor])
    if (shuttle) {
      const [x, y] = xy(shuttle)
      const sx = Math.max(17, Math.min(w - 17, x)),
        sy = Math.max(40, y)
      ctx.setLineDash([2, 4])
      path('#d2fa6488', 1, [sx, sy], [sx, floor])
      ctx.setLineDash([])
      if (x !== sx || y !== sy) {
        const a = Math.atan2(y - sy, x - sx)
        ctx.save()
        ctx.translate(sx, sy)
        ctx.rotate(a)
        path(lime, 2, [-4, -5], [2, 0], [-4, 5])
        ctx.restore()
      } else {
        dot([x, y], 4.3, lime)
        path(lime, 3, [x - 4, floor], [x + 4, floor])
      }
    }
    ctx.restore()
    label(miss ? 'Closest pass' : 'Side view', 13, 21, '#fff')
    if (shuttle) {
      const gap = head.z - shuttle.z
      const distance = Math.abs(gap)
      label(
        distance < 0.025
          ? 'Same depth'
          : distance.toFixed(2) + ' m ' + (gap > 0 ? 'ahead' : 'behind'),
        w - 13,
        21,
        lime,
        'right',
      )
    }
  }
}
