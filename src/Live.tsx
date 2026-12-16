import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Camera, roomBackground, Sprite } from './Character'
import { useEnv, useGame, useTimer } from './context'
import { ui, type Cue } from './content'
import { effect, focusLiveMusic, stopEffect } from './sound'
import { broadcastFor, celebration, characterDelay, cueDuration, hasEndCard, initialPlayback, liveSpeeds, reading } from './engine/broadcast'
import type { Game } from './engine/game'
import { rollFor } from './engine/social'
import { Modal, Panel } from './windows'

const superchatColors = ['#a1b7f0', '#8bd5ff', '#8dfac6', '#faff8d', '#ffca10', '#eaa0e8', '#e75252']
const giftIcons = ['icon_bear', 'icon_heart', 'icon_mendako', 'icon_pien_cat', 'icon_tea']

function paidColor(g: Game, cue: Cue, pos: number) {
  if (cue.type !== 'comment' || (!cue.reply && !celebration(g.current))) return
  const roll = rollFor({ day: g.day, part: g.part, id: cue.id + '-' + pos })
  if (!cue.reply && roll(3) === 2) return
  // The draw has eight slots, including two reds.
  return superchatColors[roll(8) % 7]
}

function giftBatch(pos: number, count: number) {
  // Keep enlarged gifts in the outer thirds. Stagger the seven rainbow gifts on both sides.
  const side = Math.floor(Math.random() * 2)
  const rainbow = count > 1
  return Array.from({ length: count }, (_, i) => {
    const inset = rainbow ? (i % 4 < 2 ? 18 : 9) : 14 + Math.random() * 4
    const top = rainbow ? 31 + 54 * i / (count - 1) : 36 + Math.random() * 50
    return { id: pos + '-' + i, icon: giftIcons[Math.floor(Math.random() * giftIcons.length)], rainbow,
      left: ((side + i) % 2 ? 100 - inset : inset) + '%', top: top + '%' }
  })
}

function viewerCount(g: Game, past: Cue[]) {
  if (g.ending === 'Ending_Meta') return 0
  const roll = rollFor({ id: g.current, day: g.day, part: g.part })
  let n = g.ending === 'Ending_DarkAngel' ? 1000422 : g.ending === 'Ending_Ideon' ? 100000000 :
    Math.max(192, Math.floor(g.stats.followers / 5))
  // The counter changes when messages arrive, independently of caption speed.
  n += roll(3) - 1
  for (const cue of past) {
    if (cue.type === 'comment') n += roll(3) - 1
    if (cue.type === 'crowd' && cue.id === 'rainbow') for (let i = 0; i < 7; i++) n += roll(3) - 1
  }
  return n
}

function liveBackground(g: Game) {
  if (g.current.startsWith('haishin_horror_') && g.day >= 28) return 'bg_stream_horror'
  if (g.ending === 'Ending_Kyouso') return 'bg_stream_kyouso'
  if (g.ending === 'Ending_Happy') return 'bg_stream_mansion'
  if (g.ending === 'Ending_Ntr') return 'bg_stream_no_chair'
  if (g.ending === 'Ending_Sucide') return 'bg_stream_sayonara_002'
  if (g.current.startsWith('Angel_')) return 'bg_stream_angel_lv' + Math.min(5, +g.current.slice(-1))
  return roomBackground(g)
}

export function Transform() {
  const { send } = useGame()
  const { content, options } = useEnv()
  const clip = content.animations.BankAnimation_Chn
  const skip = () => send({ type: 'advance' })
  useTimer(options.reduced ? 700 : (clip?.duration ?? 1500), skip)
  return <Modal>
    <Panel title={content.text.Window_Banl} icon="icon_desktop_youtube" width={742} height={604} y={220}>
      <button className="transform" onClick={skip} aria-label="跳过变身">
        {options.reduced || !clip ? <Camera><Sprite name="stream_cho_akaruku" /></Camera> :
          <Sprite name="BankAnimation_Chn" once />}
        <span>SKIP ▶▶</span>
      </button>
    </Panel>
  </Modal>
}

