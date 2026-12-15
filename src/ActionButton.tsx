import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ui, validText, type Command } from './content'
import { useEnv, useGame } from './context'
import { canAct, canUse, clamp, followerFactors, keys, learn, times } from './engine/rules'
import { previewStats } from './engine/game'
import { canDelegate } from './engine/astra'
import { canSetAlarm } from './engine/shift'
import { effect } from './sound'
import { Digits, PixelRun } from './PixelText'
import { Panel } from './windows'

export const labels = { followers: '粉丝', stress: '压力', love: '好感度', dark: '阴暗度' }
export const icons = { followers: 'follower', stress: 'stress', love: 'love', dark: 'yami' }
const bonuses = [
  ['SNS', 'SNSzizenKokutiBonus'], ['GameCount', 'GameCountBonus'], ['CinePhillCount', 'CinePhillCountBonus'],
  ['ShabekuriCount', 'DougaTVShabekuriCountBonus'], ['OkusuriCount', 'OkusuriedCounter'], ['OirokeCount', 'OirokeCounter'],
  ['Harumagedo', 'Harumagedo'],
] as const

interface Anchor { x: number; y: number }
export function IdeaBalloon({ anchor, text }: { anchor: Anchor; text?: string }) {
  const { content: c } = useEnv()
  const flip = anchor.x > 1210
  const below = anchor.y < 110
  return <div className={'idea-balloon' + (flip ? ' flip' : '') + (below ? ' below' : '') + (text ? ' info' : '')}
    style={{ left: clamp(anchor.x + (flip ? -195 : 20), 4, 1242), top: clamp(below ? anchor.y + 35 : anchor.y - 108, 4, 932) }}>
    <div><img src={ui('JINE_amechan')} alt="" />{c.text.Tooltip_Ame}</div>{text || c.text.System_NewNeta}
  </div>
}

function ChangeArrows({ delta, followers }: { delta: number; followers?: boolean }) {
  const count = delta === 0 ? 0 : Math.min(6, followers ? Math.floor(Math.abs(delta) / 4) : Math.floor(Math.abs(delta) / 2) + 1)
  return count > 0 ? <i className={delta > 0 ? 'up' : 'down'} aria-hidden>
    <PixelRun value={(delta > 0 ? '↑' : '↓').repeat(count)} />
  </i> : null
}

function ActionPreview({ cmd, anchor, hint }: { cmd: Command; anchor: Anchor; hint: boolean }) {
  const { content: c } = useEnv()
  const { g } = useGame()
  const future = previewStats(g, cmd)
  const changes = { followers: cmd.FollowerDelta, stress: cmd.StressDelta, love: cmd.FavorDelta, dark: cmd.YamiDelta }
  const bonusesShown = bonuses.filter(([field]) => cmd[field] > 0)
  const factors = cmd.ParentAct === 'Haishin' && cmd.FollowerDelta ? followerFactors(g, cmd) : []
  const end = Math.min(g.part + cmd.PassingTime, 3)
  const right = anchor.x < 718
  useEffect(() => { effect('pop_tooltip') }, [cmd.Id])
  return <>
    <aside className={'action-preview ' + (right ? 'right' : 'left')} role="tooltip" data-command={cmd.Id}>
      <h2>{cmd.LabelCn}</h2>
      <p>{validText(cmd.DescCn) && cmd.DescCn}</p>
      {keys.map(key => {
        const delta = future[key] - g.stats[key]
        if (!delta && !changes[key]) return null
        if (key === 'followers') return <div key={key} data-stat={key} className="forecast-followers">
          <div className="preview-factor">{labels[key]}<ChangeArrows delta={changes[key]} followers /></div>
          {factors.map(([name, value]) => <div className="preview-factor" key={name}>
            {c.text[name]}{c.text.Bonus}<b>×{Number(value.toFixed(2))}</b>
          </div>)}
        </div>
        return <div className="preview-stat" key={key} data-stat={key}>
          <img src={ui('icon_status_' + icons[key])} alt="" />{labels[key]}
          <div className="delta">
            <ChangeArrows delta={delta} />
            <Digits value={g.stats[key]} />
          </div>
          <b><PixelRun value="→" /></b><strong><Digits value={future[key]} /></strong>
        </div>
      })}
      {bonusesShown.length > 0 && <div className="preview-bonus">
        <h3>{c.text.System_HaishinBonus}</h3>
        {bonusesShown.map(([field, name]) => <div className="preview-factor" key={field}>
          {c.text[name]}<ChangeArrows delta={cmd[field]} />
        </div>)}
      </div>}
      <div className="preview-time">
        <span>{times[g.part]}</span><b>{cmd.PassingTime > 0 && <PixelRun value={'▶'.repeat(cmd.PassingTime)} />}</b>
        <span>{times[end] ?? c.text.System_Daypart4}</span>
        <small>{end === 3 ? c.text.System_AttentionNextDay : c.text['System_AttentionDaypart' + end]}</small>
      </div>
    </aside>
    {hint && <IdeaBalloon anchor={anchor} />}
  </>
}

