import { useEffect, useState } from 'react'
import { ui } from './content'
import { useEnv, useTimer } from './context'
import { effect, stopEffect } from './sound'
import { Panel, Confirm, Settings } from './windows'
import { EndingBlocks } from './Endings'
import { Reward } from './Album'
import { archiveDay, newGame, type Game } from './engine/game'
import { loadEndings, type Saves } from './engine/save'

type BootStep = 'bios' | 'logo' | 'warning' | 'idle' | 'accounts' | 'choose' | 'welcome'

interface Props {
  saves: Saves
  returning: boolean
  reward?: boolean
  off?: boolean
  start: (game: Game, fresh: boolean) => void
}

export default function Boot({ saves, returning, reward, off, start }: Props) {
  const { content, options, configure } = useEnv()
  const { text } = content
  const [seen] = useState(loadEndings)
  const all = content.endingOrder.every(id => seen.has(id))
  const hint = seen.has('Ending_Grand') && seen.has('Ending_Happy')
  const [reading, read] = useState(false)
  const [step, setStep] = useState<BootStep>(off ? 'idle' : returning ? 'accounts' : 'bios')
  const [selected, select] = useState(1)
  const [day, pick] = useState('latest')
  const [settings, toggle] = useState(false)
  const [warning, warn] = useState(false)
  const [fresh, reset] = useState(false)
  const save = saves[selected]
  const show = (slot: number) => {
    select(slot)
    pick('latest')
    setStep('choose')
  }
  const choose = (fromStart: boolean) => {
    reset(fromStart)
    warn(false)
    setStep('welcome')
  }
  const skip = () => {
    if (step === 'bios') setStep('logo')
    else if (step === 'logo') setStep('warning')
    else if (step === 'welcome') {
      if (!fresh && save) return start(day === 'latest' ? save.latest : save.days[day], false)
      const game = newGame(selected, options.astraEnabled)
      start(selected === 0 ? archiveDay(game, content) : game, true)
    }
  }

  useTimer(step === 'bios' ? 8000 : step === 'logo' ? 9400 : step === 'welcome' ? 1200 : null, skip, step)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (['bios', 'logo', 'welcome'].includes(step)) { e.preventDefault(); skip() }
      }
      if (e.key === 'Escape') {
        if (reading) read(false)
        else if (warning) warn(false)
        else if (settings) toggle(false)
        else if (step === 'choose') setStep('accounts')
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })
  useEffect(() => {
    const id = step === 'logo' ? 'Boot' : step === 'warning' ? 'Boot_Caution' : step === 'welcome' ? 'Log_In' : ''
    if (id) effect(id)
    return () => { if (id) stopEffect(id) }
  }, [step])

  if (step === 'bios' || step === 'logo') return <button className={'splash ' + step} onClick={skip} aria-label="跳过启动动画">
    <img className="splash-bg" src={ui(step === 'bios' ? 'boot_bios' : 'boot_logo')} alt="" />
    {step === 'bios' && <>
      <img className="bios-logo" src={ui('bios_logo')} alt="" />
      <div className="booting">{options.reduced ? 'Booting Windose20' : 'Booting Windose20.............................'}</div>
    </>}
  </button>

  if (step === 'idle') return <button className="splash powered-off" onClick={() => setStep('bios')}>启动 Windose 20</button>

  return <div className="boot">
    <div className="workspace accounts">
      {step === 'warning' && <div className="setup">
        <Panel title="Caution" width={980} height={584} y={248}>
          <div className="warning">
            <div className="alert-title"><img src={ui('icon_game')} alt="" />{text.System_caution_title}</div>
            <div className="warning-body">{text.System_caution}</div>
            <div className="buttons">
              <button className="retro" onClick={() => setStep('accounts')}>{text.Dialog_OK}</button>
              <button className="retro" onClick={() => setStep('idle')}>{text.Dialog_Cancell}</button>
            </div>
          </div>
        </Panel>
      </div>}
      {(step === 'accounts' || step === 'choose') && <button className="gear" aria-label="控制面板" onClick={() => toggle(true)}>
        <img src={ui('icon_gear')} alt="" /></button>}
      {(step === 'accounts' || step === 'choose') && <EndingBlocks />}
      {reward && <div hidden={step !== 'accounts'}><Reward /></div>}
      {step === 'accounts' && <>
        {!settings && !reading && <div className="route-mode">
          <button type="button" role="switch" aria-label="开启同人新结局" aria-checked={options.astraEnabled}
            aria-describedby="mode-hint" onClick={() => configure({ ...options, astraEnabled: !options.astraEnabled })}>
            同人新结局 <span>{options.astraEnabled ? '开启' : '关闭'}</span>
          </button>
          <small id="mode-hint">{options.astraEnabled ? '同人模式' : '原版模式'} · 两种模式独立存档</small>
        </div>}
        {hint && <button className="offline-hint" onClick={() => read(true)}>
          <img src={ui('icon_desktop_text')} alt="" />?.txt
        </button>}
        {reading && <Panel title="?.txt" width={760} height={420} z={3} onClose={() => read(false)}>
          <div className="secret-text">{text.NetShutHint}</div>
        </Panel>}
        <div className="slots">{(all ? [1, 2, 3, 0] : [1, 2, 3]).map(n => <button key={n} className="account" onClick={() => show(n)}>
          <img src={ui(saves[n] ? 'icon_cho' : 'icon_ame')} alt="" />
          <span>Data{n}</span>
          {saves[n] && <small>第 {saves[n].latest.day} 天</small>}
        </button>)}</div>
      </>}
      {step === 'choose' && <>
        <button className="back" onClick={() => setStep('accounts')}>◀ 返回</button>
        <div className="choose-day">
          <div className="account"><img src={ui(save ? 'icon_cho' : 'icon_ame')} alt="" /><span>Data{selected}</span></div>
          <select aria-label="读取进度" value={day} onChange={e => pick(e.target.value)}>
            <option value="latest">{save ? '继续 · 第 ' + save.latest.day + ' 天' : 'Day1'}</option>
            {save && Object.keys(save.days).sort((a, b) => +b - +a).map(d => <option key={d} value={d}>Day{d} · 日初</option>)}
          </select>
          <button className="retro" onClick={() => choose(!save)}>{save ? text.Start_Menu_Continue : text.Start_Menu_Newgame00}</button>
          {save && <button className="reset" onClick={() => warn(true)}>{text.Start_Menu_Newgame01}</button>}
        </div>
      </>}
      {step === 'welcome' && <button className="welcome" onClick={skip}>
        <span>{text.Window_Welcome}</span>
        <div className="account"><img src={ui('icon_cho')} alt="" />Data{selected}</div>
      </button>}
      {settings && <Settings close={() => toggle(false)} />}
      {warning && <Confirm message={text.Start_Alert_Newgame} yes={() => choose(true)} no={() => warn(false)} />}
    </div>
  </div>
}

