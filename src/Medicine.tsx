import { useEffect, useRef, useState } from 'react'
import { frame as frameURL } from './content'
import { useEnv, useGame } from './context'
import { medicines, medicinePeak, medicineTiming, type Medicine } from './engine/medicine'
import { effect, medicineMusic, resumeEffect } from './sound'
import { MedicineVision } from './MedicineVision'
import './styles/medicine.css'

export function useMedicine(paused: boolean) {
  const { g, send } = useGame()
  const { content } = useEnv()
  const [frame, showFrame] = useState('')
  const [tail, linger] = useState<Medicine>()
  const action = g.phase === 'acting' ? medicines[content.commands[g.current]?.ParentAct] : undefined
  const keep = g.phase === 'result' || g.phase === 'free'
  const plan = action ?? (keep ? tail : undefined)
  useEffect(() => { if (!keep) linger(undefined) }, [keep])
  const settle = () => send({ type: 'advance' })
  return {
    active: !!action, frame: plan ? frame : '',
    layer: plan && <Playback key={g.log.length - Number(!action)} plan={plan} playing={!!action} paused={paused}
      showFrame={showFrame} skip={settle} finish={carry => {
        linger(carry ? plan : undefined)
        if (action) settle()
      }} />,
  }
}

interface PlaybackProps {
  plan: Medicine
  paused: boolean
  playing: boolean
  showFrame: (file: string) => void
  finish: (carry: boolean) => void
  skip: () => void
}

function Playback({ plan, paused, playing, showFrame, finish, skip }: PlaybackProps) {
  const { g } = useGame()
  const { content, options: { speed, reduced } } = useEnv()
  const clip = content.animations[plan.clip]
  const player = useRef<HTMLVideoElement>(null)
  const sound = useRef<HTMLAudioElement>(undefined)
  const [movie] = useState(g.medicineMovie ?? 1)
  const [videoPlaying, showMovie] = useState(false)
  const [time, render] = useState(0)
  const clock = useRef({ time: 0, sounded: false, settled: false })
  const done = useRef(finish)
  done.current = finish

  useEffect(() => {
    for (const file of new Set(clip.frames.map(f => f[1]))) new Image().src = frameURL(file)
    return () => showFrame('')
  }, [clip, showFrame])

  // One action clock keeps the sprite, audio, video, and result in sync.
  // The effect can finish after settlement without dispatching another action.
  useEffect(() => {
    const state = clock.current
    const video = player.current
    let mix: ReturnType<typeof medicineMusic>
    let last = performance.now(), draw = -Infinity, raf = 0, started = false
    function pause() {
      cancelAnimationFrame(raf)
      video?.pause()
      sound.current?.pause()
      mix?.stop()
      mix = undefined
    }
    function tick(now: number) {
      state.time += Math.max(0, now - last) * speed
      last = now
      const t = state.time
      const stage = medicineTiming(plan, t)
      const position = reduced ? t : stage.position
      if (position >= 0 && !state.sounded) {
        state.sounded = true
        if (plan.sound) sound.current = effect(plan.sound)
      }
      const current = position < clip.duration ? clip.frames.findLast(([at]) => at <= position) : undefined
      showFrame(current?.[1] ?? '')
      if (!reduced && stage.movie && video && !started && !video.error) {
        started = true
        video.currentTime = (t - medicinePeak) / 1000
        video.playbackRate = speed
        void video.play().catch(() => { /* A blocked clip must not block settlement. */ })
      }
      if (!reduced && plan.effect && stage.weight > 0) {
        mix ??= medicineMusic(plan.effect)
        mix?.update(stage.weight)
      } else if (mix) {
        mix.stop()
        mix = undefined
      }
      if (now - draw >= 50) {
        render(t)
        draw = now
      }
      const end = reduced ? t >= 2100 : stage.settled
      const carry = !reduced && (!!current || stage.weight > 0)
      if (end && (!state.settled || !carry)) {
        state.settled = true
        done.current(carry)
        if (!carry) return
      }
      raf = requestAnimationFrame(tick)
    }
    function sync() {
      pause()
      if (paused || document.hidden) return
      resumeEffect(sound.current)
      started = false
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      pause()
    }
  }, [plan, clip, speed, reduced, paused, showFrame])

  const stage = medicineTiming(plan, time)
  const visual = !paused && !reduced && stage.weight > 0
  return <div className="medicine-playback" data-clip={plan.clip} data-effect={plan.effect}
    data-stage={paused ? 'paused' : !playing ? 'release' : reduced ? 'reduced' : stage.movie ? 'movie' :
      visual ? 'effect' : stage.position < 0 ? 'waiting' : 'action'}>
    {!reduced && plan.effect === 'psyche' && <video ref={player} muted playsInline preload="auto"
      hidden={!stage.movie || paused || !videoPlaying} src={'/local/video/psyche' + movie + '.mp4'}
      onPlaying={() => showMovie(true)} onPause={() => showMovie(false)} onError={() => showMovie(false)} />}
    {visual && plan.effect && <MedicineVision kind={plan.effect} time={time} weight={stage.weight} />}
    {!paused && playing && <button className="skip-medicine" aria-label="跳过吃药动画" onClick={skip} />}
  </div>
}
