import { Quaternion, Vector3 } from 'three'

export function validateClip(clip) {
  if (
    clip?.format !== 'goodminton-motion-1' ||
    clip.jointNames?.length !== 21 ||
    clip.parents?.length !== 21 ||
    clip.times?.length < 3 ||
    clip.times.length > 20000
  )
    throw Error('Unsupported motion clip')
  const n = clip.times.length
  if (
    !clip.jointNames.every((n) => typeof n === 'string') ||
    new Set(clip.jointNames).size !== 21 ||
    !clip.parents.every((p, j) => Number.isInteger(p) && (j === 0 ? p === -1 : p >= 0 && p < j))
  )
    throw Error('Invalid joint hierarchy')
  if (
    !clip.times.every((t, i) => Number.isFinite(t) && (i === 0 ? t === 0 : t > clip.times[i - 1]))
  )
    throw Error('Motion timestamps must increase')
  for (const [key, width] of [
    ['positions', 63],
    ['rawPositions', 63],
    ['worldQuaternions', 84],
    ['localQuaternions', 84],
  ]) {
    if (
      clip[key]?.length !== n ||
      !clip[key].every((row) => row.length === width && row.every(Number.isFinite))
    )
      throw Error(`Invalid ${key}`)
  }
  for (const key of ['footContacts', 'footPlants'])
    if (
      clip[key]?.length !== n ||
      !clip[key].every((row) => row.length === 2 && row.every((v) => [-1, 0, 1].includes(v)))
    )
      throw Error('Invalid foot states')
  if (
    clip.footForces?.length !== n ||
    !clip.footForces.every(
      (row) => row.length === 2 && row.every((v) => v === null || Number.isFinite(v)),
    )
  )
    throw Error('Invalid foot forces')
  if (
    clip.quality?.sourceBoneLengthsMeters?.length !== 21 ||
    !clip.quality.sourceBoneLengthsMeters.every((x, i) => Number.isFinite(x) && (i === 0 || x > 0))
  )
    throw Error('Invalid source dimensions')
  if (
    !clip.events?.some((e) => e.name === 'contact-estimate') ||
    !clip.events.every((e) => Number.isFinite(e.time) && e.time >= 0 && e.time <= clip.duration)
  )
    throw Error('Invalid events')
  if (!Number.isFinite(clip.provenance?.sourceRateMedian)) throw Error('Missing source timing')
  for (const key of ['worldQuaternions', 'localQuaternions'])
    for (const row of clip[key])
      for (let j = 0; j < 84; j += 4)
        if (Math.abs(Math.hypot(...row.slice(j, j + 4)) - 1) > 0.02)
          throw Error('Non-unit quaternion')
  if (Math.abs(clip.duration - clip.times.at(-1)) > 0.0001) throw Error('Invalid duration')
  return clip
}

export function bracket(times, time) {
  if (time <= times[0]) return [0, 0, 0]
  if (time >= times.at(-1)) return [times.length - 1, times.length - 1, 0]
  let lo = 0,
    hi = times.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= time) lo = mid
    else hi = mid
  }
  return [lo, hi, (time - times[lo]) / (times[hi] - times[lo])]
}

export function sampleClip(clip, time, raw = false) {
  const [a, b, u] = bracket(clip.times, time)
  const values = raw ? clip.rawPositions : clip.positions
  const positions = clip.jointNames.map((_, j) =>
    new Vector3().fromArray(values[a], j * 3).lerp(new Vector3().fromArray(values[b], j * 3), u),
  )
  const quaternions = clip.jointNames.map((_, j) =>
    new Quaternion()
      .fromArray(clip.worldQuaternions[a], j * 4)
      .slerp(new Quaternion().fromArray(clip.worldQuaternions[b], j * 4), u)
      .normalize(),
  )
  const localQuaternions = clip.jointNames.map((_, j) =>
    new Quaternion()
      .fromArray(clip.localQuaternions[a], j * 4)
      .slerp(new Quaternion().fromArray(clip.localQuaternions[b], j * 4), u)
      .normalize(),
  )
  return {
    positions,
    quaternions,
    localQuaternions,
    frame: a,
    contacts: clip.footContacts[a],
    forces: clip.footForces[a],
  }
}

export function phaseAt(clip, time) {
  return clip.events.filter((e) => e.time <= time).at(-1)?.name ?? 'preparation'
}
