import '@fontsource-variable/inter-tight'
import './style.css'
import { create, FixedClock, defaults } from './sim.js'
import { feeds } from './feeds.js'
import { makeFlightGuide } from './landing.js'
import { dt, clamp } from './math.js'
import { makeDepthView, gapText } from './depth.js'
import { cueBand, slideBlocked } from './courtPad.js'
import { drawPad } from './padView.js'
import { cycleView, playViews, studyViews, shoulderView } from './camera.js'
import { makeView } from './view.js'
import { Tape } from './record.js'
import { unlock, play } from './sound.js'
import { loadMotion } from './motion/library.js'

const el = (id) => document.getElementById(id)
const court = el('court'),
  view = makeView(court),
  depthView = makeDepthView(el('profile')),
  flightGuide = makeFlightGuide(),
  clock = new FixedClock()
const mode = el('mode'),
  preset = el('preset')
let motionId = null,
  motionLoading = false,
  motionLoadSerial = 0
const newDrill = () =>
  create({
    assisted: mode.value === 'assisted',
    courtPad: mode.value === 'pad',
    opponent: preset.value === 'cpu',
    watch: preset.value === 'watch',
    recorded: ['recorded', 'timed'].includes(mode.value) ? motionId : null,
    recordedTiming: mode.value === 'timed',
  })
let live = newDrill(),
  tape = new Tape(),
  replay = null,
  paused = false,
  rate = 1
let dx = 0,
  dy = 0,
  buttons = 0,
  hit = false,
  centerPad = false,
  action,
  queue,
  keys = new Set(),
  params = {},
  history = []
let contacts = 0,
  total = 0,
  lastExit,
  activePanel = '',
  muted = false,
  fps = 60,
  repeatAt = Infinity
let running = false,
  whoosh = 0
