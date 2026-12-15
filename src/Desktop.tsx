import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useEnv, useGame, useTimer } from './context'
import { ui } from './content'
import { effect, stopEffect } from './sound'
import { Confirm, Panel, Settings } from './windows'
import { Jine, Login } from './Jine'
import { Journey } from './Journey'
import { Webcam } from './Character'
import { useMedicine } from './Medicine'
import { Social } from './Social'
import { Album } from './Album'
import { LoadData, type LoadProps } from './LoadData'
import { rememberPictures } from './engine/album'
import { Dating, Forum, SearchResults } from './Network'
import { loadEndings } from './engine/save'
import { Actions, Medicine, Result, shortcuts, Status } from './Actions'
import { IdeaBalloon } from './ActionButton'
import { canAct, canBroadcast, groups, medicineSheets, learn, actionIds, times, type Group } from './engine/rules'
import { hasUnread } from './engine/game'
import { Live, MetaStream, Transform } from './Live'
import { Finale, Rain, SpecialScene } from './FinalScenes'
import { IdeonSky } from './Headlines'
import { needyWaiting } from './engine/needy'
import { AstraDesktop } from './Astra'
import { ShiftDesktop } from './Shift'
import { shiftEnding } from './engine/shift'
import { astraEnding } from './engine/astra'

const sheetIds = ['meds', 'puron', 'hipron', 'happa', 'psyche'] as const
const journalIds = ['notes1', 'notes2', 'notes3', 'notes4'] as const
const journalPositions = [[105, 955], [311, 103], [311, 217], [311, 342]]
type AppId = 'album' | 'diary' | typeof journalIds[number] | typeof sheetIds[number] | 'forum' | 'dating' | 'secret' | 'search' | 'login' | 'status' | 'social' | 'jine' | 'camera' | 'calendar' | 'mail' | 'pet' | Group
type WindowInfo = { id: AppId; hidden: boolean }
type Config = { title: string; icon: string; app?: number }
const sheetConfig = { title: '吃药', icon: 'icon_desktop_okusuri' }
const actions: AppId[] = [...groups, ...sheetIds.slice(1), 'forum', 'dating', 'search']
function actionDuration(id: string) {
  if (id === 'InternetPoketterF0Y3') return 15400
  if (id === 'InternetDeai2') return 3300
  if (/^(Internet2ch|InternetYoutube|EntameGame|Sleep|PlayMakeLove|PlayKimeLove)/.test(id)) return 4400
  return 2200
}
const actionSounds: Record<string, string> = {
  EntameGame: 'gamePlay', InternetDeai: 'zugyaaaann', InternetYoutube: 'gosogoso', Internet2ch: 'status_up',
}
const apps: Record<AppId, Config> = {
  login: { title: '登录', icon: 'icon_desktop_youtube', app: 23 },
  camera: { title: 'webcam', icon: 'icon_ame', app: 0 },
  status: { title: '任务管理器', icon: 'icon_taskbar_taskmanager', app: 24 },
  jine: { title: 'JINE', icon: 'icon_taskbar_jine', app: 1 },
  social: { title: 'Poketter', icon: 'icon_taskbar_poketter', app: 2 },
  calendar: { title: '继续游戏', icon: 'icon_watch_noon', app: 42 },
  album: { title: '我的图片', icon: 'icon_picture', app: 12 },
  diary: { title: '日记.txt', icon: 'icon_desktop_text', app: 52 },
  notes1: { title: '体验1.txt', icon: 'icon_desktop_text', app: 48 },
  notes2: { title: '体验2.txt', icon: 'icon_desktop_text', app: 49 },
  notes3: { title: '体验3.txt', icon: 'icon_desktop_text', app: 50 },
  notes4: { title: '体验4.txt', icon: 'icon_desktop_text', app: 51 },
  mail: { title: '电子邮件', icon: 'icon_window_mail', app: 47 },
  pet: { title: 'PostPet', icon: 'icon_window_mail', app: 29 },
  play: { title: '陪玩', icon: 'icon_desktop_asobu', app: 7 },
  sleep: { title: '睡觉', icon: 'icon_desktop_neru', app: 25 },
  stream: { title: '库存素材', icon: 'icon_desktop_youtube', app: 19 },
  out: { title: '出门', icon: 'icon_desktop_odekake', app: 11 },
  meds: sheetConfig, puron: sheetConfig, hipron: sheetConfig, happa: sheetConfig, psyche: sheetConfig,
  net: { title: '因特网', icon: 'icon_desktop_internet', app: 5 },
  forum: { title: '匿名版', icon: 'icon_desktop_2ch', app: 40 },
  dating: { title: '约约', icon: 'icon_desktop_tinder', app: 6 },
  search: { title: '搜索结果', icon: 'icon_desktop_egosearch', app: 45 },
  secret: { title: '秘密.txt', icon: 'icon_desktop_text', app: 9 },
}
const tray: AppId[] = ['social', 'jine', 'status']
const appOrder = Object.keys(apps) as AppId[]
const defaults: WindowInfo[] = [{ id: 'status', hidden: false }, { id: 'camera', hidden: false }, { id: 'jine', hidden: false }]
const focus = (list: WindowInfo[], id: AppId) => list.at(-1)?.id === id && !list.at(-1)?.hidden ? list :
  [...list.filter(w => w.id !== id), { id, hidden: false }]
