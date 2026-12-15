import type { MedicineEffect } from './engine/medicine'

export interface Options {
  music: number
  effects: number
  speed: number
  liveSpeed: number
  astraEnabled: boolean
  reduced: boolean
  resolution: 'equal' | 'window'
}

export function readOptions(): Options {
  const defaults: Options = { music: 35, effects: 55, speed: 1, liveSpeed: 1, astraEnabled: false, reduced: false, resolution: 'window' }
  try {
    const saved = JSON.parse(localStorage.getItem('windose:options') ?? '{}')
    return { ...defaults, ...saved, astraEnabled: saved?.astraEnabled === true }
  } catch {
    return defaults
  }
}

let options = readOptions()
let track: HTMLAudioElement | null = null
let name = ''
let unlocked = false
const sounds = new Map<string, HTMLAudioElement>()

// Fixed mixer gains in dB. The music slider sets both BGM and BANK.
const masterDb = -8.3624
const loudMusic = new Set(['endng_normal', 'event_kincho', 'InternetOverdose', 'InternetOverdose8bit'])
const quietMusic = new Set(['ending_dead', 'ending_kenjo', 'event_yami'])
const loudEffects = new Set(['Boot', 'gagagagaga', 'zugyaaaann'])

function volume(id: string, percent: number) {
  const groupDb = id.startsWith('mainloop_') || loudMusic.has(id) ? -10.8678 :
    quietMusic.has(id) ? 8.6141 : loudEffects.has(id) ? -10.3452 : 0
  return Math.min(1, percent / 100 * 10 ** ((masterDb + groupDb) / 20))
}

function play(audio: HTMLAudioElement) {
  void audio.play().catch(err => {
    if (!['AbortError', 'NotAllowedError'].includes(err.name)) console.warn('无法播放音频', audio.src)
  })
}

export function previewVolume(o: Options) {
  options = o
  if (track) track.volume = volume(name, o.music)
  sounds.forEach((a, id) => { a.volume = volume(id, o.effects) })
}

export function configure(o: Options) {
  previewVolume(o)
  try { localStorage.setItem('windose:options', JSON.stringify(o)) } catch { /* private storage */ }
}

export function music(next: string, loop = true) {
  if (name === next && (!track || track.loop === loop)) return
  name = next
  track?.pause()
  track = null
  if (!name) return
  track = new Audio('/local/sound/' + name + '.ogg')
  track.loop = loop
  track.volume = volume(name, options.music)
  if (unlocked && !document.hidden) play(track)
}

let mixer: AudioContext | undefined
const musicBuses = new WeakMap<HTMLAudioElement, { source: MediaElementAudioSourceNode; dry: GainNode }>()

function musicBus() {
  if (!track || !unlocked || !window.AudioContext) return
  let bus = musicBuses.get(track)
  if (!bus) {
    try {
      const ctx = mixer ??= new AudioContext()
      const source = ctx.createMediaElementSource(track)
      const dry = ctx.createGain()
      source.connect(dry).connect(ctx.destination)
      bus = { source, dry }
      musicBuses.set(track, bus)
    } catch { return } // Keep direct playback if Web Audio is unavailable.
  }
  if (mixer?.state === 'suspended') void mixer.resume()
  return bus
}

// Shift pitch independently of the song's playback speed. A delay growing
// by 0.2 s per second gives 0.8x pitch. Opposite cosine windows hide resets.
function pitchShift(source: AudioNode, output: AudioNode, higher: boolean) {
  const ctx = source.context
  const shape = ctx.createBuffer(2, Math.round(ctx.sampleRate * .09), ctx.sampleRate)
  const ramp = shape.getChannelData(0), envelope = shape.getChannelData(1)
  for (let i = 0; i < shape.length; i++) {
    const t = i / shape.length
    ramp[i] = (higher ? 1 - t : t) * shape.duration
    envelope[i] = .5 - .5 * Math.cos(2 * Math.PI * t)
  }
  const start = ctx.currentTime
  const clocks = [0, .5].map(offset => {
    const clock = ctx.createBufferSource()
    clock.buffer = shape
    clock.loop = true
    const split = ctx.createChannelSplitter(2)
    clock.connect(split)
    const delay = ctx.createDelay(.2), gain = ctx.createGain(), depth = ctx.createGain()
    depth.gain.value = 0
    gain.gain.value = 0
    split.connect(depth, 0).connect(delay.delayTime)
    split.connect(gain.gain, 1)
    source.connect(delay).connect(gain).connect(output)
    clock.onended = () => source.disconnect(delay)
    clock.start(start, offset * shape.duration)
    return { clock, depth }
  })
  return {
    set(amount: number) { for (const { depth } of clocks) depth.gain.value = amount },
    stop(at: number) { for (const { clock } of clocks) clock.stop(at) },
  }
}