const ui = {
  cam: playViews[0],
  tracking: false,
  playerRight: false,
  feed: [...feeds['High lift']],
  auto: false,
  interval: 3.5,
  shuffle: false,
  paths: false,
  debug: false,
  guide: true,
  landing: true,
  prediction: true,
  moveAssist: true,
  depth: true,
}
const model = { ...defaults }
const locked = () => document.pointerLockElement === court
const state = () => replay?.state ?? live
const frozen = () => paused || !!activePanel || motionLoading
const sound = (...args) => {
  if (!muted) play(...args)
}
function clearInput() {
  keys.clear()
  hit = centerPad = false
  buttons = 0
  dx = dy = 0
  action = undefined
}
function grab() {
  unlock()
  if (!locked() && !live.rally?.watch)
    court.requestPointerLock()?.catch(() => {
      paused = true
      set('tip', 'Click the court again to capture the mouse.')
    })
}
function panel(which = '') {
  activePanel = which === activePanel ? '' : which
  if (activePanel) {
    if (locked() && running && !replay) paused = true
    if (locked()) document.exitPointerLock()
    clearInput()
  }
  for (const name of ['settings', 'controls', 'physics']) el(name).hidden = name !== activePanel
  el('panel').hidden = !activePanel
  el('panelTitle').textContent =
    {
      settings: live.rally ? 'Rally settings' : 'Feed settings',
      controls: 'Controls',
      physics: 'Analysis',
    }[activePanel] ?? ''
}
function reset() {
  replay = null
  live = newDrill()
  live.params = { ...model }
  tape = new Tape()
  queue = undefined
  repeatAt = Infinity
  running = false
  history = []
  whoosh = 0
  clearInput()
  paused = false
  if (activePanel) panel()
  if (live.rally?.watch) send()
}
function send() {
  if (replay) stopReplay()
  if (live.rally && live.s && !live.result) {
    paused = false
    return
  }
  queue = live.rally
    ? 'serve'
    : ui.shuffle
      ? Object.values(feeds)[Math.floor(Math.random() * Object.keys(feeds).length)]
      : ui.feed.slice()
  paused = false
  running = true
}
function stopReplay() {
  replay = null
  history = []
  clearInput()
  paused = true
}
function startReplay() {
  if (replay) {
    stopReplay()
    return
  }
  const start = Math.max(
    0,
    live.rally?.start ?? (live.release != null ? live.release - 190 : live.tick - 1920),
  )
  replay = (tape.last ?? tape).replay(start)
  if (replay) {
    paused = false
    clearInput()
    history = []
  }
}
function tick(remaining = 1) {
  const g = state()
  if (replay) {
    if (!replay.next()) {
      paused = true
      return
    }
  } else {
    if (g.rally?.watch && g.result && (g.tick - g.finish) * dt >= 2) send()
    if (!g.rally && running && ui.auto && g.tick >= repeatAt && g.result) send()
    const input = {}
    if (queue) {
      if (queue === 'serve') input.serve = true
      else {
        input.feed = queue
        total++
        repeatAt = g.tick + Math.round(ui.interval / dt)
        sound('feed')
      }
      queue = undefined
      history = []
    }
    if (action) {
      input.action = action
      action = undefined
    }
    if (hit) input.hit = true
    if (centerPad) input.centerPad = true
    hit = centerPad = false
    if ((g.assist || g.motion) && buttons)
      input.face = Number(!!(buttons & 2)) - Number(!!(buttons & 1))
    if (dx || dy) {
      // Spread a frame's accumulated motion over its simulation ticks. This
      // keeps the speed estimate stable across different display rates.
      const count = g.assist || g.motion ? remaining : 1
      input.dx = dx / count
      input.dy = dy / count
      dx -= input.dx
      dy -= input.dy
    }
    if (Object.keys(params).length) {
      input.params = params
      params = {}
    }
    const x = Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
      z = Number(keys.has('KeyS')) - Number(keys.has('KeyW'))
    if (!g.rally?.watch) {
      if (x) input.x = x
      if (z) input.z = z
      if ((!g.motion || g.motion.timingControlled) && ui.moveAssist && (x || z)) input.moveAssist = true
    }
    const [left, right] = g.b.feet
    const leftDown = left.planted
    const rightDown = right.planted
    tape.record(g, input)
    if (!g.rally && g.event && g.hits.at(-1)?.tick === g.tick) {
      if (g.hits.length === 1) contacts++
      lastExit = g.hits.at(-1).exit
    }
    if (g.event) sound(g.event, g.rally?.last?.tick === g.tick ? g.rally.last.speed : g.speed)
    if (g.speed > 19 && g.tick > whoosh) {
      sound('swing')
      whoosh = g.tick + 123
    }
    // Trigger once on touchdown, even if both feet land together.
    if ((!leftDown && left.planted) || (!rightDown && right.planted)) sound('step')
  }
  if (!g.rally && g.release === g.tick) history = []
  if (g.tick % 3 === 0) {
    history.push([g.c.pose.center.clone(), g.s?.p.clone()])
    if (history.length > 600) history.shift()
  }
}
const actions = {
  ShiftLeft: 'split',
  ShiftRight: 'split',
  Space: 'jump',
  KeyE: 'lunge',
  KeyQ: 'dive',
}
function command(code) {
  if (code === 'KeyH') {
    panel('controls')
    return
  }
  if (code === 'KeyF') {
    panel('settings')
    return
  }
  if (code === 'Backquote') {
    if (activePanel !== 'physics') {
      ui.debug = true
      el('debug').checked = true
    } else {
      ui.debug = false
      el('debug').checked = false
    }
    panel('physics')
    return
  }
  if (code === 'KeyM') {
    muted = !muted
    el('sound').classList.toggle('muted', muted)
    return
  }
  if (activePanel) return
  if (live.rally?.watch && (actions[code] || ['KeyB', 'KeyX', 'KeyZ', 'KeyJ'].includes(code)))
    return
  switch (code) {
    case 'KeyB':
      mode.selectedIndex = (mode.selectedIndex + 1) % mode.options.length
      mode.onchange()
      break
    case 'KeyX':
      if ((live.pad || live.motion) && !paused && !replay && !motionLoading) hit = true
      break
    case 'KeyZ':
      if (live.pad && !paused && !replay) centerPad = true
      break
    case 'KeyP':
      paused = !paused
      clearInput()
      break
    case 'KeyT':
      rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1
      break
    case 'KeyJ':
      ui.moveAssist = el('moveAssist').checked = !ui.moveAssist
      break
    case 'KeyY':
      ui.prediction = el('prediction').checked = !ui.prediction
      break
    case 'KeyG': {
      ui.depth = !ui.depth
      const toggle = document.querySelector('[data-key="KeyG"]')
      toggle.classList.toggle('active', ui.depth)
      toggle.setAttribute('aria-pressed', String(ui.depth))
      break
    }
    case 'Tab':
      if (ui.cam === shoulderView) ui.tracking = !ui.tracking
      break
    case 'KeyL':
      if (ui.cam === shoulderView) ui.playerRight = !ui.playerRight
      break
    case 'KeyC':
      ui.cam = cycleView(ui.cam, playViews)
      break
    case 'KeyK':
      ui.cam = cycleView(ui.cam, studyViews)
      break
    case 'KeyV':
      startReplay()
      break
    case 'KeyR':
      reset()
      break
    case 'Period':
      paused = true
      tick()
      break
    case 'Enter':
      grab()
      send()
      break
    default:
      if (actions[code] && !paused && !replay) action = actions[code]
  }
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (activePanel) panel()
    return
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.target.tagName === 'INPUT' && activePanel) return
  if (e.code === 'Tab') {
    if (activePanel || ui.cam !== shoulderView || (!locked() && e.target !== document.body)) return
    e.preventDefault()
  }
  if (e.code === 'Space' || e.code === 'Enter') e.preventDefault()
  if (!e.repeat) {
    keys.add(e.code)
    command(e.code)
  }
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  clearInput()
  if (running || replay) paused = true
})
document.addEventListener('pointerlockchange', () => {
  clearInput()
  if (!locked() && running && !activePanel && !replay && !live.rally?.watch) paused = true
})
async function activateMotion(id) {
  const serial = ++motionLoadSerial
  motionLoading = true
  try {
    await loadMotion(id)
    if (serial !== motionLoadSerial || !['recorded', 'timed'].includes(mode.value)) return
    motionId = id
    el('motionClip').value = id
    reset()
    el('notice').textContent = ''
  } catch (error) {
    if (serial !== motionLoadSerial) return
    el('notice').textContent = error.message + '. Procedural control is still available.'
    mode.value = 'pad'
    reset()
  } finally {
    if (serial === motionLoadSerial) motionLoading = false
  }
}
mode.onchange = async () => {
  mode.blur()
  if (['recorded', 'timed'].includes(mode.value)) {
    await activateMotion(el('motionClip').value || 'sub09-clear-001')
    return
  }
  ++motionLoadSerial
  motionLoading = false
  reset()
}
el('motionClip').onchange = () => activateMotion(el('motionClip').value)
fetch('/motion/playable.json')
  .then((r) => {
    if (!r.ok) throw Error('Recorded-clear selection unavailable')
    return r.json()
  })
  .then((data) => {
    el('motionClip').replaceChildren(...data.clips.map((c) => new Option(c.label, c.id)))
    if (motionId) el('motionClip').value = motionId
  })
  .catch((error) => {
    el('motionDescription').textContent = error.message
  })
