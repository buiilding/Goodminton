import { validateClip } from './clip.js'
import { prepareRetarget, retarget } from './retarget.js'

// Immutable assets live outside simulation state and input-tape checkpoints.
const library = new Map()
export function registerMotion(data) {
  const clip = validateClip(data)
  if (!/^sub\d+-clear-\d+$/.test(clip.id)) throw Error('Invalid motion asset ID')
  const cache = prepareRetarget(clip)
  const contact = clip.events.find((e) => e.name === 'contact-estimate').time
  const recovery = clip.events.find((e) => e.name === 'recovery')?.time ?? contact + 0.7
  const start = Math.max(0, contact - 1.05)
  const end = Math.min(clip.duration, Math.max(start + 1, recovery + 0.65))
  const entry = { clip, cache, start, end, contact, origin: retarget(clip, start, cache).b.p }
  library.set(clip.id, entry)
  return entry
}
export function motionAsset(id) {
  const entry = library.get(id)
  if (!entry) throw Error(`Motion asset ${id} must be loaded before simulation or replay`)
  return entry
}
export async function loadMotion(id) {
  if (!/^sub\d+-clear-\d+$/.test(id)) throw Error('Invalid motion asset ID')
  if (library.has(id)) return library.get(id)
  const response = await fetch(`/motion/${id}.json`)
  if (!response.ok) throw Error(`Recording unavailable (${response.status})`)
  const data = await response.json()
  if (data.id !== id) throw Error('Recording ID does not match requested asset')
  return registerMotion(data)
}
