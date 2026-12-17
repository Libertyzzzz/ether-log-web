let sharedAudioCtx: AudioContext | null = null
let cachedNoiseBuffer: AudioBuffer | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume()
    }
    return sharedAudioCtx
  } catch {
    return null
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer
  }
  const durationSeconds = 2
  const length = Math.floor(ctx.sampleRate * durationSeconds)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1
  }
  cachedNoiseBuffer = buffer
  return buffer
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(pattern)
  } catch {
    // Ignore haptic errors on unsupported browsers
  }
}

export function playUiClick(muted: boolean): void {
  if (muted) return
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(620, now)
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.018)
    gain.gain.setValueAtTime(0.05, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.022)
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

export function playShredSound(muted: boolean): void {
  if (muted) return
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    const totalDuration = 1.45
    const noiseBuffer = getNoiseBuffer(ctx)

    // Low mechanical motor hum
    const motorOsc = ctx.createOscillator()
    const motorGain = ctx.createGain()
    const motorFilter = ctx.createBiquadFilter()
    motorOsc.type = 'sawtooth'
    motorOsc.frequency.setValueAtTime(92, now)
    motorOsc.frequency.linearRampToValueAtTime(104, now + 0.25)
    motorOsc.frequency.linearRampToValueAtTime(86, now + totalDuration)

    motorFilter.type = 'lowpass'
    motorFilter.frequency.setValueAtTime(280, now)

    motorGain.gain.setValueAtTime(0.0001, now)
    motorGain.gain.linearRampToValueAtTime(0.075, now + 0.06)
    motorGain.gain.setValueAtTime(0.075, now + 1.15)
    motorGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration)

    motorOsc.connect(motorFilter)
    motorFilter.connect(motorGain)
    motorGain.connect(ctx.destination)
    motorOsc.start(now)
    motorOsc.stop(now + totalDuration + 0.02)

    // Rhythmic paper tearing bursts through the shredder teeth
    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer
    noise.loop = true

    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.setValueAtTime(1850, now)
    band.Q.setValueAtTime(1.1, now)

    const lfo = ctx.createOscillator()
    const lfoDepth = ctx.createGain()
    lfo.type = 'square'
    lfo.frequency.setValueAtTime(22, now)
    lfoDepth.gain.setValueAtTime(0.055, now)

    const tearGain = ctx.createGain()
    tearGain.gain.setValueAtTime(0.0001, now)
    tearGain.gain.linearRampToValueAtTime(0.11, now + 0.08)
    tearGain.gain.setValueAtTime(0.11, now + 1.1)
    tearGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.38)

    lfo.connect(lfoDepth)
    lfoDepth.connect(tearGain.gain)
    noise.connect(band)
    band.connect(tearGain)
    tearGain.connect(ctx.destination)

    noise.start(now)
    lfo.start(now)
    noise.stop(now + totalDuration)
    lfo.stop(now + totalDuration)
  } catch {
    // Ignore Web Audio errors
  }
}

export function playSmashSound(muted: boolean): void {
  if (muted) return
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    const noiseBuffer = getNoiseBuffer(ctx)

    // Heavy low impact thud
    const thudOsc = ctx.createOscillator()
    const thudGain = ctx.createGain()
    thudOsc.type = 'sine'
    thudOsc.frequency.setValueAtTime(145, now)
    thudOsc.frequency.exponentialRampToValueAtTime(36, now + 0.24)
    thudGain.gain.setValueAtTime(0.32, now)
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26)
    thudOsc.connect(thudGain)
    thudGain.connect(ctx.destination)
    thudOsc.start(now)
    thudOsc.stop(now + 0.28)

    // Layered high-frequency crisp shatter bursts
    const burstOffsets = [0, 0.04, 0.095, 0.16, 0.24]
    burstOffsets.forEach((offset, idx) => {
      const src = ctx.createBufferSource()
      src.buffer = noiseBuffer

      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.setValueAtTime(2200 + idx * 650, now + offset)

      const gain = ctx.createGain()
      const peak = Math.max(0.035, 0.17 - idx * 0.03)
      gain.gain.setValueAtTime(0.0001, now + offset)
      gain.gain.linearRampToValueAtTime(peak, now + offset + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.12)

      src.connect(hp)
      hp.connect(gain)
      gain.connect(ctx.destination)
      src.start(now + offset, Math.random() * 0.4, 0.14)
    })
  } catch {
    // Ignore Web Audio errors
  }
}

export function playStardustSound(muted: boolean): void {
  if (muted) return
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    const noiseBuffer = getNoiseBuffer(ctx)

    // Gentle airy dissolve sweep
    const wind = ctx.createBufferSource()
    wind.buffer = noiseBuffer
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(600, now)
    bp.frequency.exponentialRampToValueAtTime(3200, now + 1.2)
    bp.Q.setValueAtTime(2.4, now)

    const windGain = ctx.createGain()
    windGain.gain.setValueAtTime(0.0001, now)
    windGain.gain.linearRampToValueAtTime(0.06, now + 0.25)
    windGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4)

    wind.connect(bp)
    bp.connect(windGain)
    windGain.connect(ctx.destination)
    wind.start(now)
    wind.stop(now + 1.45)

    // Soft ascending pentatonic chimes (C5, E5, G5, B5, D6)
    const freqs = [523.25, 659.25, 783.99, 987.77, 1174.66]
    freqs.forEach((freq, i) => {
      const start = now + 0.08 + i * 0.13
      const osc = ctx.createOscillator()
      const shimmer = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, start)

      shimmer.type = 'triangle'
      shimmer.frequency.setValueAtTime(freq * 2, start)

      const shimmerGain = ctx.createGain()
      shimmerGain.gain.setValueAtTime(0.012, start)
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5)

      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(0.055, start + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15)

      osc.connect(gain)
      shimmer.connect(shimmerGain)
      shimmerGain.connect(gain)
      gain.connect(ctx.destination)

      osc.start(start)
      shimmer.start(start)
      osc.stop(start + 1.2)
      shimmer.stop(start + 1.2)
    })
  } catch {
    // Ignore Web Audio errors
  }
}
