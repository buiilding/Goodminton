import './lab.css'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { makeAthlete } from '../character.js'
import { validateClip, sampleClip, phaseAt, bracket } from './clip.js'
import { prepareRetarget, retarget } from './retarget.js'
import { makeProceduralComparison } from './procedural.js'

const $ = (id) => document.getElementById(id)
const scene = new T.Scene()
scene.background = new T.Color(0x10212c)
const renderer = new T.WebGLRenderer({ canvas: $('scene'), antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.outputColorSpace = T.SRGBColorSpace
const camera = new T.PerspectiveCamera(38, 1, 0.02, 70)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 1.05, 0)
controls.enableDamping = true
controls.minDistance = 2
controls.maxDistance = 20
controls.maxPolarAngle = Math.PI * 0.49
scene.add(new T.HemisphereLight(0xf5fcff, 0xacc6d2, 1.9))
const light = new T.DirectionalLight(0xfff6e6, 2.05)
light.position.set(-4, 9, 4)
scene.add(light)
const floor = new T.Mesh(
  new T.PlaneGeometry(50, 50),
  new T.MeshStandardMaterial({ color: 0x18353d, roughness: 1 }),
)
floor.rotation.x = -Math.PI / 2
floor.position.y = -0.006
scene.add(floor)
const grid = new T.GridHelper(16, 32, 0x43636c, 0x294a54)
grid.position.y = -0.004
scene.add(grid)
const sourceGroup = new T.Group()
sourceGroup.position.x = 2.8
scene.add(sourceGroup)
const character = makeAthlete(scene)
const procedural = makeAthlete(scene)
procedural.root.position.x = -2.8
// Keep the exact game mesh while distinguishing the procedural comparison.
procedural.root.traverse((o) => {
  if (o.material?.color?.getHex() === 0xff5a24) o.material.color.setHex(0x49bcff)
})
const jointGeo = new T.SphereGeometry(0.025, 10, 8)
const joints = Array.from({ length: 21 }, () => {
  const mesh = new T.Mesh(jointGeo, new T.MeshStandardMaterial({ color: 0x64dce0, roughness: 0.6 }))
  sourceGroup.add(mesh)
  return mesh
})
const lineGeometry = new T.BufferGeometry()
lineGeometry.setAttribute('position', new T.BufferAttribute(new Float32Array(20 * 6), 3))
const bones = new T.LineSegments(lineGeometry, new T.LineBasicMaterial({ color: 0x76dce1 }))
sourceGroup.add(bones)
const jointAxes = new T.AxesHelper(0.28)
sourceGroup.add(jointAxes)
const contactRings = [0, 1].map(() => {
  const m = new T.Mesh(
    new T.RingGeometry(0.09, 0.12, 28),
    new T.MeshBasicMaterial({ color: 0xb8e47c, side: T.DoubleSide }),
  )
  m.rotation.x = -Math.PI / 2
  scene.add(m)
  return m
})
const baseline = makeProceduralComparison()
procedural.root.position.sub(baseline.origin)
const video = $('video')
video.controls = false
let catalog,
  catalogBase = new URL('/motion/catalog.json', location.href),
  clip,
  cache,
  time = 0,
  playing = false,
  speed = 0.5,
  last = performance.now(),
  loadSerial = 0
let videoManifest = {},
  videoReady = false,
  customVideo = null,
  objectUrl = null
let currentPose = null,
  currentSample = null

function cameraView(name) {
  const views = {
    perspective: [3.3, 2.8, -6.3],
    front: [0, 2.1, -5.8],
    rear: [0, 2.1, 6.5],
    side: [6.5, 2.1, 0],
    overhead: [0, 7.5, 0.001],
  }
  camera.position.set(...views[name])
  controls.target.set(0, 1.05, 0)
  controls.update()
  document
    .querySelectorAll('[data-view]')
    .forEach((b) => b.classList.toggle('active', b.dataset.view === name))
}
cameraView('front')
document
  .querySelectorAll('[data-view]')
  .forEach((b) => (b.onclick = () => cameraView(b.dataset.view)))
new ResizeObserver(() => {
  const { width, height } = $('stage').getBoundingClientRect()
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}).observe($('stage'))

function setPlaying(value) {
  playing = !!clip && value
  $('play').textContent = playing ? 'Pause' : 'Play'
  last = performance.now()
  syncVideo(true)
}
function videoInfo() {
  return videoManifest[clip?.id]?.[$('camera').value]
}
function offsetKey() {
  return `goodminton-video-${clip?.id}-${$('camera').value}`
}
function syncVideo(force = false) {
  if (!videoReady || !$('sync').checked || !clip) {
    if (!playing) video.pause()
    return
  }
  const target = time + Number($('offset').value || 0)
  if (target < 0 || target > video.duration) {
    video.pause()
    return
  }
  if (force || Math.abs(video.currentTime - target) > 0.12) video.currentTime = target
  video.playbackRate = Math.max(0.0625, speed)
  if (playing) {
    if (video.paused) video.play().catch(() => {})
  } else video.pause()
}
function setTime(t) {
  if (!clip) return
  time = Math.max(0, Math.min(clip.duration, t))
  $('scrub').value = time
  syncVideo(true)
  drawPose()
}
function configureVideo() {
  video.pause()
  videoReady = false
  const info = videoInfo()
  const stored = localStorage.getItem(offsetKey())
  $('offset').value = stored ?? info?.offset ?? 0
  if (customVideo) {
    video.src = customVideo
    return
  }
  if (info) {
    video.src = info.url
    $('video-status').textContent = info.note || 'Local source excerpt · visually aligned'
  } else {
    video.removeAttribute('src')
    video.load()
    $('video-status').textContent =
      'No local excerpt for this stroke. Run the video preparation script or open a source video.'
  }
}
video.onloadedmetadata = () => {
  videoReady = true
  syncVideo(true)
}
video.onerror = () => {
  $('video-status').textContent =
    'Video unavailable. Prepare local excerpts or open the downloaded camera video.'
  videoReady = false
}
$('offset').onchange = () => {
  localStorage.setItem(offsetKey(), $('offset').value)
  syncVideo(true)
}
$('sync').onchange = () => {
  video.controls = !$('sync').checked
  syncVideo(true)
}
$('camera').onchange = () => {
  customVideo = null
  configureVideo()
}
$('video-file').onchange = () => {
  const file = $('video-file').files[0]
  if (!file) return
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = URL.createObjectURL(file)
  customVideo = objectUrl
  $('video-status').textContent =
    `Local file: ${file.name}. Adjust offset to align with this stroke.`
  configureVideo()
}

function installClip(value) {
  clip = validateClip(value)
  cache = prepareRetarget(clip)
  time = 0
  setPlaying(false)
  $('scrub').max = clip.duration
  $('scrub').value = 0
  $('joint').replaceChildren(...clip.jointNames.map((name, i) => new Option(name, i)))
  $('joint').value = 16
  $('events').replaceChildren(
    ...clip.events.map((e) => {
      const button = document.createElement('button')
      button.textContent = e.name.replace('-estimate', '*')
      button.title = `Estimated ${e.time.toFixed(3)} s · ${e.method}`
      button.onclick = () => {
        setPlaying(false)
        setTime(e.time)
      }
      return button
    }),
  )
  const rate = clip.provenance.sourceRateMedian.toFixed(1)
  $('provenance').textContent =
    `${clip.participant} · ${clip.skill} · Forehand clear ${clip.stroke} · ${rate} Hz recorded → ${clip.sampleRate} Hz interpolated · ${clip.quality.sourceSamples} source samples · max gap ${(clip.quality.maxGapSeconds * 1000).toFixed(1)} ms. Ground and facing are estimated. CC0 · Seong et al., 2024.`
  $('loading').style.display = 'none'
  configureVideo()
  drawPose()
}
async function selectClip() {
  const serial = ++loadSerial
  setPlaying(false)
  $('loading').textContent = 'Loading recorded movement…'
  $('loading').style.display = 'grid'
  try {
    const entry = catalog.clips.find((c) => c.id === $('stroke').value)
    const response = await fetch(new URL(entry.url, catalogBase))
    if (!response.ok) throw Error(`Clip request failed (${response.status})`)
    const result = await response.json()
    if (serial !== loadSerial) return
    installClip(result)
  } catch (e) {
    if (serial === loadSerial) {
      $('loading').textContent = e.message
      clip = null
    }
  }
}
function participantChanged() {
  $('stroke').replaceChildren(
    ...catalog.clips
      .filter((c) => c.participant === $('participant').value)
      .map(
        (c) => new Option(`Forehand clear ${String(c.stroke).padStart(3, '0')} · ${c.skill}`, c.id),
      ),
  )
  selectClip()
}
async function loadCatalog(url) {
  const response = await fetch(url)
  if (!response.ok)
    throw Error('Local library not found. Run extraction with --out public/motion-local.')
  const data = await response.json()
  if (data.format !== 'goodminton-motion-catalog-1' || !data.clips?.length)
    throw Error('No clips in this library')
  catalog = data
  catalogBase = new URL(url, location.href)
  $('participant').replaceChildren(
    ...[...new Set(data.clips.map((c) => c.participant))].map((p) => new Option(p, p)),
  )
  participantChanged()
}
$('participant').onchange = participantChanged
$('stroke').onchange = selectClip
$('library').onclick = () =>
  loadCatalog('/motion-local/catalog.json').catch((e) => {
    $('video-status').textContent = e.message
  })
$('import').onchange = async () => {
  try {
    const file = $('import').files[0]
    if (!file) return
    if (file.size > 30e6) throw Error('Clip exceeds 30 MB')
    const value = validateClip(JSON.parse(await file.text()))
    ++loadSerial
    catalog = {
      clips: [
        { id: value.id, participant: value.participant, stroke: value.stroke, skill: value.skill },
      ],
    }
    $('participant').replaceChildren(new Option(value.participant, value.participant))
    $('stroke').replaceChildren(new Option(`Imported clear ${value.stroke}`, value.id))
    installClip(value)
  } catch (e) {
    $('video-status').textContent = e.message
  }
}
$('play').onclick = () => {
  if (time >= clip?.duration) setTime(0)
  setPlaying(!playing)
}
$('scrub').oninput = () => {
  setPlaying(false)
  setTime(Number($('scrub').value))
}
function stepFrame(delta) {
  if (!clip) return
  setPlaying(false)
  const [a, b, u] = bracket(clip.times, time)
  const index = delta > 0 ? (u > 1e-5 ? b : a + 1) : u > 1e-5 ? a : a - 1
  setTime(clip.times[Math.max(0, Math.min(clip.times.length - 1, index))])
}
$('prev').onclick = () => stepFrame(-1)
$('next').onclick = () => stepFrame(1)
$('speed').onchange = () => {
  speed = Number($('speed').value)
  syncVideo(true)
}
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'VIDEO'].includes(e.target.tagName)) return
  if (e.code === 'Space') {
    e.preventDefault()
    $('play').click()
  }
  if (e.code === 'ArrowRight') {
    e.preventDefault()
    stepFrame(1)
  }
  if (e.code === 'ArrowLeft') {
    e.preventDefault()
    stepFrame(-1)
  }
})
for (const id of ['source', 'character', 'procedural', 'raw', 'axes', 'overlay', 'joint'])
  $(id).onchange = () => drawPose()