export function focusLiveMusic() {
  const bus = musicBus()
  if (!bus) return
  const { source, dry } = bus
  const ctx = source.context
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1200
  filter.Q.value = 1
  const wet = ctx.createGain()
  wet.gain.value = 0
  filter.connect(wet).connect(ctx.destination)
  const pitch = pitchShift(source, filter, false)
  pitch.set(.2)
  const start = ctx.currentTime
  dry.gain.setTargetAtTime(0, start + .01, .005)
  wet.gain.setTargetAtTime(1, start + .01, .005)
  return () => {
    const end = ctx.currentTime
    dry.gain.cancelScheduledValues(end).setTargetAtTime(1, end, .005)
    wet.gain.cancelScheduledValues(end).setTargetAtTime(0, end, .005)
    pitch.stop(end + .04)
  }
}

export function medicineMusic(kind: MedicineEffect) {
  const bus = musicBus()
  if (!bus) return
  const { source, dry } = bus
  const ctx = source.context, song = source.mediaElement
  const originalPitch = song.preservesPitch, rate = song.playbackRate
  const wet = ctx.createGain(), input = ctx.createGain()
  const delay = ctx.createDelay(1), feedback = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  const wave = ctx.createOscillator(), depth = ctx.createGain()
  const echo = kind !== 'weed' && kind !== 'psyche'
  const pitch = kind === 'psyche' ? pitchShift(input, filter, true) : undefined
  song.preservesPitch = false
  wet.gain.value = 0
  source.connect(input)
  delay.connect(wet).connect(ctx.destination)
  if (echo) {
    input.connect(filter).connect(delay)
    delay.connect(feedback).connect(delay)
  } else {
    if (pitch) {
      const high = ctx.createBiquadFilter()
      high.type = 'highpass'
      high.frequency.value = 1000
      filter.frequency.value = 2000
      filter.connect(high).connect(delay)
    } else input.connect(delay)
    delay.delayTime.value = .006
    wave.connect(depth).connect(delay.delayTime)
    wave.start()
  }
  return {
    update(w: number) {
      const speed = echo ? 1 + 2 * w : pitch ? 1 + w : 1 - w / 1.5
      if (song.playbackRate !== speed) song.playbackRate = speed
      dry.gain.setTargetAtTime(1 - w, ctx.currentTime, .01)
      wet.gain.setTargetAtTime(w, ctx.currentTime, .01)
      if (echo) {
        filter.frequency.value = 22000 - w * 15000
        filter.Q.value = 1 + w * 10
        delay.delayTime.value = .8 + w * .1
        feedback.gain.value = .7 - w / 3
      } else {
        pitch?.set(2 * w)
        filter.Q.value = 5 + 2 * w
        wave.frequency.value = pitch ? .2 : .1 + 8 * w
        depth.gain.value = .005 * (pitch ? .7 + w / 4 : 1 - w)
      }
    },
    stop() {
      song.playbackRate = rate
      song.preservesPitch = originalPitch
      dry.gain.cancelScheduledValues(ctx.currentTime).setTargetAtTime(1, ctx.currentTime, .005)
      source.disconnect(input)
      pitch?.stop(ctx.currentTime)
      if (!echo) wave.stop()
      feedback.disconnect()
      wet.disconnect()
    },
  }
}

export function effect(id: string, loop = false) {
  if (!unlocked || !options.effects || document.hidden) return
  const clip = sounds.get(id) ?? new Audio('/local/sound/' + id + '.ogg')
  sounds.set(id, clip)
  clip.currentTime = 0
  clip.loop = loop
  clip.volume = volume(id, options.effects)
  play(clip)
  return clip
}

export function resumeEffect(clip?: HTMLAudioElement) {
  if (clip?.paused && !clip.ended && !document.hidden && options.effects) play(clip)
}

export function stopEffect(id: string) {
  const clip = sounds.get(id)
  if (clip) {
    clip.loop = false
    clip.pause()
  }
}

function unlock() {
  if (!unlocked && track && !document.hidden) play(track)
  unlocked = true
}
window.addEventListener('pointerdown', unlock, { capture: true })
window.addEventListener('keydown', unlock, { capture: true })
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    track?.pause()
    sounds.forEach(clip => clip.pause())
  } else if (unlocked) {
    if (track && !track.ended) play(track)
    sounds.forEach(clip => { if (clip.loop) play(clip) })
  }
})