export function MetaStream() {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const stream = c.streams[g.current]
  const pos = g.playback?.pos ?? 0
  const cue = stream.cues[pos]
  const last = pos === stream.cues.length - 1
  const [handReady, setHandReady] = useState(false)
  const step = (choice?: string) => send({ type: 'control', control: 'step', choice })
  // The final still can take longer to load than its entire 5x display time.
  const waiting = last && !handReady
  useTimer(waiting ? 6000 : null, () => setHandReady(true))
  useTimer(cue.choices || waiting ? null : (last ? 6600 : 3000) / options.speed, step, pos)
  return <div className="modal meta-stream">
    <Panel title={c.talks[stream.title]} width={last ? 1436 : 1220} height={last ? 1080 : 807}
      x={last ? 0 : 108} y={last ? 0 : 106} key={String(last)}>
      {last ? <img className="meta-hand" src={ui('stream_cho_meta')} alt=""
        onLoad={() => setHandReady(true)} onError={() => setHandReady(true)} /> :
        <div className="meta-cast">
          <img src={ui('stream_cho_body')} alt="" style={{ animationDuration: 60 / options.speed + 's' }} />
        </div>}
    </Panel>
    <button className="meta-line" aria-label="下一句" disabled={!!cue.choices} onClick={() => step()}>
      <span aria-live="polite">{c.talks[cue.id]}</span>
    </button>
    <div className="meta-options">
      {cue.choices?.map(id => <button className="retro" key={id} onClick={() => step(id)}>{c.talks[id]}</button>)}
    </div>
  </div>
}

const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })

function Caption({ text, delay, held, done }: { text: string; delay: number; held: boolean; done: () => void }) {
  const [length, reveal] = useState(0)
  const chars = useMemo(() => Array.from(segmenter.segment(text), part => part.segment), [text])
  useTimer(delay || null, () => {
    if (length + 1 >= chars.length) done()
    else reveal(length + 1)
  }, length, held)
  return delay ? chars.slice(0, length).join('') : text
}