function drawPose() {
  if (!clip) return
  const sample = sampleClip(clip, time, $('raw').checked)
  currentSample = sample
  // Raw toggle changes the cyan skeleton only: the orange retarget remains processed.
  currentPose = retarget(clip, time, cache)
  character($('character').checked ? currentPose : null)
  sourceGroup.visible = $('source').checked
  bones.material.depthTest = !$('overlay').checked
  joints.forEach((j) => {
    j.material.depthTest = !$('overlay').checked
  })
  for (let i = 0; i < 21; i++) joints[i].position.copy(sample.positions[i])
  const array = lineGeometry.attributes.position.array
  for (let j = 1; j < 21; j++) {
    sample.positions[clip.parents[j]].toArray(array, (j - 1) * 6)
    sample.positions[j].toArray(array, (j - 1) * 6 + 3)
  }
  lineGeometry.attributes.position.needsUpdate = true
  lineGeometry.computeBoundingSphere()
  const j = Number($('joint').value)
  joints.forEach((m, i) => m.material.color.setHex(i === j ? 0xe9f59c : 0x64dce0))
  jointAxes.visible = $('axes').checked
  jointAxes.position.copy(sample.positions[j])
  jointAxes.quaternion.copy(sample.quaternions[j])
  const contact = clip.events.find((e) => e.name === 'contact-estimate').time
  const proceduralTime = time - contact + baseline.contactTime
  procedural($('procedural').checked ? baseline.sample(proceduralTime) : null)
  contactRings.forEach((ring, i) => {
    const foot = currentPose.b.feet[i]
    ring.position.set(foot.p.x, 0.004, foot.p.z)
    ring.visible = $('character').checked
    ring.material.color.setHex(sample.contacts[i] === 1 ? 0xb8e47c : 0x5d7381)
  })
  $('time').textContent = `${time.toFixed(3)} / ${clip.duration.toFixed(3)} s`
  $('frame').textContent = `Frame ${sample.frame + 1} / ${clip.times.length}`
  $('phase').textContent = `${phaseAt(clip, time).replace('-estimate', '')} · estimated`
  const values = (a) => a.map((n) => n.toFixed(3)).join('  ')
  $('position').textContent = values(sample.positions[j].toArray())
  $('rotation').textContent = values(sample.localQuaternions[j].toArray())
  $('world-rotation').textContent = values(sample.quaternions[j].toArray())
  for (const [i, side] of ['left', 'right'].entries()) {
    $(side + '-contact').textContent =
      sample.contacts[i] === 1 ? 'Support' : sample.contacts[i] === 0 ? 'Unloaded' : 'Unknown'
    $(side + '-force').textContent =
      `${sample.forces[i] === null ? '—' : sample.forces[i].toFixed(0) + ' N'} · ${currentPose.b.feet[i].lockWeight > 0.95 ? 'locked stance' : 'free / blending'}`
  }
}
function frame(now) {
  const delta = Math.min((now - last) / 1000, 0.1)
  last = now
  if (playing && clip) {
    time += delta * speed
    if (time > clip.duration) {
      if ($('loop').checked) {
        time %= clip.duration
        syncVideo(true)
      } else {
        time = clip.duration
        setPlaying(false)
      }
    }
    $('scrub').value = time
    drawPose()
    syncVideo()
  }
  controls.update()
  // Display lanes follow camera azimuth so side views do not hide one athlete
  // behind another. These offsets never change source or retargeted coordinates.
  const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  right.y = 0
  right.normalize()
  sourceGroup.position.copy(right).multiplyScalar($('overlay').checked ? 0 : -2.8)
  procedural.root.position.copy(right).multiplyScalar(2.8).sub(baseline.origin)
  document.querySelector('.lanes .source').style.visibility = $('overlay').checked
    ? 'hidden'
    : 'visible'
  document.querySelector('.lanes .target').textContent = $('overlay').checked
    ? '02 · CHARACTER + SOURCE'
    : '02 · GAME CHARACTER'
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
try {
  const response = await fetch('/motion-local/videos.json')
  if (response.ok && response.headers.get('content-type')?.includes('json'))
    videoManifest = await response.json()
} catch {}
loadCatalog('/motion/catalog.json').catch((e) => {
  $('loading').textContent = e.message
})
// Small inspection surface for reproducible rendered checks; no game-state mutation.
if (import.meta.env.DEV)
  window.motionLab = {
    setTime,
    setPlaying,
    get clip() {
      return clip
    },
    get pose() {
      return currentPose
    },
    get sample() {
      return currentSample
    },
    get time() {
      return time
    },
    get playing() {
      return playing
    },
    cameraView,
    renderer,
  }
