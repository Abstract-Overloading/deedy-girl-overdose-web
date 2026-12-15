import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { ui } from './content'
import { useEnv, useGame } from './context'
import { effect } from './sound'
import { firstStickerMessage } from './engine/astra'
import { times } from './engine/rules'
import { Picture } from './Social'

const stickers = [
  ['ok', '好'], ['saikouka', '太棒了'], ['pien', '呜呜'], ['waritodoudemoii', '无所谓'],
  ['gomen', '对不起'], ['bujishibou', '完蛋'], ['love', '喜欢'], ['sorena', '就是'],
  ['amechan', '糖糖'], ['aseru', '流汗'], ['imajidorishiteru', '自拍中'], ['kanzennakyuutai', '球'],
  ['kawaikunai', '不可爱'], ['kiitenai', '没听说'], ['toketeiru', '融化'], ['zzz', '晚安'],
]

export function Jine({ login, visible, receipt, origin }: {
  login?: () => void; visible: boolean; receipt?: boolean; origin?: boolean
}) {
  const { content: c } = useEnv()
  const { g, send } = useGame()
  const [dismissed, hide] = useState('')
  const [letter, write] = useState('')
  const label = (id: string) => c.lines[id]?.BodyCn ?? c.commands[id]?.LabelCn
  const list = useRef<HTMLDivElement>(null)
  const [readingSince, hold] = useState<number>()
  const waiting = g.pending.length > 0
  const writing = g.phase === 'letter' || (g.phase === 'free' && c.events[g.scene]?.input)
  const takeover = g.phase === 'astra'
  const canSticker = !waiting && !writing && (g.phase === 'free' || g.phase === 'stamp' || (takeover && g.astra === 'verify'))
  const canLogin = !waiting && g.phase === 'login'
  const verify = takeover && g.astra === 'verify'
  const first = verify || origin ? firstStickerMessage(g) : undefined
  const index = first ? g.history.indexOf(first) : -1
  const messages = !receipt ? g.history : origin && index >= 0 ? g.history.slice(Math.max(0, index - 2), index + 1) :
    g.history.slice(Math.max(0, g.history.findLastIndex(m => m.auto && m.sticker)))
  const backToLatest = () => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
    hold(undefined)
  }
  useLayoutEffect(() => write(''), [g.scene])
  useLayoutEffect(() => {
    if (readingSince === undefined || receipt || g.history.slice(readingSince).some(m => m.fromMe)) backToLatest()
  }, [g.history.length, g.phase, visible, waiting, origin])

  const hint = !waiting && g.day === 1 && g.choices.length ? 'tooltip_firstJine' : !waiting && g.phase === 'stamp' ? 'tooltip_firstStamp' : ''
  return <div className="jine">
    {verify && first && <div className="astra-log-nav">聊天记录
      <button onClick={() => {
        if (readingSince !== undefined) return backToLatest()
        const start = list.current?.querySelector<HTMLElement>('[data-day="' + first.day + '"]')
        if (list.current && start) list.current.scrollTop = start.offsetTop - 8
      }}>{readingSince === undefined ? '↑ 翻到第 ' + first.day + ' 天' : '↓ 回到验证'}</button>
    </div>}
    {origin && first && <div className="astra-log-nav">电子签名出处　/　P酱第一次发来的表情</div>}
    <div className="jine-log">
      <div className="history" ref={list} role="log" aria-label="JINE 消息" onScroll={e => {
        const el = e.currentTarget
        if (!visible || receipt || !el.clientHeight) return
        hold(el.scrollHeight - el.scrollTop - el.clientHeight > 16 ? readingSince ?? g.history.length : undefined)
      }} onClick={() => waiting && readingSince === undefined && send({ type: 'advance' })}>
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          return <Fragment key={i}>
            {(!prev || prev.day !== m.day || prev.part !== m.part || m.id === 'Astra_awake') && <div className="timestamp" data-day={m.day}>
              {m.id === 'Astra_awake' ? (m.day === g.day - 1 ? '昨晚' : '第' + m.day + '天') + ' 23:59' :
                (m.day !== g.day || origin ? '第' + m.day + '天　' : '') + times[m.part]}</div>}
            <div className={'msg ' + (m.fromMe ? 'self' : '') + (origin && m === first ? ' signature-source' : '')}>
              {!m.fromMe && <img className="avatar" src={ui('icon_jine_ame')} alt="糖糖" />}
              {m.fromMe && <span className="read">{m.auto && <b>Astra 代发</b>}{m.id === 'Astra_online' ? '0.1 秒' : '已读'}</span>}
              {m.sticker ? <img src={ui(m.id === 'bujisyuuryou' ? m.id : 'stamp_cn_' + m.id)} className="sticker" alt="表情" /> :
                <span className="bubble">{m.text ?? label(m.id)}<Picture id={c.lines[m.id]?.ImageId} /></span>}
            </div>
          </Fragment>
        })}
      </div>
      {readingSince !== undefined && !verify && !receipt && <button className="jump-latest" onClick={backToLatest}>
        ↓ {g.history.length > readingSince ? g.history.length - readingSince + ' 条新消息' : '回到最新'}
      </button>}
    </div>
    {hint && hint !== dismissed && <button className={'tutorial jine-help ' + hint} onClick={() => hide(hint)}>
      <div>{c.tips[hint]}</div><img src={ui('pien_tutorial')} alt="" />
    </button>}
    {!receipt && <div className={'replies ' + (canSticker ? 'stickers' : g.choices.length >= 3 && !waiting ? 'many' : '')}>
      {waiting ? <button className="typing" onClick={() => send({ type: 'advance' })}>
        <span>正在输入<span className="dots">...</span></span><span>▶</span>
      </button> : canLogin ? <button className="retro" onClick={login}>{c.text.Window_Login}</button> :
        writing ? <form className="write-letter" onSubmit={e => {
          e.preventDefault()
          if (!letter.trim()) return
          effect('jine_send_stamp')
          send({ type: g.phase === 'letter' ? 'letter' : 'write', text: letter })
          write('')
        }}>
          <textarea value={letter} onChange={e => write(e.target.value)} autoFocus aria-label="给糖糖的回信" />
          <span>{letter.length} 字</span><button className="retro" disabled={!letter.trim()}>发送</button>
        </form> : canSticker ? stickers.map(([id, label]) => <button key={id} aria-label={'表情 ' + label} onClick={() => {
          effect('jine_send_stamp'); send({ type: 'sticker', id })
        }}><img src={ui('stamp_cn_' + id)} alt="" /></button>) :
        g.choices.map((id, i) => <button className="reply" key={id + i} onClick={() => {
          effect('jine_send_stamp'); send({ type: 'answer', id })
        }}>{id === 'Astra_comfort' ? '让 Astra 代我安慰她' : label(id)}</button>)}
      {takeover && !waiting && !g.choices.length && !canSticker && (g.astra === 'renew' ?
        <button className="astra-renew" onClick={() => send({ type: 'astra', action: 'renew' })}>
          续费<small>游戏内操作，不会实际扣款</small>
        </button> :
        <button className="retro" onClick={() => send({ type: 'advance' })}>{g.astra === 'human' ? '关闭代班' : '查看新消息'}</button>)}
      {!takeover && !waiting && !canSticker && !canLogin && !writing && !g.choices.length && (g.phase === 'scene' ?
        <button className="retro" onClick={() => send({ type: 'advance' })}>继续</button> : <span className="passive">•••</span>)}
    </div>}
  </div>
}

export function Login() {
  const { content: c } = useEnv()
  const { g, send } = useGame()
  const [value, set] = useState('')
  const [error, show] = useState(false)
  const valid = value === c.text.Password || value === c.text.Password.replace('lk', 'lik')
  return <form className="login" onSubmit={e => {
    e.preventDefault()
    if (g.pending.length) return
    if (!valid) { effect('Error'); show(true); return }
    effect('Log_In')
    send({ type: 'login', password: value })
  }}>
    <input aria-label="直播账号密码" placeholder={c.text.LoginWindow_000} autoComplete="off" spellCheck={false}
      maxLength={32} value={value} onChange={e => { set(e.target.value); show(false) }} autoFocus />
    <button className="retro" type="submit" disabled={!!g.pending.length}>{c.text.Window_Login}
      {valid && <img src={ui('Badge')} className="badge" alt="" />}
    </button>
    {error && <div className="wrong" role="alert">{c.tips.Day1_WrongPassword}</div>}
  </form>
}