export function Live() {
  const { g, send } = useGame()
  const { content: c, options, configure } = useEnv()
  const stream = broadcastFor(g, c)
  const player = g.playback ?? initialPlayback
  const { pos, speed, paused: pause, removed, offAir } = player
  const list = useRef<HTMLDivElement>(null)
  const feedback = useRef(new Set<number>())
  const { timeline, selected, canChoose: readingOpen, acceptsComments } = reading(stream, g.current, player)
  const canChoose = readingOpen && !offAir
  const cue = timeline[pos]
  const past = timeline.slice(0, pos + 1)
  const speech = past.findLast(x => x.type === 'speak' || x.type === 'silent')
  const action = past.findLast(x => (x.type === 'speak' || x.type === 'silent') && x.animation)
  const comments = past.flatMap((x, i) => x.type === 'crowd' || x.type === 'comment'
    ? [{ x, i, color: paidColor(g, x, i), deleted: removed.includes(stream.cues.indexOf(x)), picked: selected.includes(x) }] : [])
  const [gifts, setGifts] = useState<ReturnType<typeof giftBatch>>([])
  const actionIndex = action ? past.lastIndexOf(action) : -1
  const [finished, setFinished] = useState(-1)
  const line = speech?.type === 'speak' ? (speech.quote ? '「' + c.comments[speech.id] + '」' : c.talks[speech.id]) : ''
  const title = c.talks[stream.title] || c.commands[g.current]?.LabelCn || c.endings[g.ending]?.EndingNameCn
  const viewers = viewerCount(g, past)
  const [hint, showHint] = useState(g.day === 2 && pos === 0 && !pause && !offAir)
  const [choosing, hover] = useState(false)
  const [completed, complete] = useState(-1)
  // A change of gear affects the next cue, without restarting the current line.
  const cueSpeed = useMemo(() => speed, [pos])
  const typing = !!line && !speech?.anti && speech === cue && !pause && !offAir && !options.reduced && completed !== pos
  const finish = () => send({ type: 'finishLive' })
  const leave = () => {
    if (offAir || !hasEndCard(g)) return finish()
    effect('endHaishin')
    if (options.reduced) return finish()
    showHint(false)
    hover(false)
    send({ type: 'control', control: 'end' })
  }
  const step = () => offAir || pos === timeline.length - 1 ? leave() : send({ type: 'control', control: 'step' })
  const next = () => {
    if (hint) showHint(false)
    else if (typing) complete(pos)
    else step()
  }
  const toggle = () => {
    showHint(false)
    complete(pos)
    send({ type: 'control', control: 'pause' })
  }
  useTimer(hint ? 4400 / options.speed : null, () => showHint(false))
  useTimer(offAir || hint || typing ? null : cueDuration(c, cue, cueSpeed), step, pos, pause || choosing)
  useTimer(offAir ? 2200 / options.speed : null, finish)

  const lastSpeed = useRef(speed)
  useEffect(() => {
    if (offAir) return
    effect('piporo')
    // Special broadcasts and restored saves may open at a different speed.
    if (lastSpeed.current !== speed) {
      lastSpeed.current = speed
      if (options.liveSpeed !== speed) configure({ ...options, liveSpeed: speed })
    }
  }, [speed])
  useEffect(() => { if (hint) effect('pop_tutorial') }, [hint])
  useEffect(() => { if (choosing) return focusLiveMusic() }, [choosing])

  useLayoutEffect(() => {
    hover(false)
    if (list.current) list.current.scrollTop = list.current.scrollHeight
    if (offAir) return
    const count = cue.type === 'crowd' && cue.id === 'rainbow' ? 7 : paidColor(g, cue, pos) ? 1 : 0
    if (count) {
      effect('haisin_superchat')
      if (!options.reduced) {
        const batch = giftBatch(pos, count)
        setGifts(current => [...current, ...batch])
      }
    }
    if (cue.anti) effect('tweet_kusorep')
    if (cue?.type === 'sound') effect(cue.id, !cue.once)
  }, [pos])
  useEffect(() => () => {
    for (const x of stream.cues) if (x.type === 'sound') stopEffect(x.id)
    for (const timer of feedback.current) clearTimeout(timer)
  }, [g.current])
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); toggle() }
      if (e.key === 'ArrowRight') { e.preventDefault(); next() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  function choose(x: Cue) {
    hover(false)
    if (!selected.includes(x)) {
      effect(x.reply ? 'kirarin' : 'pien')
      if (x.bad) {
        effect('renewal')
        const timer = window.setTimeout(() => {
          feedback.current.delete(timer)
          effect('stress_down')
        }, 1250)
        feedback.current.add(timer)
      }
    }
    send({ type: 'reaction', index: stream.cues.indexOf(x) })
  }
  const anim = action?.animation && finished !== actionIndex ? action.animation : 'stream_cho_akaruku'
  const inverted = g.ending === 'Ending_DarkAngel' && !options.reduced
  const dark = ['Ending_Ginga', 'Ending_Grand'].includes(g.ending) || g.current === 'haishin_horror_day5'
  return <Modal>
    <Panel title="直播" icon="icon_desktop_youtube" width={1404} height={954} x={16} y={46}>
      <div className={'broadcast' + (dark ? ' dark' : '') + (inverted ? ' inverted' : '')}>
        <button className="video" onClick={next} aria-label="直播下一句">
          <Camera bg={liveBackground(g)}>
            {gifts.map(({ id, icon, left, top, rainbow }) => <img key={id} className={'superchat-gift' + (rainbow ? ' small' : '')} src={ui(icon)} alt=""
              style={{ left, top }} onAnimationEnd={e => {
                if (e.animationName === 'gift-fall') setGifts(current => current.filter(x => x.id !== id))
              }} />)}
            {!offAir && <Sprite key={actionIndex} name={anim} once={action?.once && finished !== actionIndex} onEnd={() => {
              if (action?.once && anim === action.animation) setFinished(actionIndex)
            }} />}
            {!offAir && <div className="live-progress"><i style={{ width: (pos + 1) / timeline.length * 100 + '%' }} /></div>}
            {!offAir && line && !hint && <div key={'subtitle-' + past.lastIndexOf(speech!)} className={speech?.anti ? 'video-anti' : 'subtitle'}>
              {speech?.anti && <img src={ui('icon_kusoripu_black')} alt="" />}
              <Caption text={line.replace(/<br\s*\/?>/gi, '\n')} delay={typing ? characterDelay(cueSpeed) : 0}
                held={choosing} done={() => complete(pos)} />
            </div>}
            {offAir && <img className="end-card" src={ui('stream_cho_end')} alt="SEE YOU" />}
          </Camera>
        </button>
        <div className="video-title">{title}</div>
        <div className="video-detail">{viewers} {c.text.Haisin_Watching_Number} ・ {c.text.Haisin_Started_Day} {c.text.Day.replace('N', String(g.day))}</div>
        <div className={'comments' + (readingOpen ? '' : ' closed')} ref={list} role="log" aria-label="直播留言">
          {comments.map(({ x, i, color, deleted, picked }) => x.type === 'crowd' ?
            <div className="rainbow" key={i} aria-label="彩虹打赏">
              {superchatColors.map(color => <i style={{ background: color }} key={color} />)}
            </div> : <button key={x.id + '-' + i}
            className={'comment' + (color ? ' paid' : '') + (deleted ? ' removed' : x.bad ? ' bad' : '') + (picked ? ' picked' : '')}
            style={color ? { '--paid': color } as CSSProperties : undefined}
            disabled={!canChoose || deleted || picked} aria-hidden={deleted}
            title={!canChoose || deleted || picked ? '' : x.reply ? '选择留言' : '删除留言'}
            onMouseEnter={e => hover(!e.currentTarget.disabled)}
            onMouseLeave={() => hover(false)}
            onFocus={e => { if (e.currentTarget.matches(':focus-visible')) hover(true) }}
            onBlur={() => hover(false)}
            onClick={() => choose(x)}>
            <img src={ui('CommentIcon')} alt="" />
            <span>{c.comments[x.id]}</span>
            {!x.reply && canChoose && !deleted && !picked && <img className="trash" src={ui('icon_trash_can')} alt="删除" />}
          </button>)}
        </div>
        <div className="live-controls">
          <button className="retro pause" disabled={offAir} onClick={toggle}>{pause ? '播放' : '暂停'}</button>
          <button className="retro skip" aria-label="跳过直播" onClick={() => {
            if (!offAir) effect('piyo')
            leave()
          }}>{c.text.system_skip}</button>
          {g.current !== 'Ending_Ideon_haishin' && <button className={'retro live-speed' + (hint ? ' teaching' : '')} disabled={offAir} onClick={() => {
            showHint(false)
            send({ type: 'control', control: 'speed' })
          }}>{choosing ? c.text.System_ChoosingComment : c.text['HaishinSpeed_' + (liveSpeeds.indexOf(speed) + 1)]}</button>}
        </div>
        {hint && <button className="tutorial live-help" onClick={() => showHint(false)}>
          <div>{c.tips.tooltip_secondHaishin}</div><img src={ui('pien_tutorial')} alt="" />
        </button>}
        <div className="selected-title">{!acceptsComments ? c.text.Sysyem_NotReadComment :
          canChoose ? c.text.Sysyem_ReadComment : c.text.Sysyem_StartRead}</div>
        {acceptsComments && <div className="selected-comments">{[0, 1].map(i =>
          <button key={i} disabled={!canChoose || !selected[i]} onClick={() => choose(selected[i])}
            aria-label={selected[i] ? undefined : '空的待读位 ' + (i + 1)}>
            {selected[i] && <><img src={ui('CommentIcon')} alt="" /><span>{c.comments[selected[i].id]}</span></>}
          </button>)}</div>}
      </div>
    </Panel>
  </Modal>
}