interface ButtonProps {
  cmd: Command
  className?: string
  children: ReactNode
  label?: string
  style?: CSSProperties
  badgeStyle?: CSSProperties
  disabled?: boolean
  selected?: boolean
  delegate?: boolean
  onSelect?: () => void
}

export function ActionButton({ cmd, children, className, label, style, badgeStyle, disabled, selected, onSelect, delegate }: ButtonProps) {
  const { g, send } = useGame()
  const { content: c, scale } = useEnv()
  const [anchor, setAnchor] = useState<Anchor>()
  const [confirm, ask] = useState(false)
  const [autoReply, setAutoReply] = useState(false)
  const [alarm, setAlarm] = useState(false)
  const live = cmd.ParentAct === 'Haishin'
  const hint = !disabled && !live && learn(g, c, cmd.ParentAct).length > 0
  const workspace = document.querySelector<HTMLElement>('.workspace')
  const execute = () => {
    ask(false)
    effect('command_execute')
    send({ type: 'command', id: cmd.Id, delegate: delegate || autoReply, alarm })
  }
  const show = (el: HTMLButtonElement) => {
    if (!workspace || el.disabled || !canAct(g)) return
    const rect = (el.querySelector('.pin, .action-icon') ?? el).getBoundingClientRect()
    const frame = workspace.getBoundingClientRect()
    setAnchor({ x: Math.round((rect.x + rect.width / 2 - frame.x) / scale),
      y: Math.round((rect.y + rect.height / 2 - frame.y) / scale) })
  }
  useEffect(() => {
    if (!confirm) return
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); ask(false) }
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [confirm])
  return <>
    <button className={className} data-action={cmd.Id} style={style} aria-label={label} aria-pressed={selected}
      disabled={disabled || (!onSelect && !canUse(g, cmd))}
      onPointerEnter={e => show(e.currentTarget)} onPointerLeave={() => setAnchor(undefined)}
      onFocus={e => show(e.currentTarget)} onBlur={() => setAnchor(undefined)}
      onClick={() => {
        setAnchor(undefined)
        if (onSelect) onSelect()
        else if (!live && g.part + cmd.PassingTime >= 3) { setAutoReply(false); setAlarm(false); ask(true) }
        else execute()
      }}>
      {children}
      {hint && <img src={ui('Badge')} className="badge" style={badgeStyle} alt="" />}
    </button>
    {anchor && workspace && canAct(g) && createPortal(<ActionPreview cmd={cmd} anchor={anchor} hint={hint} />, workspace)}
    {confirm && workspace && canAct(g) && createPortal(<div className="modal skip-night" role="alertdialog">
      <Panel title={c.text.Window_Comfirm} width={812} height={352} onClose={() => ask(false)}>
        <div className="confirmation">
          <h3>{cmd.LabelCn}</h3>{c.text.System_AlertHaishin}
          {canDelegate(g, cmd) && <label className="astra-option">
            <input type="checkbox" checked={autoReply} onChange={e => setAutoReply(e.target.checked)} />
            让 Astra 代我秒回 24 小时
          </label>}
          {canSetAlarm(g, cmd) && <label className="astra-option shift-option">
            <input type="checkbox" checked={alarm} onChange={e => setAlarm(e.target.checked)} />
            设置 08:00 打卡闹钟
          </label>}
          <div className="buttons">
            <button className="retro" autoFocus onClick={execute}>确定</button>
            <button className="retro" onClick={() => ask(false)}>取消</button>
          </div>
        </div>
      </Panel>
    </div>, workspace)}
  </>
}