document.addEventListener('mousedown', (e) => {
  if (locked() && !frozen() && !replay) buttons = e.buttons
})
document.addEventListener('mouseup', (e) => {
  buttons &= e.buttons
})
document.addEventListener('contextmenu', (e) => {
  if (locked()) e.preventDefault()
})
court.onclick = () => {
  if (locked() && !paused) return
  if (activePanel) panel()
  else if (live.rally?.watch) {
    unlock()
    command('KeyP')
  } else {
    grab()
    paused = false
  }
}
document.addEventListener('mousemove', (e) => {
  if (locked() && !frozen() && !replay) {
    dx += e.movementX
    dy += e.movementY
  }
})
for (const button of document.querySelectorAll('nav button'))
  button.onclick = () => {
    button.blur()
    command(button.dataset.key)
  }
el('sound').onclick = () => {
  unlock()
  command('KeyM')
}
el('tune').onclick = () => panel('settings')
el('help').onclick = () => panel('controls')
el('close').onclick = () => panel()
el('export').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([(tape.last ?? tape).save(live.rally?.start ?? live.release)], {
      type: 'application/json',
    }),
  )
  a.download = 'rally-inputs.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
el('import').onclick = () => el('file').click()
el('file').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    const text = await file.text()
    const motion = JSON.parse(text).state?.motion
    if (motion) await loadMotion(motion.id)
    const source = Tape.load(text)
    replay = source.replay(source.start)
    panel()
    history = []
    clearInput()
    paused = false
    el('notice').textContent = ''
  } catch {
    el('notice').textContent = 'Choose a Rally Lab recording from this build.'
  }
}
const practice = document.createElement('optgroup')
practice.label = 'Practice'
for (const name in feeds) practice.append(new Option(name, name))
preset.append(practice)
let playerView
preset.onchange = () => {
  const watch = preset.value === 'watch'
  if (watch && !live.rally?.watch) {
    playerView = {
      cam: ui.cam,
      tracking: ui.tracking,
      playerRight: ui.playerRight,
      depth: ui.depth,
      prediction: ui.prediction,
      landing: ui.landing,
    }
    ui.cam = 'Broadcast'
    ui.prediction = ui.landing = false
    if (ui.depth) command('KeyG')
    if (locked()) document.exitPointerLock()
    if (navigator.userActivation.isActive) unlock()
  } else if (live.rally?.watch && !watch) {
    if (ui.depth !== playerView.depth) command('KeyG')
    Object.assign(ui, playerView)
  }
  el('prediction').checked = ui.prediction
  el('landing').checked = ui.landing
  mode.hidden = watch
  for (const id of ['moveAssist', 'guide']) el(id).parentElement.hidden = watch
  el('racketSettings').hidden = watch
  if (feeds[preset.value]) ui.feed = [...feeds[preset.value]]
  if (watch || live.rally?.watch || !!live.rally !== (preset.value === 'cpu')) reset()
  ranges()
  preset.blur()
}
function slider(panel, title, unit, min, max, step, value, set) {
  const label = document.createElement('label')
  label.innerHTML = '<div class="range">' + title + '<output></output></div><input type="range">'
  const input = label.lastChild,
    out = label.querySelector('output')
  Object.assign(input, { min, max, step, value })
  out.value = value + unit
  input.oninput = () => {
    out.value = input.value + unit
    set(+input.value)
  }
  el(panel).append(label)
}
function ranges() {
  for (const id of ['feedRanges', 'mouseRange', 'modelRanges']) el(id).replaceChildren()
  const specs = [
    ['Release speed', ' m/s', 6, 55, 0.05],
    ['Elevation', '°', -15, 70, 0.1],
    ['Direction', '°', -25, 25, 0.01],
    ['Release height', ' m', 0.5, 3, 0.05],
  ]
  specs.forEach((spec, i) => slider('feedRanges', ...spec, ui.feed[i], (x) => (ui.feed[i] = x)))
  slider('feedRanges', 'Repeat interval', ' s', 1, 8, 0.1, ui.interval, (x) => (ui.interval = x))
  const parameter = (k) => (x) => {
    params[k] = model[k] = x
  }
  slider(
    'mouseRange',
    'Sensitivity',
    '×',
    0.3,
    2.5,
    0.05,
    model.sensitivity,
    parameter('sensitivity'),
  )
  slider(
    'modelRanges',
    'Swingweight',
    ' kg·cm²',
    85,
    107,
    0.1,
    +(model.inertia * 1e4).toFixed(1),
    (x) => parameter('inertia')(x / 1e4),
  )
  slider('modelRanges', 'Restitution', '', 0.45, 0.94, 0.01, model.cor, parameter('cor'))
  slider('modelRanges', 'Drag length', ' m', 3.6, 5.6, 0.05, model.L, parameter('L'))
}
for (const id of [
  'debug',
  'paths',
  'auto',
  'shuffle',
  'guide',
  'landing',
  'prediction',
  'moveAssist',
])
  el(id).onchange = (e) => (ui[id] = e.target.checked)
