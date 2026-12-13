import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Camera, roomBackground, Sprite } from './Character'
import { useEnv, useGame, useTimer } from './context'
import { ui, type Cue } from './content'
import { effect, stopEffect } from './sound'
import { broadcastFor, cueDuration, initialPlayback, reading } from './engine/broadcast'
import type { Game } from './engine/game'
import { Modal, Panel } from './windows'

const superchatColors = ['#a1b7f0', '#8bd5ff', '#8dfac6', '#faff8d', '#ffca10', '#eaa0e8', '#e75252']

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
  const step = (choice?: string) => send({ type: 'control', control: 'step', choice })
  useTimer(cue.choices ? null : (last ? 6600 : 3000) / options.speed, step, pos)
  return <div className="modal meta-stream">
    <Panel title={c.talks[stream.title]} width={last ? 1436 : 1220} height={last ? 1080 : 807}
      x={last ? 0 : 108} y={last ? 0 : 106} key={String(last)}>
      {last ? <img className="meta-hand" src={ui('stream_cho_meta')} alt="" /> :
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

export function Live() {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const stream = broadcastFor(g, c)
  const player = g.playback ?? initialPlayback
  const { pos, speed, paused: pause, removed } = player
  const list = useRef<HTMLDivElement>(null)
  const { timeline, selected, canChoose, acceptsComments } = reading(stream, g.current, player)
  const cue = timeline[pos]
  const past = timeline.slice(0, pos + 1)
  const speech = past.findLast(x => x.type === 'speak' || x.type === 'silent')
  const action = past.findLast(x => (x.type === 'speak' || x.type === 'silent') && x.animation)
  const comments = past.filter(x => x.type === 'crowd' || (x.type === 'comment' && !removed.includes(stream.cues.indexOf(x))))
  const [finished, setFinished] = useState('')
  const line = speech?.type === 'speak' && (speech.quote ? '「' + c.comments[speech.id] + '」' : c.talks[speech.id])
  const title = c.talks[stream.title] || c.commands[g.current]?.LabelCn || c.endings[g.ending]?.EndingNameCn
  const viewers = g.ending === 'Ending_Meta' ? 0 : g.ending === 'Ending_DarkAngel' ? 1000422 :
    g.ending === 'Ending_Ideon' ? 100000000 : Math.max(192, Math.floor(g.stats.followers / 5)) + Math.round(Math.sin(pos))
  const finish = () => send({ type: 'finishLive' })
  const step = () => send({ type: 'control', control: 'step' })
  const toggle = () => send({ type: 'control', control: 'pause' })
  useTimer(pause ? null : cueDuration(c, cue, speed, g.ending), step, pos)

  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
    if (cue?.type === 'comment' && cue.reply) effect('haisin_superchat')
    if (cue?.type === 'sound') effect(cue.id, !cue.once)
  }, [pos])
  useEffect(() => () => {
    for (const x of stream.cues) if (x.type === 'sound') stopEffect(x.id)
  }, [g.current])
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); toggle() }
      if (e.key === 'ArrowRight') { e.preventDefault(); step() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  function choose(x: Cue) {
    if (x.bad) effect('Trash')
    else if (canChoose && !selected.includes(x)) effect('kirarin')
    send({ type: 'reaction', index: stream.cues.indexOf(x) })
  }
  const anim = action?.animation && finished !== action.id ? action.animation : 'stream_cho_akaruku'
  const inverted = g.ending === 'Ending_DarkAngel' && !options.reduced
  const dark = ['Ending_Ginga', 'Ending_Grand'].includes(g.ending) || g.current === 'haishin_horror_day5'
  return <Modal>
    <Panel title="直播" icon="icon_desktop_youtube" width={1404} height={954} x={16} y={46}>
      <div className={'broadcast' + (dark ? ' dark' : '') + (inverted ? ' inverted' : '')}>
        <div className="live-url">https://utube.com/live/angelkawaii　/　DAY {g.day}</div>
        <button className="video" onClick={step} aria-label="直播下一句">
          <Camera bg={liveBackground(g)}>
            <Sprite key={action?.id} name={anim} once={action?.once} onEnd={() => {
              if (action?.once && anim === action.animation) setFinished(action.id)
            }} />
            <div className="on-air">● LIVE</div>
            {line && <div key={'subtitle-' + speech.id} className={'subtitle' + (speech.anti ? ' anti' : '')}>{line}</div>}
          </Camera>
        </button>
        <div className="video-title">{title}</div>
        <div className="video-detail">{viewers} {c.text.Haisin_Watching_Number} · {c.text.Haisin_Started_Day}第{g.day}天</div>
        <div className="creator"><img src={ui('icon_cho')} alt="" />{c.text.Account_Omote_Name}</div>
        <div className="comments-title">实时聊天</div>
        <div className="comments" ref={list} role="log" aria-label="直播留言">
          {comments.map((x, i) => x.type === 'crowd' ?
            <div className="rainbow" key={i} aria-label="彩虹打赏">
              {superchatColors.map(color => <i style={{ background: color }} key={color} />)}
            </div> : <button key={x.id + '-' + i}
            className={'comment' + (x.reply ? ' paid' : '') + (x.bad ? ' bad' : '') + (selected.includes(x) ? ' picked' : '')}
            style={x.reply ? { '--paid': superchatColors[i % superchatColors.length] } as CSSProperties : undefined}
            disabled={!x.bad && !canChoose}
            title={x.bad ? '删除留言' : canChoose ? '选择留言' : ''}
            onClick={() => choose(x)}>
            <img src={ui('icon_kusoripu' + (10 + i % 21))} alt="" />
            <span>{c.comments[x.id]}</span>
            {x.bad && <img className="trash" src={ui('icon_trash_can')} alt="删除" />}
          </button>)}
        </div>
        <div className="live-controls">
          <button className="retro" onClick={toggle}>{pause ? '播放' : '暂停'}</button>
          <button className="retro" title={c.text['HaishinSpeed_' + (speed === 1 ? 1 : speed === 3 ? 2 : 3)]}
            onClick={() => send({ type: 'control', control: 'speed' })}>速度 ×{speed}</button>
          <button className="retro" onClick={finish}>跳过 ▶▶</button>
        </div>
        <div className="selected-title">{!acceptsComments ? c.text.Sysyem_NotReadComment :
          canChoose ? c.text.Sysyem_ReadComment : c.text.Sysyem_StartRead}</div>
        {acceptsComments && <div className="selected-comments">{[0, 1].map(i =>
          <button key={i} disabled={!canChoose || !selected[i]} onClick={() => choose(selected[i])}>
            {selected[i] ? c.comments[selected[i].id] : '＋'}
          </button>)}</div>}
        <div className="live-progress"><i style={{ width: (pos + 1) / timeline.length * 100 + '%' }} /></div>
      </div>
    </Panel>
  </Modal>
}

