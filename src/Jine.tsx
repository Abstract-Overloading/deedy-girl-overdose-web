import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { ui } from './content'
import { useEnv, useGame } from './context'
import { effect } from './sound'
import { times } from './engine/rules'
import { Picture } from './Social'

const stickers = [
  ['ok', '好'], ['saikouka', '太棒了'], ['pien', '呜呜'], ['waritodoudemoii', '无所谓'],
  ['gomen', '对不起'], ['bujishibou', '完蛋'], ['love', '喜欢'], ['sorena', '就是'],
  ['amechan', '糖糖'], ['aseru', '流汗'], ['imajidorishiteru', '自拍中'], ['kanzennakyuutai', '球'],
  ['kawaikunai', '不可爱'], ['kiitenai', '没听说'], ['toketeiru', '融化'], ['zzz', '晚安'],
]

export function Jine({ login, visible }: { login: () => void; visible: boolean }) {
  const { content: c } = useEnv()
  const { g, send } = useGame()
  const [dismissed, hide] = useState('')
  const [letter, write] = useState('')
  const label = (id: string) => c.lines[id]?.BodyCn ?? c.commands[id]?.LabelCn
  const list = useRef<HTMLDivElement>(null)
  const waiting = g.pending.length > 0
  const writing = g.phase === 'letter' || (g.phase === 'free' && c.events[g.scene]?.input)
  const canSticker = !waiting && !writing && (g.phase === 'free' || g.phase === 'stamp')
  const canLogin = !waiting && g.phase === 'login'
  useLayoutEffect(() => write(''), [g.scene])
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [g.history.length, g.phase, visible])

  const hint = !waiting && g.day === 1 && g.choices.length ? 'tooltip_firstJine' : !waiting && g.phase === 'stamp' ? 'tooltip_firstStamp' : ''
  return <div className="jine">
    <div className="history" ref={list} role="log" aria-label="JINE 消息" onClick={() => waiting && send({ type: 'advance' })}>
      {g.history.map((m, i) => {
        const prev = g.history[i - 1]
        return <Fragment key={i}>
          {(!prev || prev.day !== m.day || prev.part !== m.part) && <div className="timestamp">
            {times[m.part]}</div>}
          <div className={'msg ' + (m.fromMe ? 'self' : '')}>
            {!m.fromMe && <img className="avatar" src={ui('icon_jine_ame')} alt="糖糖" />}
            {m.fromMe && <span className="read">已读</span>}
            {m.sticker ? <img src={ui(m.id === 'bujisyuuryou' ? m.id : 'stamp_cn_' + m.id)} className="sticker" alt="表情" /> :
              <span className="bubble">{m.text ?? label(m.id)}<Picture id={c.lines[m.id]?.ImageId} /></span>}
          </div>
        </Fragment>
      })}
    </div>
    {hint && hint !== dismissed && <button className={'tutorial jine-help ' + hint} onClick={() => hide(hint)}>
      <div>{c.tips[hint]}</div><img src={ui('pien_tutorial')} alt="" />
    </button>}
    <div className={'replies ' + (canSticker ? 'stickers' : g.choices.length >= 3 && !waiting ? 'many' : '')}>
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
        }}>{label(id)}</button>)}
      {!waiting && !canSticker && !canLogin && !writing && !g.choices.length && (g.phase === 'scene' ?
        <button className="retro" onClick={() => send({ type: 'advance' })}>继续</button> : <span className="passive">•••</span>)}
    </div>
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