el('restore').onclick = () => {
  if (!live.rally) preset.value = 'High lift'
  ui.feed = [...feeds['High lift']]
  Object.assign(model, defaults)
  params = { ...defaults }
  ui.interval = 3.5
  ui.auto = ui.shuffle = el('auto').checked = el('shuffle').checked = false
  ui.guide = el('guide').checked = true
  ui.landing = el('landing').checked = true
  ui.prediction = el('prediction').checked = true
  ui.moveAssist = el('moveAssist').checked = true
  ranges()
}
ranges()
for (const [name, key] of Object.entries({
  Move: 'W A S D',
  'Movement assist': 'J',
  Jump: 'Space',
  'Split step': 'Shift',
  Lunge: 'E',
  Dive: 'Q',
  'Start point / send shuttle': 'Enter',
  'Swing at pad position / start recorded clear': 'X',
  'Center pad': 'Z',
  'Switch swing mode and reset': 'B',
  'Reset court and score': 'R',
  'Pause / step': 'P / .',
  'Slow motion': 'T',
  'Cycle play cameras': 'C',
  'Shoulder Cam · track shuttle': 'Tab',
  'Shoulder Cam · switch sides': 'L',
  'Side / Overhead / Baseline / Follow / Footwork': 'K',
  'Depth guides': 'G',
  'Predicted flight path': 'Y',
  'Replay / return': 'V',
  'Controls / settings': 'H / F',
  Analysis: '`',
  Sound: 'M',
  'Release mouse': 'Esc',
}))
  el('keys').insertAdjacentHTML(
    'beforeend',
    '<div class="row">' + name + '<kbd>' + key + '</kbd></div>',
  )

