import type { Broadcast, Content, Cue } from '../content'
import type { Game } from './game'

export interface Playback {
  pos: number
  paused: boolean
  speed: number
  selected: number[]
  removed: number[]
  expanded?: boolean
}
export type LiveControl = { type: 'control'; control: 'pause' | 'speed' | 'step'; choice?: string }
  | { type: 'reaction'; index: number }

export const initialPlayback: Playback = { pos: 0, paused: false, speed: 1, selected: [], removed: [], expanded: true }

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
  const stream = c.streams[g.current]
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

export function cueDuration(c: Content, cue: Cue, speed: number, ending: string) {
  if (cue.type === 'crowd' || cue.type === 'sound') return 1
  const base = Math.floor(3000 / speed)
  if (cue.type !== 'comment') return base
  const rate = ending === 'Ending_Ideon' ? 2.5 : ending === 'Ending_Ginga' ? 2 : 1
  return Math.ceil(Math.floor(base / 14) * c.comments[cue.id].length / rate)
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
  if (action.type === 'control') {
    switch (action.control) {
      case 'pause': return { ...p, paused: !p.paused }
      case 'speed': return { ...p, speed: p.speed === 1 ? 3 : p.speed === 3 ? 10 : 1 }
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
  if (timeline.indexOf(cue) > p.pos) return p
  if (cue.bad) return { ...p, removed: [...p.removed, i] }
  if (!canChoose) return p
  const selected = p.selected.includes(i) ? p.selected.filter(n => n !== i) : [...p.selected.slice(-1), i]
  return { ...p, selected }
}

