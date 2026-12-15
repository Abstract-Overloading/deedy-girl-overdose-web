import { useEffect, useRef, useState, type ReactNode } from 'react'
import { frame, ui } from './content'
import { useEnv, useGame, useTimer, visibleTimeout } from './context'
import { effect } from './sound'
import type { Game } from './engine/game'

export function roomBackground({ stats, day }: Game) {
  if (stats.followers > 1000000 && day > 27) return 'bg_stream_shield_gold'
  if (stats.followers > 100000 && day > 14) return 'bg_stream_shield_silver'
  return 'bg_stream'
}

export function Sprite({ name, once, onEnd }: { name: string; once?: boolean; onEnd?: () => void }) {
  const { content, options } = useEnv()
  const image = useRef<HTMLImageElement>(null)
  const done = useRef(onEnd)
  done.current = onEnd
  const clip = content.animations[name] ?? content.animations[name.startsWith('stream_cho') ? 'stream_cho_akaruku' : 'stream_ame_idle']
  useEffect(() => {
    let cancel: (() => number) | undefined
    let index = 0
    let prefetched = 1
    const picture = image.current!
    function show() {
      if (index >= clip.frames.length || (options.reduced && index > 0)) {
        if (once || !clip.loop || options.reduced) { done.current?.(); return }
        index = 0
      }
      const [at, file] = clip.frames[index++]
      picture.src = frame(file)
      // Loading all 185 transformation frames upfront can starve the music
      // request. Keep only the next few frames ahead of the playhead.
      while (!options.reduced && prefetched < Math.min(index + 5, clip.frames.length)) {
        const next = new Image()
        next.fetchPriority = 'low'
        next.src = frame(clip.frames[prefetched++][1])
      }
      const until = clip.frames[index]?.[0] ?? clip.duration
      cancel = visibleTimeout(show, options.reduced ? clip.duration : Math.max(16, until - at))
    }
    show()
    return () => { cancel?.() }
  }, [clip, once, options.reduced])
  return <img ref={image} className="character" alt="" src={frame(clip.frames[0][1])} />
}

export function Camera({ children, bg = 'bg_stream' }: { children: ReactNode; bg?: string }) {
  return <div className="camera" style={{ backgroundImage: 'url(' + ui(bg) + ')' }}>{children}</div>
}

const ordinary = ['handspinner1', 'headphone', 'idle', 'nail', 'selfie', 'sleep', 'voice_training', 'idle_normal_a', 'idle_happy_a']

export function Webcam({ angry, medicineFrame }: { angry: boolean; medicineFrame?: string }) {
  const { g, send } = useGame()
  const { content: c } = useEnv()
  const [pat, setPat] = useState(0)
  const [cycle, change] = useState(0)
  const { dark, love, stress } = g.stats
  const style = dark >= 80 && love >= 80 ? 'g' : love >= dark ?
    love >= 80 ? 'f' : love >= 60 ? 'e' : 'a' : dark >= 80 ? 'c' : dark >= 60 ? 'b' : 'a'
  const mood = stress >= 60 ? (cycle % 2 ? 'iraira' : 'anxiety') : (cycle % 2 ? 'happy' : 'normal')
  const action = g.current
  const onStage = g.phase === 'scene' && c.events[g.scene]?.camera
  const smile = style === 'a' ? 'smile' : 'idle_happy_' + style
  function appearance() {
    if (pat) return smile
    if (onStage && c.animations[onStage]) return onStage.slice('stream_ame_'.length)
    if (g.phase === 'acting') {
      if (action.startsWith('DarknessS')) return 'craziness'
      if (action.startsWith('Sleep') || action.startsWith('Odekake')) return 'out_' + style
      if (action === 'InternetDeai2') return 'out_a'
      if (action === 'EntameGame') return 'game_' + style
      if (action === 'InternetYoutube') return style === 'a' ? 'movie' : 'movie_' + style
      if (action.startsWith('Internet')) return /PoketterF[01]Y45$/.test(action) ? 'egosearching_ura' : 'egosearching'
      if (action.startsWith('Okusuri')) return 'idle'
      if (action === 'PlayMakeLove' || action === 'PlayKimeLove') return 'out_e'
      if (g.pats === undefined) return smile
    }
    if (g.phase === 'afterStream') return 'egosearching'
    if (angry && g.pats === undefined) return 'henoji'
    if (g.phase === 'free' || g.pats !== undefined) {
      if (style !== 'a' || stress >= 60) return 'idle_' + mood + '_' + style
      if (cycle) return ordinary[(cycle + g.day + g.log.length) % ordinary.length]
    }
    return 'idle'
  }
  useTimer(g.phase === 'free' ? 11000 : null, () => change(n => n + 1), cycle)
  useTimer(pat ? 1700 : null, () => setPat(0), pat)
  return <button className="webcam" aria-label="摸摸糖糖" onClick={() => {
    setPat(n => n + 1)
    effect(g.pats === 2 ? 'nadenade_2' : 'nadenade_1')
    if (g.pats !== undefined) send({ type: 'pat' })
  }}>
    <Camera bg={roomBackground(g)}>
      {medicineFrame ? <img className="character taking" alt="" src={frame(medicineFrame)} /> :
        <Sprite name={'stream_ame_' + appearance()} />}
      {pat > 0 && <img className="pat" key={pat} src={ui('icon_pinkheart')} alt="" />}
      {g.pats !== undefined && <span className="pat-help" aria-live="polite">
        {g.pats ? c.tips.Tooltip_more : c.tips.Tooltip_nadenade}
        <span>{'♥'.repeat(g.pats)}{'♡'.repeat(3 - g.pats)}</span>
      </span>}
    </Camera>
  </button>
}

