let ctx, noise
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.18, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') ctx.resume()
}
export function play(kind, speed = 0) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  function ping(f, end, gain, duration, filter = false) {
    const vol = ctx.createGain()
    vol.gain.setValueAtTime(gain, t)
    vol.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    vol.connect(ctx.destination)
    if (filter) {
      const source = ctx.createBufferSource(),
        band = ctx.createBiquadFilter()
      source.buffer = noise
      band.type = 'bandpass'
      band.frequency.value = f
      source.connect(band)
      band.connect(vol)
      source.start(t)
      source.stop(t + duration)
    } else {
      const tone = ctx.createOscillator()
      tone.frequency.setValueAtTime(f, t)
      tone.frequency.exponentialRampToValueAtTime(end, t + duration)
      tone.connect(vol)
      tone.start(t)
      tone.stop(t + duration)
    }
  }
  if (kind === 'feed') {
    ping(320, 145, 0.1, 0.065)
    ping(1700, 0, 0.17, 0.04, true)
  } else if (kind === 'step' || kind === 'floor') {
    ping(120, 64, 0.046, 0.065)
    ping(1100, 0, 0.078, 0.05, true)
  } else if (kind === 'mesh' || kind === 'post' || kind === 'tape') {
    ping(570, 0, 0.15, 0.11, true)
  } else if (kind === 'swing') {
    ping(1040, 0, 0.06, 0.145, true)
  } else {
    const g = Math.min(0.84, 0.18 + speed * 0.013)
    const f = kind === 'Frame' ? 430 : kind === 'Strings' ? 1190 : 870
    ping(4200, 0, g, 0.041, true)
    ping(f, f * 0.85, g * 0.32, 0.105)
    ping(245, 115, g * 0.59, 0.054)
    ping(f * 1.89, f * 1.8, g * 0.12, 0.059)
  }
}