const clocks = ['noon', 'evening', 'night']

interface DesktopProps extends LoadProps { toTitle: () => void; shutdown: () => void }

export default function Desktop({ toTitle, shutdown, saves, onLoad }: DesktopProps) {
  const { g, send } = useGame()
  const { content: c, options, fullscreen } = useEnv()
  const [windows, setWindows] = useState<WindowInfo[]>(g.phase === 'login' ? [] : defaults)
  const [cameraReaction, setCameraReaction] = useState<'idle' | 'waiting' | 'angry'>('idle')
  const [cameraTarget, moveCamera] = useState<{ left: number; top: number }>()
  const [matchReady, showMatch] = useState(false)
  const [menu, setMenu] = useState(false)
  const [settings, config] = useState(false)
  const [dialog, ask] = useState<{ message: string; yes: () => void }>()
  const [pictureError, warn] = useState(false)
  const [silenced, hideTip] = useState('')
  const [hovered, hover] = useState<Group>()
  const [nudge, notify] = useState('')
  const startMenu = useRef<HTMLDivElement>(null)
  const [collected] = useState(loadEndings)
  const secret = c.endingOrder.every(id => collected.has(id))
  const medicines = medicineSheets(g)
  const titleFor = (id: AppId) => {
    if (id === 'diary') return c.text.Shortcut_nikki
    if (id.startsWith('notes')) return c.text['Shortcut_log' + id.at(-1)]
    const index = sheetIds.indexOf(id as typeof sheetIds[number])
    return index < 0 ? apps[id].title : c.tables.yakujo[5 * (index + 1)].BodyCn
  }
  const active = windows.findLast(w => !w.hidden)?.id
  const hasJine = g.phase === 'astra' || windows.some(w => w.id === 'jine' && !w.hidden)
  const initial = g.phase === 'login'
  const farewell = g.phase === 'farewell'
  const cameraEnabled = !initial && !farewell && g.phase !== 'ending' && g.phase !== 'astra' && g.phase !== 'shift'
  const ready = canAct(g)
  const incoming = g.phase === 'scene' && g.scene.startsWith('Event_Amecalling_') && g.pending.length > 0
  const overlay = settings || !!dialog || menu || active === 'calendar'
  const medicine = useMedicine(overlay)
  function confirm(message: string, yes: () => void) {
    setMenu(false)
    ask({ message, yes })
  }
  function load(slot: number, day?: number) {
    if (!saves[slot]) return onLoad(slot)
    const message = day ? c.text.Calender_Loadgame.replaceAll('{0}', String(day)) : c.text.Start_Alert_Newgame
    confirm('Data' + slot + '　' + message, () => onLoad(slot, day))
  }
  function open(id: AppId) {
    setMenu(false)
    if (groups.includes(id as Group)) hideTip(tip)
    if (id === 'secret' && secret) {
      try { rememberPictures(['auto_ending']) } catch { warn(true) }
    }
    setWindows(ws => focus(ws, id))
  }
  function hideWindow(id: AppId, mode: 'minimize' | 'close') {
    if (id === 'camera' && g.pats !== undefined) return
    if (id === 'camera') {
      if (mode === 'close') moveCamera(undefined)
      setCameraReaction('waiting')
    }
    if (mode === 'close') setWindows(ws => ws.filter(w => w.id !== id))
    else setWindows(ws => ws.map(w => w.id === id ? { id, hidden: true } : w))
  }
  function hideSecret() {
    if (secret || !cameraEnabled || !windows.some(w => w.id === 'camera' && !w.hidden)) return
    moveCamera({ left: 591, top: 228 })
    setWindows(ws => focus(ws, 'camera'))
  }
  const message = g.history.at(-1)
  const unread = !hasJine && message && hasUnread(g)
  const tip = g.pending.length ? '' : initial && !windows.some(w => w.id === 'login' && !w.hidden) ? 'tutorial_first' :
      ready && g.part === 2 ? 'tutorial_night' : ready && g.day === 2 && !g.log.length ? 'tooltip_day2' : ''
  const shownTip = nudge || (silenced !== tip ? tip : '')
  const advance = () => send({ type: 'advance' })
  // At 5x a cold image request can outlast the entire match scene.
  const waitingForMatch = g.phase === 'acting' && g.current === 'InternetDeai2' && !matchReady
  useTimer(waitingForMatch ? 6000 : null, () => showMatch(true))
  const duration = waitingForMatch || medicine.active || g.pats !== undefined || g.current.startsWith('Odekake') ? null :
    options.reduced ? 2100 : actionDuration(g.current)
  const autoDelay = incoming ? 1100 : g.pending.length ? (g.history.length ? 1120 : 2700) :
    g.phase === 'memory' ? 5200 : g.phase === 'acting' ? duration : g.phase === 'nextDay' ? 1800 :
      g.phase === 'scene' && !g.choices.length ? (g.resume === 'free' ? 480 : 3200) :
      ['beforeStream', 'goodnight'].includes(g.phase) ? 1400 : null
  useTimer(autoDelay == null ? null : autoDelay / options.speed, advance, g, overlay)
  useTimer(cameraEnabled && cameraReaction === 'waiting' ? 300 : null, () => {
    setWindows(ws => focus(ws, 'camera'))
    setCameraReaction('angry')
  })
  useTimer(cameraReaction === 'angry' ? 1800 : null, () => setCameraReaction('idle'))
  useTimer(g.phase === 'acting' && g.current === 'InternetPoketterF0Y3' ?
    (options.reduced ? 0 : 2200) / options.speed : null, () => setWindows(ws => focus(ws, 'search')), g.current, overlay)
  useTimer(nudge ? 2600 : null, () => notify(''), nudge)
  const timedText = g.phase === 'free' && (g.scene === 'YamiHi_SukiHi_4' || g.scene === 'Event_Suki10')
  useTimer(timedText && !overlay ? 6000 : null, () => send({ type: 'write' }), g.scene)
  const waiting = needyWaiting(g)
  useTimer(waiting && !overlay ? 60000 : null, () => send({ type: 'remind', lostFocus: false }), g.history.length)

  useEffect(() => {
    if (!incoming) return
    effect('LINE_Call')
    return () => stopEffect('LINE_Call')
  }, [incoming])
  useEffect(() => {
    if (!waiting || overlay) return
    let left = false
    const blur = () => { left = true }
    const focus = () => { if (left) send({ type: 'remind', lostFocus: true }) }
    window.addEventListener('blur', blur)
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener('blur', blur)
      window.removeEventListener('focus', focus)
    }
  }, [waiting, overlay, send])

  useEffect(() => {
    if (message && !message.fromMe) effect(hasJine ? 'jine_recieve' : 'Notification')
  }, [message])
  useEffect(() => {
    if (g.phase !== 'acting') return
    const clip = g.current.startsWith('Odekake') ? 'Odekake_zazaza' : actionSounds[c.commands[g.current]?.ParentAct]
    if (!clip) return
    const timer = window.setTimeout(() => effect(clip), clip === 'zugyaaaann' && !options.reduced ? 2200 / options.speed : 0)
    return () => { clearTimeout(timer); stopEffect(clip) }
  }, [g.phase, g.current, c, options.speed, options.reduced])
  useEffect(() => {
    if (hasJine && g.readCount !== g.history.length) send({ type: 'seen' })
  }, [hasJine, g.history.length, g.readCount, send])
  useEffect(() => {
    if (g.phase !== 'scene') return
    setWindows(ws => {
      const front = g.resume === 'free' && !ws.some(w => w.id === 'jine' && !w.hidden) ? ws : focus(ws, 'jine')
      return g.scene === 'Scenario_Yachin' ? focus(focus(front, 'pet'), 'mail') : front
    })
    if (g.scene === 'Scenario_Yachin') effect('Mail')
  }, [g.phase, g.scene, g.resume])
  useEffect(() => {
    const phase = g.phase
    if (phase !== 'acting') showMatch(false)
    if (phase === 'farewell') setWindows([])
    if (phase === 'letter') setWindows(ws => focus(ws, 'jine'))
    if (phase === 'intro' || phase === 'morning') setWindows(defaults)
    if (phase === 'afterStream') setWindows(defaults)
    if (phase === 'acting') {
      const app = g.current === 'InternetDeai2' ? 'dating' :
        g.current.startsWith('Internet2ch') ? 'forum' : undefined
      setWindows(ws => {
        const main = focus(ws.filter(w => !actions.includes(w.id) && w.id !== 'pet' && w.id !== 'mail'), 'camera')
        return app ? focus(main, app) : main
      })
    }
    if (phase === 'result') effect('result_start')
    if (phase === 'nextDay') effect('day_start')
    if ((phase === 'free' && !g.current) || phase === 'transform' || phase === 'live') {
      setWindows(ws => ws.filter(w => !actions.includes(w.id)))
    }
    setMenu(false)
    notify('')
  }, [g.phase])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (g.phase === 'astra' || g.phase === 'shift' || g.phase === 'ending') return
      if (e.key === 'Escape') {
        if (settings) config(false)
        else if (dialog) ask(undefined)
        else if (menu) setMenu(false)
        else if (['live', 'transform', 'result', 'acting', 'nextDay'].includes(g.phase) && active !== 'calendar') return
        else if (shownTip) { hideTip(tip); notify('') }
        else if (active) hideWindow(active, 'minimize')
        return
      }
      if (overlay || (e.target as HTMLElement).closest('input,select,button,textarea')) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (g.phase === 'result') send({ type: 'proceed' })
        else if (autoDelay !== null || medicine.active) advance()
        else if (initial) open('login')
      }
    }
    const outside = (e: PointerEvent) => {
      if (!startMenu.current?.contains(e.target as Node)) setMenu(false)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', outside)
    }
  })

  function display(id: AppId): ReactNode {
    switch (id) {
      case 'album': return <Album />
      case 'diary': return <div className="secret-text">{c.text['Event_Diary00' + g.diary]}</div>
      case 'notes1': case 'notes2': case 'notes3': case 'notes4':
        return <div className="secret-text">{c.text['Event_Psyche_Nikki_' + id.at(-1)]}</div>
      case 'secret': return <div className="secret-text">{secret && c.text.System_secret_Contents}
        {pictureError && <div role="alert">浏览器未能保存图片收集记录</div>}
      </div>
      case 'search': return <SearchResults />
      case 'dating': return <Dating ready={matchReady} onReady={() => showMatch(true)} />
      case 'forum': return <Forum />
      case 'meds': case 'puron': case 'hipron': case 'happa': case 'psyche':
        return <Medicine index={sheetIds.indexOf(id)} />
      case 'login': return <Login />
      case 'jine': return <Jine visible={hasJine} login={() => open('login')} />
      case 'camera': return <Webcam angry={cameraReaction === 'angry'} medicineFrame={medicine.frame} />
      case 'status': return <Status />
      case 'social': return <Social />
      case 'pet': return <button className="postpet" aria-label="查看邮件" onClick={() => open('mail')}>
        <img src={ui('icon_window_mail')} alt="" /></button>
      case 'mail': return <div className="rent-mail">
        <div><img src={ui('icon_window_mail')} alt="" />{c.text.Event_Aim_Rent_System001}</div>
        <p>{c.text.Event_Aim_Rent_Mail001}</p>
        <button className="retro" onClick={() => hideWindow('mail', 'close')}>{c.text.Dialog_OK}</button>
      </div>
      case 'calendar': return <LoadData saves={saves} onLoad={load} />
      default: return <Actions group={id} open={open} />
    }
  }
  function renderWindow(id: AppId) {
    // Changing focus must not reparent a window while its title bar holds pointer capture.
    const z = windows.findIndex(w => w.id === id)
    if (z < 0) return null
    const { hidden } = windows[z]
    const locked = id === 'camera' && g.pats !== undefined
    const info = apps[id]
    const app = c.tables.Apps.find(a => a.appType === info.app)
    const middle = ['jine', 'social', 'mail', 'secret', 'search', 'diary', ...journalIds].includes(id)
    const sheet = sheetIds.indexOf(id as typeof sheetIds[number])
    const width = app?.FirstWidth ?? (sheet >= 0 ? 812 : 560)
    const height = app?.FirstHeight ?? (sheet >= 0 ? 400 : 476)
    const x = sheet >= 0 ? 190 + sheet * 85 : app && (middle ? Math.round(718 + app.FirstPosX - width / 2) : app.FirstPosX)
    const y = sheet >= 0 ? 126 + sheet * 105 : app && (middle ? Math.round(520 - app.FirstPosY - height / 2) :
      Math.min(1032 - height, 1080 - app.FirstPosY))
    return <Panel key={id} title={titleFor(id)} icon={info.icon} className={'app app-' + id}
      width={width} height={height} x={x} y={y} active={active === id} z={z + 1} hidden={hidden}
      moveTo={id === 'camera' ? cameraTarget : undefined}
      onFocus={() => open(id)} onClose={locked ? undefined : () => hideWindow(id, 'close')}
      onMinimize={locked ? undefined : () => hideWindow(id, 'minimize')}>
      {display(id)}
    </Panel>
  }
  function shortcut(group: Group) {
    const [title, icon, y] = shortcuts[group]
    const login = initial && group === 'stream'
    const ids = actionIds(group, g, c)
    const enable = login || (group === 'stream' ? canBroadcast(g) : ready && (group !== 'meds' || medicines.length > 0))
    const hasIdea = group !== 'stream' && ids.some(id => learn(g, c, c.commands[id].ParentAct).length > 0)
    const notice = group === 'stream' && !enable ?
      (g.day < (g.returnDay ?? 0) ? c.tips.tooltip_kyuusi : c.text.System_CollectNeta) :
      group === 'meds' && !enable ? c.tips.Tooltip_Angel : ''
    const showHint = ready && hovered === group && (hasIdea || notice)
    return <Fragment key={group}>
      <button className={'shortcut' + (enable ? '' : ' locked')} aria-disabled={!enable} aria-label={login ? '登录直播账号' : title}
        onPointerEnter={() => hover(group)} onPointerLeave={() => hover(undefined)}
        onFocus={() => hover(group)} onBlur={() => hover(undefined)}
        style={{ top: y - 50 }} onClick={() => {
          hover(undefined)
          if (login && g.pending.length) { open('jine'); advance() }
          else if (login) open('login')
          else if (enable && group === 'stream' && g.events.includes('ChipGet_Imbouron_6')) send({ type: 'finalBroadcast' })
          else if (enable && group === 'meds') {
            hideTip(tip)
            setWindows(ws => sheetIds.slice(0, medicines.length).reduce(focus, ws))
          } else if (enable) open(group)
          else if (initial) notify('Day1_LetsLogin')
          else if (g.choices.length || g.phase === 'stamp' || g.pending.length) open('jine')
        }}>
        <img src={ui('icon_desktop_' + icon)} alt="" />
        <span>{title}</span>
        {(login && !g.pending.length || ready && (hasIdea || group === 'stream' && enable)) &&
          <img src={ui('Badge')} className="badge" alt="" />}
      </button>
      {showHint && <IdeaBalloon anchor={{ x: 104, y: y - 17 }} text={notice} />}
    </Fragment>
  }
  function journal(id: typeof journalIds[number] | 'diary', [x, y]: number[]) {
    return <button key={id} className="shortcut journal" onClick={() => open(id)}
      style={{ left: x - 100, top: y - 50 }}>
      <img src={ui('icon_desktop_text')} alt="" /><span>{titleFor(id)}</span>
    </button>
  }
  const midnight = g.phase === 'shift' && (g.shift?.step === 'offer' || g.shift?.step === 'ready')
  const wallpaper = midnight ? 'night' : clocks[g.part]
  return <div className="desktop">
    {g.phase === 'live' && g.ending === 'Ending_Ideon' ? <IdeonSky /> :
      ['left', 'right'].map(side => <div key={side} className={'side ' + side}
        style={{ backgroundImage: 'url(' + ui('bg_side_bar_' + wallpaper + '2') + ')' }} />)}
    {g.phase === 'astra' && <AstraDesktop />}
    {g.phase === 'shift' && g.shift && <ShiftDesktop shift={g.shift} />}
    {medicine.layer}
    {g.phase !== 'astra' && g.phase !== 'shift' && g.ending !== astraEnding.Id && g.ending !== shiftEnding.Id && <div className="workspace" inert={g.phase === 'ending'}>
      {!farewell && groups.map(shortcut)}
      {g.slot !== 0 && !farewell && <>
        {journalIds.slice(0, g.journalCount ?? 0).map((id, i) => journal(id, journalPositions[i]))}
        {g.day >= 24 && !!g.diary && journal('diary', [105, 833])}
      </>}
      <button className="shortcut secret" aria-label={c.text.System_secret} disabled={!secret}
        onPointerEnter={hideSecret} onClick={() => open('secret')}>
        <img src={ui('icon_desktop_text')} alt="" /><span>{c.text.System_secret}</span>
      </button>
      {g.slot !== 0 && g.day >= 3 && g.day <= 10 && <button className="goal" onClick={() => open('mail')}>
        <span>DAY 10</span>{c.text.Sticky_aim10}
        <b>{g.stats.followers >= 10000 ? '✓' : g.stats.followers.toLocaleString('en-US') + ' / 10,000'}</b>
      </button>}
      {appOrder.map(renderWindow)}
      {shownTip && c.tips[shownTip] && <button className="tutorial" onClick={() => { hideTip(tip); notify('') }}>
        <div>{c.tips[shownTip]}</div><img src={ui('pien_tutorial')} alt="" />
      </button>}
      {unread && <button className="notification" onClick={() => open('jine')}>
        {g.history.slice(g.readCount).filter(m => !m.fromMe).slice(-2).map((m, i) => <span key={i}>
          <img src={ui('icon_taskbar_jine')} alt="JINE" /><span>{m.text ?? c.lines[m.id]?.BodyCn}</span>
        </span>)}
      </button>}
      <footer className="taskbar">
        <div className="launcher" ref={startMenu}>
          <button className="start" onClick={() => setMenu(!menu)} aria-expanded={menu}>开始</button>
          {menu && <nav className="start-menu">
            <div>Windose 20</div>
            {g.slot !== 0 && <button onClick={() => load(g.slot)}><img src={ui('icon_ame')} alt="" />{c.text.Start_Menu_Newgame01}</button>}
            <button onClick={() => open('calendar')}><img src={ui('icon_watch_noon')} alt="" />{c.text.Start_Menu_Continue}</button>
            <button onClick={() => open('album')}><img src={ui('icon_picture')} alt="" />{c.text.Start_Menu_MyPicture}</button>
            {!initial && !farewell && <button onClick={() => open('camera')}><img src={ui('icon_ame')} alt="" />webcam</button>}
            {g.slot !== 0 && g.day >= 3 && <button onClick={() => open('mail')}><img src={ui('icon_window_mail')} alt="" />电子邮件</button>}
            <button onClick={() => { config(true); setMenu(false) }}><img src={ui('icon_gear')} alt="" />控制面板</button>
            <button onClick={fullscreen}><img src={ui('button_maximize')} alt="" />切换全屏</button>
            <button onClick={() => confirm(c.text.System_Reboot, toTitle)}><img src={ui('icon_game')} alt="" />{c.text.Start_Menu_Restart}</button>
            <button onClick={() => confirm(c.text.Start_Alert_ShutDown, shutdown)}><img src={ui('icon_watch_night')} alt="" />{c.text.Start_Menu_Shutdown}</button>
          </nav>}
        </div>
        <div className="tray">{tray.filter(id => !farewell || id !== 'status').map(id => <button key={id} aria-label={'打开' + apps[id].title} onClick={() => open(id)}>
          <img src={ui(apps[id].icon)} alt="" />{id === 'jine' && unread && <i />}</button>)}</div>
        <div className="tasks">{windows.map(({ id }) => <button key={id} className={active === id ? 'front' : ''}
          onClick={() => active === id ? hideWindow(id, 'minimize') : open(id)}>
          <img src={ui(apps[id].icon)} alt="" /><span>{titleFor(id)}</span>
        </button>)}</div>
        <button className="date" aria-label={'第' + g.day + '天 ' + times[g.part]} onClick={() => open('calendar')}>
          <img src={ui('icon_watch_' + clocks[g.part])} alt="" />第{g.day}天</button>
      </footer>
      {incoming && <Panel title={c.text.Window_Calling} width={280} height={400} x={280} y={400} z={90}>
        <button className="incoming" aria-label="查看来电" onClick={advance}><img src={ui('bg_line_call')} alt="" /></button>
      </Panel>}
      {g.phase === 'result' && <Result />}
      {g.phase === 'acting' && g.current.startsWith('Odekake') && <Journey />}
      {g.phase === 'acting' && g.current.startsWith('Sleep') && !options.reduced &&
        <button className="sleep-fade" aria-label="跳过睡觉动画" style={{ animationDuration: 4400 / options.speed + 'ms' }} onClick={advance} />}
      {g.phase === 'transform' && <Transform />}
      {g.phase === 'live' && (g.current === 'Ending_Meta_haishin' ? <MetaStream /> : <Live />)}
      <SpecialScene close={toTitle} />
      {settings && <Settings close={() => config(false)} />}
      {dialog && <Confirm message={dialog.message} yes={dialog.yes} no={() => ask(undefined)} />}
    </div>}
    {g.phase === 'nextDay' && <button className="next-day" onClick={advance}>
      <span>DAY {g.day}</span><b>▶</b><span>DAY {g.day + 1}</span></button>}
    {g.phase === 'ending' && <Finale close={toTitle} />}
    {((g.day === 28 && g.events.includes('Scenario_horror_day4_day_hakkyoed')) ||
      (g.day === 29 && g.phase === 'scene' && g.scene.startsWith('Scenario_horror_day5'))) && <Rain />}
  </div>
}

