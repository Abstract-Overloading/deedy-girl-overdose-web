export interface Options {
  music: number
  effects: number
  speed: number
  reduced: boolean
  resolution: 'equal' | 'window'
}

export function readOptions(): Options {
  const defaults: Options = { music: 35, effects: 55, speed: 1, reduced: false, resolution: 'window' }
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('windose:options') ?? '{}') }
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

export function effect(id: string, loop = false) {
  if (!unlocked || !options.effects || document.hidden) return
  const clip = sounds.get(id) ?? new Audio('/local/sound/' + id + '.ogg')
  sounds.set(id, clip)
  clip.currentTime = 0
  clip.loop = loop
  clip.volume = volume(id, options.effects)
  play(clip)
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

