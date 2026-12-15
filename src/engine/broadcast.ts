import type { Broadcast, Content, Cue } from '../content'
import type { Game } from './game'
import { astraIntro } from './astra'

export interface Playback {
  pos: number
  paused: boolean
  speed: number
  selected: number[]
  removed: number[]
  expanded?: boolean
  offAir?: boolean
}
export type LiveControl = { type: 'control'; control: 'pause' | 'speed' | 'step' | 'end'; choice?: string }
  | { type: 'reaction'; index: number }

export const initialPlayback: Playback = { pos: 0, paused: false, speed: 1, selected: [], removed: [], expanded: true }
export const liveSpeeds = [1, 3, 10]

export function openingSpeed(name: string, preferred: number) {
  if (name === 'Ending_Ginga_haishin') return 3
  if (name === 'Ending_Ideon_haishin' || name === 'Ending_Grand_haishin') return 1
  return liveSpeeds.includes(preferred) ? preferred : 1
}

const customOutros = new Set(['Ending_Meta', 'Ending_KowaiInternet', 'Ending_Kyouso', 'Ending_Grand',
  'Ending_Sucide', 'Ending_Ginga', 'Ending_DarkAngel', 'Ending_Ideon'])

export function hasEndCard(g: Game) {
  return !customOutros.has(g.ending) && !g.current.startsWith('haishin_horror_')
}

export function celebration(name: string) {
  return /^(Angel_[1-6]|Darkness_[12]|Haishin_Happyend)$/.test(name) || (name.endsWith('_5') && name !== 'Hnahaisin_5')
}

export function mainLoopMusic(day: number, followers: number, returning = false) {
  if (day >= 20) return 'mainloop_shuban'
  if (day >= 11) return 'mainloop_middle'
  if (followers >= (returning ? 100000 : 10000)) return 'mainloop_yami'
  if (followers >= (returning ? 10000 : 5000)) return 'mainloop_normal'
  return 'mainloop_kenjo'
}

// Looping belongs to the scenario. Other broadcasts loop the same ending_kenjo clip.
const playOnce = new Set(['Ending_Ginga_haishin', 'Ending_Ideon_haishin', 'Ending_Ntr_Haishin'])

export function broadcastMusic(g: Game, c: Content) {
  const followers = (g.phase === 'result' ? g.before : g.stats).followers
  // The fourth horror broadcast gets its music from the event that opens the window.
  const track = c.streams[g.current]?.music ??
    (g.current === 'haishin_horror_day4' ? 'horrornoise_B' : mainLoopMusic(g.day, followers))
  return { track, loop: !playOnce.has(g.current) }
}

// Keep comment indexes stable across a reload, including saves made with the
// earlier static timeline. Only crowd markers depend on this slot's audience.
export function broadcastFor(g: Game, c: Content): Broadcast {
  const original = c.streams[g.current]
  const stream = g.astraEnabled && g.astra === 'script' ? { ...original, cues: [...astraIntro, ...original.cues] } : original
  if (g.playback && !g.playback.expanded) {
    return { ...stream, cues: stream.cues.filter(x => ['speak', 'comment', 'read'].includes(x.type)) }
  }
  if (!stream.cues.some(x => x.type === 'crowd')) return stream
  const { followers } = g.stats
  const rank = followers > 100000 ? 3 : followers > 10000 ? 2 : 1
  const level = Number(g.current.split('_').at(-1)) || 1
  const count = Math.max(1, Math.floor(Math.log10(Math.max(1, followers)) * level / 2))
  const cues = stream.cues.flatMap<Cue>((cue, i) => {
    if (cue.type !== 'crowd' || cue.id === 'rainbow') return [cue]
    const pool = c.tables.MobComment.filter(r => r.timing === cue.id && (!r.Rank || r.Rank === rank))
    if (!pool.length) return []
    const start = followers + g.day * 7 + i * 11
    return Array.from({ length: count }, (_, j) => ({ type: 'comment', id: pool[(start + j * 7) % pool.length].Id }))
  })
  return { ...stream, cues }
}

// The Chinese broadcast types the caption first, then holds it for FAST / 8
// plus the selected interval. Viewer comments don't use the caption clock.
export const characterDelay = (speed: number) => speed === 1 ? 50 : 20

export function cueDuration(c: Content, cue: Cue, speed: number) {
  if (cue.type === 'crowd' || cue.type === 'sound') return 1
  const base = Math.floor(3000 / speed)
  if (cue.type === 'comment') return Math.floor(base / 14) * c.comments[cue.id].length
  return base + Math.floor(1100 / 8)
}

export function reading(stream: Broadcast, name: string, player: Playback) {
  const at = stream.cues.findIndex(x => x.type === 'read')
  const selected = player.selected.map(i => stream.cues[i])
  const intro = !/^Angel_|_5$|^ASMR_[134]$/.test(name)
  const reactions: (Cue & { quote?: boolean })[] = []
  if (selected.length && intro) {
    reactions.push({ type: 'speak', id: 'StartRead_00' + (player.selected[0] % 9 + 1) })
  }
  for (const cue of selected) {
    reactions.push({ type: 'speak', id: cue.id, quote: true })
    const clips = cue.animation?.split('___') ?? []
    const replies = cue.replies ?? (cue.reply ? [cue.reply] : [])
    replies.forEach((id, i) => reactions.push({ type: 'speak', id,
      animation: clips[Math.min(i, clips.length - 1)], once: cue.once }))
  }
  const timeline = stream.cues.flatMap<Cue & { quote?: boolean }>(x => x.type === 'read' ? reactions : [x])
  return { timeline, selected, canChoose: at > player.pos, acceptsComments: at >= 0 }
}

export function controlLive(stream: Broadcast, name: string, p: Playback, action: LiveControl): Playback {
  if (p.offAir) return p
  if (action.type === 'control') {
    switch (action.control) {
      case 'end': return { ...p, offAir: true }
      case 'pause': return { ...p, paused: !p.paused }
      case 'speed': return name === 'Ending_Ideon_haishin' ? p :
        { ...p, speed: liveSpeeds[(liveSpeeds.indexOf(p.speed) + 1) % liveSpeeds.length] }
      case 'step': {
        const choices = stream.cues[p.pos]?.choices
        if (choices && (!action.choice || !choices.includes(action.choice))) return p
        return { ...p, pos: p.pos + 1 }
      }
    }
  }
  const i = action.index
  const cue = stream.cues[i]
  if (cue?.type !== 'comment' || p.removed.includes(i)) return p
  const { timeline, canChoose } = reading(stream, name, p)
  if (!canChoose || timeline.indexOf(cue) > p.pos) return p
  // Old saves can have ordinary comments in the queue. They can still be
  // read or taken out, but only messages with a scripted reply can be added.
  if (p.selected.includes(i)) return { ...p, selected: p.selected.filter(n => n !== i) }
  if (!cue.reply) return { ...p, removed: [...p.removed, i] }
  return { ...p, selected: [...p.selected.slice(-1), i] }
}