const fmt = (p) =>
  p
    .toArray()
    .map((x) => x.toFixed(2).padStart(5))
    .join(' ')
const set = (id, str) => {
  const node = el(id)
  if (node.textContent !== str) node.textContent = str
}
function hud(g) {
  const { s, b, c, hits, result, tick } = g,
    h = hits.at(-1)
  const time = (tick - g.release) * dt
  const a = g.assist
  const aid =
    !g.rally &&
    !a &&
    !g.motion &&
    ui.guide &&
    !ui.shuffle &&
    g.params.L === defaults.L &&
    (g.result ? ui.feed : (g.delivery ?? ui.feed)).every((x, i) => x === feeds['High lift'][i])
  let title = locked() ? 'Press Enter to feed' : 'Click court to play'
  let tip = locked()
    ? 'Move the mouse to swing · Esc releases the mouse'
    : 'Move with WASD · Swing with the mouse · H for controls'
  let stage = locked() ? 'Ready' : 'Free practice'
  const prepared = Math.abs(c.target.x - 0.19) < 0.09 && c.target.y > 1.25
  if (locked() && aid && !s)
    tip = prepared
      ? 'Hold here. Sweep down at the white notch.'
      : 'Move the white dot up to the lime ring to prepare.'
  el('wrist').hidden = !aid || !locked() || (!!h && !result) || !!replay || frozen()
  el('cursor').setAttribute('cx', c.target.x * 31)
  el('cursor').setAttribute('cy', -c.target.y * 31)
  if (s) {
    stage = result ?? (hits.length ? 'Contact' : 'In flight')
    title = h
      ? h.kind
      : result
        ? 'Press Enter to retry'
        : aid
          ? 'Sweep down at the notch'
          : preset.value
    tip = h
      ? 'Launch ' +
        h.angle.toFixed(1) +
        '°  ·  ' +
        h.time.toFixed(3) +
        ' s  ·  ' +
        (ui.auto ? 'Auto feed' : 'Enter to repeat')
      : result
        ? 'R resets your stance · T slows time'
        : aid
          ? 'Move up to prepare · Keep your feet planted'
          : 'Move with WASD · Swing with the mouse'
  }
  if (
    result === 'Miss' &&
    aid &&
    g.delivery.every((x, i) => x === feeds['High lift'][i]) &&
    g.pull !== null &&
    g.closest
  ) {
    const ms = Math.round(1000 * (g.pull - 1.35))
    const hint =
      Math.abs(ms) > 25
        ? Math.abs(ms) + ' ms ' + (ms < 0 ? 'early' : 'late')
        : 'Check racket position'
    tip = hint + '  ·  ' + Math.round(g.closest.distance * 100) + ' cm from center  ·  R to reset'
  }
  if (ui.depth && result === 'Miss' && g.closest && !replay) {
    const timing =
      aid &&
      g.delivery.every((v, i) => v === feeds['High lift'][i]) &&
      g.pull != null &&
      Math.abs(g.pull - 1.35) > 0.025
    title = timing ? (g.pull < 1.35 ? 'Early swing' : 'Late swing') : 'Closest pass'
    tip = 'Shuttle relative to strings · ' + gapText(g.closest.delta)
  }
  if (a) {
    const swingHint = g.pad ? 'Slide or tap X' : 'Swipe up'
    const padHint = 'Bottom for net · Top for baseline · Z to center'
    const far = a.point && Math.hypot(a.point.x - b.p.x, a.point.z - b.p.z) > 1.38
    const face = a.face < -0.2 ? 'Closed' : a.face > 0.2 ? 'Open' : 'Neutral'
    if (!s || (!h && !result)) {
      stage =
        (a.phase === 'prepare' ? 'Preparing' : a.phase === 'ready' ? 'Ready' : 'Swing') +
        ' · ' +
        face
      if (s) {
        if (a.stroke) title = g.pad && a.phase === 'follow' ? 'Follow-through' : 'Swinging'
        else if (g.pad && g.pull !== null) title = 'Recovering'
        else if (ui.guide && far) title = 'Move into reach'
        else title = swingHint + (ui.guide ? ' in the band' : ' to swing')
      }
      tip = g.pad
        ? locked()
          ? padHint
          : 'WASD to move · Slide to aim · H for controls'
        : locked()
          ? 'Angle left or right · Hold left to close the face, right to open'
          : 'WASD to move · Swipe up to swing · H for controls'
    }
    if (
      ui.guide &&
      !ui.shuffle &&
      preset.value === 'Net feed' &&
      locked() &&
      (!s || (!result && !h))
    ) {
      stage += ' · ' + b.p.z.toFixed(1) + ' m to net'
      if (!s && b.p.z > 1.7) {
        title = 'Move forward with W'
        tip = 'Stop about 1.2 m from the net, then press Enter'
      } else {
        tip = g.pad ? padHint : 'Soft swipe for touch · Angle to cross · Fast swipe to flick'
      }
    }
    if (!s && ui.guide && !ui.shuffle && locked() && a) {
      const drill = {
        'Front left': 'Hold W + A for the backhand lunge',
        'Rear corner': 'Hold S + D to turn and move behind the shuttle',
        'Smash defense': 'Hold A for a low defensive step',
        Defense: 'Hold A for a low defensive step',
      }[preset.value]
      if (drill) tip = drill + ' · Enter to feed'
    }
    if (g.pad && s && !h && !result && slideBlocked(g.pad)) {
      title = 'Too early'
      tip = 'Pause the mouse, then slide again'
    }
    if (h && (result === 'In' || result === 'Out')) {
      const lateral =
        Math.abs(s.p.x) < 0.05
          ? 'Center'
          : Math.abs(s.p.x).toFixed(1) + (s.p.x < 0 ? ' m left' : ' m right')
      tip =
        lateral +
        ' · ' +
        (-s.p.z).toFixed(1) +
        ' m past net · ' +
        (ui.auto ? 'Auto feed' : 'Enter to repeat')
    }
    if (result === 'Miss') {
      const offset = g.pull - a.cue
      title =
        g.pull === null
          ? swingHint + ' to swing'
          : Math.abs(offset) > (g.pad ? cueBand(a.cue) : 0.095)
            ? offset < 0
              ? 'Early swing'
              : 'Late swing'
            : 'Closest pass'
      if (g.pad && g.pull !== null && offset < -cueBand(a.cue) && ui.guide && g.closest)
        tip =
          Math.round(-offset * 1000) +
          ' ms early · ' +
          Math.round(g.closest.distance * 100) +
          ' cm from string center'
      if (g.pull === null)
        tip = g.pad
          ? padHint
          : ui.guide
            ? 'Try a slow diagonal swipe as the bar enters the band'
            : 'Start your swipe just before contact'
      if (far) title = 'Move closer with WASD'
    }
  }
  const r = g.rally
  if (r?.watch) {
    const next = r.turn === 'cpu' ? 'Blue' : 'Orange'
    stage = result ? r.reason + ' · Point ' + (r.you + r.cpu) : 'Point ' + (r.you + r.cpu + 1)
    title = result ?? (r.shots ? next + ' to return' : next + ' serving')
    tip = result
      ? 'Next point starts automatically · V to replay'
      : 'Click to pause · C for cameras · K for study views'
  } else if (r) {
    if (!s) {
      stage = 'Singles · Vs CPU'
      title = locked() ? 'Press Enter to start' : 'Click court to play'
      tip = locked()
        ? 'The player in blue serves · WASD to move'
        : 'Enter starts a point · H for controls'
    } else if (result) {
      stage = r.reason + ' · ' + r.shots + (r.shots === 1 ? ' shot' : ' shots')
      title = result
      tip = 'Enter for next point · V to replay'
    } else if (r.turn === 'cpu') {
      stage = r.shots ? 'Rally · ' + r.shots + ' shots' : 'First shot'
      title = r.shots ? 'CPU to play' : 'CPU serving'
      tip = r.shots ? 'Recover with WASD · Watch the racket' : 'Get ready to return'
    } else if (!a) {
      title = 'Your return'
      tip = 'Prepare with the mouse · WASD to move'
    }
  }
  if (g.footwork?.goal && !result && !h && (!r || r.turn === 'you')) {
    const gap = b.p.distanceTo(g.footwork.goal)
    const planted = !b.technique || b.feet.every((f) => f.planted)
    stage +=
      gap < 0.04 && b.u.length() < 0.15 && planted ? ' · Feet set' : ' · Moving into position'
  }
  el('motionSettings').hidden = !g.motion
  const timed = g.motion?.timingControlled
  el('recordedInstructions').hidden = !!timed
  el('timedInstructions').hidden = !timed
  el('motionDescription').hidden = !!timed
  el('moveAssist').disabled = !!g.motion && !timed
  el('moveAssist').checked = g.motion && !timed ? false : ui.moveAssist
  if (g.motion && !timed && !replay) {
    const m = g.motion
    stage = `${m.id} · ${m.phase}`
    title = m.active ? 'Recorded clear' : 'X starts a clear'
    tip = m.active
      ? 'WASD stays active · X waits until recovery finishes · T slows time'
      : `WASD to move · Mouse sets heading (${Math.round((-m.yaw * 180) / Math.PI)}°) · Enter feeds · F selects recording`
    if (s && !result && !m.active)
      tip = `Feed ${time.toFixed(2)} s · X starts the clear · T slows time · WASD to position`
    if (result) title = result + ' · X to swing again'
  }
  if (timed && !replay) {
    const m = g.motion
    stage = `${m.id} · ${m.phase}`
    title = m.committed ? 'Recorded swing' : m.phase === 'loaded' ? 'Ready · slide to swing' : 'Slide toward the far court to swing'
    tip = m.committed
      ? 'Follow-through runs automatically · WASD stays active'
      : 'You choose when · Diagonal slide sets heading · Enter feeds · T slows time'
    if (m.phase === 'preparing') title = 'Preparing · your slide starts the swing'
    if (result && !m.committed) title = result + ' · Enter to retry'
  }
  if (replay && !paused) {
    title = h ? h.kind : 'Replay'
    tip = 'K for study views · P pauses · V returns to play'
  }
  if (paused) {
    title = replay?.done
      ? 'Replay complete'
      : locked()
        ? 'Press P to resume'
        : 'Click court to resume'
    tip = replay?.done ? 'V returns to live play' : 'Advance one physics step with .'
  }
  if (motionLoading) {
    title = 'Loading recorded motion…'
    tip = 'Preparing the selected expert clear'
  }
  set('stage', stage)
  set('prompt', title)
  set('tip', tip)
  const exit = replay ? h?.exit : lastExit
  el('machine').hidden = !!live.rally
  set('activity', r?.watch ? 'Spectating' : r ? 'Singles' : 'Practice')
  set('scoreLabel', r?.watch ? 'Orange · Blue' : r ? 'You · CPU' : 'Contacts')
  set('exitLabel', r ? 'Rally' : 'Exit speed')
  set('unit', r ? 'shots' : 'km/h')
  set('score', r ? r.you + ' – ' + r.cpu : contacts + ' / ' + total)
  set('exit', r ? String(r.shots) : exit ? Math.round(exit * 3.6) + '' : '–')
  const cue = timed ? Math.max(dt, g.motion.cue || 1.35) : a ? Math.max(dt, a.cue) : 1.35
  el('meter').hidden =
    !!r?.watch ||
    r?.turn === 'cpu' ||
    !(a ? ui.guide : aid) ||
    !s ||
    !!h ||
    !!result ||
    time > cue + 0.27
  if (!el('meter').hidden) {
    el('meterfill').style.width = clamp((time / cue) * 0.85) * 100 + '%'
    // A practice cue only. Actual contact depends on the stance and the feed.
    const band = a ? cueBand(cue) : 0
    el('meter').style.setProperty('--band', (170 * band) / cue + '%')
  }
  const status = [
    timed ? 'Recorded timing · experimental' : g.motion ? 'Experimental recorded motion' : '',
    replay ? 'Replay' : '',
    frozen() ? 'Paused' : '',
    rate < 1 ? rate + '×' : '',
    ui.auto && !r ? 'Auto feed' : '',
  ]
    .filter(Boolean)
    .join('  ·  ')
  el('status').hidden = !status
  set('status', status)
  set('pauseLabel', paused ? 'Resume' : 'Pause')
  set('slowLabel', rate === 1 ? 'Slow motion' : rate + '× speed')
  const studying = studyViews.includes(ui.cam)
  set('cameraLabel', studying ? 'Play view' : ui.cam)
  const tracking = el('tracking')
  tracking.hidden = el('switchSide').hidden = ui.cam !== shoulderView
  tracking.classList.toggle('active', ui.tracking)
  tracking.setAttribute('aria-pressed', String(ui.tracking))
  set('studyLabel', studying ? ui.cam : 'Study views')
  el('readout').hidden = !ui.debug
  if (ui.debug)
    set(
      'readout',
      [
        '480 Hz   ' + Math.round(fps) + ' fps   #' + tick,
        ...(a ? ['Assist  ' + a.phase + '  ' + Math.round(a.stroke?.speed ?? 0) + ' px/s'] : []),
        ...(b.technique ? [b.technique.kind + ' · ' + b.technique.phase] : []),
        'Target  ' + fmt(c.desired),
        'Head    ' + fmt(c.pose.center),
        'Face    ' + fmt(c.pose.n),
        'Racket  ' + g.speed.toFixed(2) + ' m/s',
        'Shuttle ' + (s ? s.u.length().toFixed(2) : '–') + ' m/s',
        'Player  ' + fmt(b.u),
        'CoM     ' + fmt(b.com),
        b.gait +
          '  ' +
          b.feet.map((f) => (f.planted ? '●' : '○')).join(' ') +
          '  load ' +
          b.load.toFixed(2),
        'Grip    ' + (c.grip > 0.5 ? 'thumb' : 'forehand'),
        ...(g.closest
          ? ['Closest ' + fmt(g.closest.delta), '        ' + g.closest.time.toFixed(3) + ' s']
          : []),
        ...(h
          ? [
              h.kind + '  ' + h.time.toFixed(4) + ' s',
              'Bed mm  ' + fmt(h.offset.clone().multiplyScalar(1000)),
              'Launch  ' + h.angle.toFixed(2) + '°  ' + h.exit.toFixed(1) + ' m/s',
            ]
          : []),
      ].join('\n'),
    )
}
let last = performance.now()
function frame(now) {
  const elapsed = Math.max(0, (now - last) * 0.001)
  last = now
  fps += (1 / Math.max(elapsed, 0.002) - fps) * 0.065
  if (!frozen()) {
    const duration = Math.min(0.1, elapsed) * rate
    let remaining = Math.floor((clock.remainder + duration + 1e-10) / dt)
    clock.advance(duration, () => {
      if (!frozen()) tick(remaining--)
    })
  }
  hud(state())
  const flight = ui.landing || ui.prediction ? flightGuide(state()) : null
  const landing = ui.landing ? flight?.landing : null
  const path = ui.prediction ? flight?.path : null
  const studyingFeet = ui.cam === 'Footwork'
  if (studyingFeet) view.draw(state(), { ...ui, depth: false }, elapsed, history)
  else view.draw(state(), ui, elapsed, history, landing, path)
  el('pad').hidden =
    !!state().rally?.watch || !state().pad || !!activePanel || (studyingFeet && !!replay)
  if (!el('pad').hidden)
    drawPad(
      el('pad'),
      state(),
      studyingFeet
        ? { x: innerWidth - 128, y: 80 }
        : ui.cam === shoulderView
          ? { x: innerWidth / 2, y: innerHeight }
          : view.screen(state().b.p),
      landing && view.screen(landing),
      ui.cam === 'Shuttle Cam' || ui.cam === 'Player Cam' || ui.cam === shoulderView,
    )
  const showDepth = ui.depth && !activePanel && ui.cam !== 'Side' && !studyingFeet
  const depth = el('depth')
  depth.hidden = !showDepth
  depth.classList.toggle('left', ui.cam === shoulderView && ui.playerRight && !ui.debug)
  // A wide, late clear can pass through the side inset on its way down.
  let overlaps = false
  const shuttle = state().s
  if (
    showDepth &&
    (ui.cam === 'Shuttle Cam' || ui.cam === shoulderView) &&
    shuttle &&
    !shuttle.down
  ) {
    const { x, y } = view.screen(shuttle.p)
    const box = depth.getBoundingClientRect()
    overlaps = x > box.left - 42 && x < box.right + 42 && y < box.bottom + 42 && y > box.top - 42
  }
  depth.classList.toggle('clear-flight', overlaps)
  depthView(state(), showDepth, history, path)
  requestAnimationFrame(frame)
}
if (new URLSearchParams(location.search).has('watch')) {
  preset.value = 'watch'
  preset.onchange()
}
if (new URLSearchParams(location.search).has('recorded')) {
  preset.value = 'Recorded clear feed'
  preset.onchange()
  mode.value = 'recorded'
  mode.onchange()
}
if (new URLSearchParams(location.search).has('timed')) {
  preset.value = 'Timed clear feed'
  preset.onchange()
  mode.value = 'timed'
  mode.onchange()
}
requestAnimationFrame(frame)
if (import.meta.env.DEV)
  window.lab = {
    state,
    ui,
    send,
    command,
    advance: (n, input) => {
      for (let i = 0; i < n; i++) tape.record(live, input?.(i) ?? {})
    },
  }
