import { gapTicks, slideBlocked, trailTicks } from './courtPad.js'
import { clamp } from './math.js'

// Anchor the half-court to the player's floor projection. Draw in screen
// space so the same mouse movement remains readable from every camera.
export function drawPad(canvas, g, foot, landing, chase) {
  const { pad, tick } = g
  const scale = clamp(innerHeight / 860, 0.7, 1.3)
  const w = 176 * scale,
    h = 88 * scale,
    ratio = Math.min(2, devicePixelRatio)
  const bottom = innerWidth > 850 ? innerHeight - 97 : innerHeight * 0.73
  const top = Math.min(foot.y + 7, bottom - h + (chase ? 10 : 0))
  // Reserve space for the prompt and stats when the player is deep.
  // Near the baseline, shift beside the shoes instead of covering them.
  const low = top + h > innerHeight - 205
  const left = low ? Math.min(innerWidth * 0.35, innerWidth / 2 - w / 2) : 4
  const right = innerWidth - w - (low && innerWidth > 620 ? Math.min(innerWidth * 0.28, 270) : 4)
  const offset =
    !chase && top < foot.y - 4 ? (foot.x > (left + right + w) / 2 ? -1 : 1) * w * 0.98 : 0
  const x = clamp(foot.x - w / 2 + offset, left, right)
  const y = clamp(top, 75, innerHeight - h - 64)
  canvas.style.left = x + 'px'
  canvas.style.top = y + 'px'
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(canvas.width / 176, 0, 0, canvas.height / 88, 0, 0)
  ctx.clearRect(0, 0, 176, 88)
  const coord = ({ x, y }) => [88 + x * (70 - 8 * y), 44 - y * 34]
  function path(points, color, width) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  function circle(p, r, color, fill = false) {
    ctx.beginPath()
    ctx.arc(...coord(p), r, 0, Math.PI * 2)
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.lineWidth = 1.6
    if (fill) ctx.fill()
    else ctx.stroke()
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  path(
    [
      [26, 10],
      [150, 10],
      [166, 78],
      [10, 78],
      [26, 10],
    ],
    '#ccede999',
    1.3,
  )
  // Keep the landing circle legible when it falls under the court pad.
  const overlap =
    landing &&
    Math.abs(landing.x - x - w / 2) < w / 2 + 16 &&
    Math.abs(landing.y - y - h / 2) < h / 2 + 12
  ctx.fillStyle = overlap ? '#071d2936' : '#071d29b0'
  ctx.fill()
  path(
    [
      [24, 18],
      [152, 18],
    ],
    '#dbf6ed61',
    1,
  )
  path(
    [
      [15, 58],
      [161, 58],
    ],
    '#dbf6ed87',
    1,
  )
  path(
    [
      [88, 10],
      [88, 58],
    ],
    '#dbf6ed87',
    1,
  )
  path(
    [
      [10, 78],
      [166, 78],
    ],
    '#dcefea',
    2.3,
  )
  for (let i = 1; i < pad.trail.length; i++) {
    const a = pad.trail[i - 1],
      b = pad.trail[i]
    if (b.tick - a.tick > gapTicks) continue
    const strength = clamp(1 - (tick - b.tick) / trailTicks)
    path([coord(a.p), coord(b.p)], 'rgba(255,192,80,' + strength + ')', 1 + 3 * strength)
  }
  if (slideBlocked(pad) && !g.result) circle(pad.cursor, 8, '#ff8269')
  if ((g.assist.stroke || g.motion?.committed) && pad.mark) circle(pad.mark, 7, '#ffbf59')
  circle(pad.cursor, 5.3, '#352618', true)
  circle(pad.cursor, 4.1, '#ffc363', true)
  circle(pad.cursor, 1.8, 'white', true)
}
