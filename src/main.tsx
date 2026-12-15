import { useEffect, useLayoutEffect, useReducer, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { loadContent, ui, type Content } from './content'
import { Env, Gameplay } from './context'
import { newGame, transition, type Game, type GameEvent } from './engine/game'
import { broadcastMusic, initialPlayback, mainLoopMusic, openingSpeed } from './engine/broadcast'
import { astraEnding } from './engine/astra'
import { shiftEnding } from './engine/shift'
import { bankFor, checkpoint, loadEndings, loadSaves, rememberEnding, rewind, storeSlot, type SaveBanks } from './engine/save'
import { albumImages, rememberPictures } from './engine/album'
import { configure, effect, music, readOptions, type Options } from './sound'
import Boot from './Boot'
import Desktop from './Desktop'
import './styles/base.css'
import './styles/desktop.css'
import './styles/live.css'

interface State { game: Game | null; banks: SaveBanks; returning: boolean; run: number; reward?: boolean; off?: boolean }
type Action = GameEvent | { type: 'title'; off?: boolean } | { type: 'rewind'; slot: number; day: number } | { type: 'start'; game: Game; fresh: boolean }

function App({ content, banks, storageIssue }: { content: Content; banks: SaveBanks; storageIssue: boolean }) {
  const [options, update] = useState(readOptions)
  const mode = bankFor(options.astraEnabled)
  function reduce(s: State, e: Action): State {
    if (e.type === 'title') return { ...s, game: null, returning: true, off: e.off,
      reward: s.game?.phase === 'ending' && s.game.ending !== 'Ending_Jisatu' }
    const slots = s.banks[mode]
    if (e.type === 'rewind') {
      const save = rewind(slots[e.slot], e.day)
      return { ...s, game: save.latest, banks: { ...s.banks, [mode]: { ...slots, [e.slot]: save } }, run: s.run + 1 }
    }
    let game = e.type === 'start' ? e.game : s.game && transition(s.game, e, content)
    if (!game || game === s.game) return s
    if (game.phase === 'live' && !game.playback && game.current !== 'Ending_Meta_haishin') {
      const speed = openingSpeed(game.current, options.liveSpeed)
      game = { ...game, playback: { ...initialPlayback, speed } }
    }
    const previous = e.type === 'start' && e.fresh ? undefined : slots[game.slot]
    const updated = { ...slots, [game.slot]: checkpoint(previous, game) }
    return { ...s, game, run: e.type === 'start' ? s.run + 1 : s.run, banks: { ...s.banks, [mode]: updated } }
  }

  const [state, dispatch] = useReducer(reduce, { game: null, banks, returning: false, run: 0 })
  const saves = state.banks[mode]
  const [error, fail] = useState(storageIssue ? '浏览器存储不可用，暂时无法读写进度' : '')
  const fit = () => Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
  const [available, resize] = useState(fit)
  const [full, setFull] = useState(!!document.fullscreenElement)
  const scale = full ? available : Math.min(available, options.resolution === 'equal' ? .5 : 1)
  const g = state.game

  useEffect(() => {
    const handler = () => resize(fit())
    const onFullscreen = () => setFull(!!document.fullscreenElement)
    const click = (e: PointerEvent) => {
      if ((e.target as Element).closest('button:not(:disabled)')) effect('Click')
    }
    window.addEventListener('resize', handler)
    document.addEventListener('fullscreenchange', onFullscreen)
    window.addEventListener('pointerdown', click)
    return () => {
      window.removeEventListener('resize', handler)
      document.removeEventListener('fullscreenchange', onFullscreen)
      window.removeEventListener('pointerdown', click)
    }
  }, [])

  useLayoutEffect(() => {
    if (g && !storageIssue) {
      void storeSlot(saves[g.slot]).catch(() => fail('自动存档失败，请检查浏览器存储空间'))
    }
  }, [g, saves, storageIssue])

  useEffect(() => {
    if (g?.phase === 'ending' || g?.phase === 'farewell') {
      try { rememberEnding(g.ending) } catch { fail('浏览器未允许保存结局记录') }
    }
  }, [g?.phase, g?.ending])

  useEffect(() => {
    if (!g || storageIssue) return
    try { rememberPictures(albumImages(g, content)) }
    catch { fail('浏览器未能保存图片收集记录') }
  }, [content, storageIssue, g?.slot, g?.history, g?.feed, g?.phase, g?.ending])

  useEffect(() => {
    if (!g || g.phase === 'login') music('')
    else if (g.phase === 'intro' || g.phase === 'beforeStream') music('mainloop_normal')
    else if (g.phase === 'transform' && g.current !== 'Yamihaishin_5') {
      const immediate = g.current === 'Ending_Meta_haishin' || g.current === 'haishin_horror_day4'
      const timer = window.setTimeout(() => music('bank', false), immediate ? 0 : 350)
      return () => clearTimeout(timer)
    } else if (g.phase === 'astra') music(g.astra === 'verify' ? 'event_kincho' : g.astra === 'human' ? 'event_emo' : 'event_happy')
    else if (g.phase === 'shift') music(g.shift?.step === 'warning' || g.shift?.step === 'overtime'
      ? 'event_kincho' : ['offer', 'ready', 'breakfast'].includes(g.shift!.step) ? 'event_emo' : 'event_happy')
    else if (g.phase === 'years') music('')
    else if ((g.phase === 'lastPosts' || g.phase === 'closedFeed') && ['Ending_Bad', 'Ending_Healthy'].includes(g.ending))
      music(content.events[g.ending].music ?? '')
    else if (g.phase === 'lastPosts' || g.phase === 'closedFeed')
      music(g.ending === 'Ending_Jine' ? '' : g.events.includes('Ending_Normal/success') ?
        (g.phase === 'lastPosts' ? 'ending_kenjo' : 'endng_normal') : 'event_kincho')
    else if (g.phase === 'headlines') music(g.ending === 'Ending_Grand' ? 'ending_grand' : 'endng_normal')
    else if (g.phase === 'live' || (g.phase === 'result' && content.streams[g.current])) {
      const { track, loop } = broadcastMusic(g, content)
      music(track, loop)
    } else if (g.phase === 'ending' && g.ending === 'Ending_NetShut') music('InternetOverdose8bit')
    else if (g.phase === 'ending' && g.ending === 'Ending_Kyouso') music('event_emo')
    else if (g.phase === 'ending' && g.ending === 'Ending_Yami') music('ending_dead')
    else if (g.phase === 'ending' && ['Ending_Healthy', 'Ending_Yarisute', 'Ending_Jikka', 'Ending_Mibare', 'Ending_Av'].includes(g.ending))
      music('ending_kenjo')
    else if (['ending', 'farewell', 'omen', 'privateFeed'].includes(g.phase)) music('')
    else if (g.phase === 'scene' && content.events[g.scene]?.music) music(content.events[g.scene].music!)
    else if (g.phase === 'interlude' && g.day === 28) music(g.scene.endsWith('_Afterhaisin') ? '' : 'horrornoise_B')
    else if (g.phase === 'acting' && g.current.startsWith('Odekake'))
      music(g.current === 'OdekakeZikka' ? content.events.Action_OdekakeZikka.music ?? '' : '')
    else {
      const returning = g.phase === 'result' && g.current.startsWith('Odekake')
      music(mainLoopMusic(g.day, g.stats.followers, returning))
    }
  }, [content, g?.phase, g?.scene, g?.ending, g?.current, g?.day, g?.stats.followers, g?.before.followers, g?.astra, g?.shift?.step])

  function fullscreen() {
    const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    void action.catch(() => fail('浏览器没有允许全屏'))
  }
  function send(event: GameEvent) {
    if (event.type === 'command' && event.id === 'OkusuriPsyche') {
      dispatch({ ...event, movie: 1 + Math.floor(Math.random() * 32) })
    } else if (event.type === 'advance' && g?.scene === 'Ending_Happy' && !g.pending.length) {
      const offlineRepeat = !navigator.onLine && loadEndings().has('Ending_Happy')
      dispatch({ ...event, offlineRepeat })
    } else if (event.type === 'proceed' && g?.stats.dark === 100) {
      const original = loadEndings()
      original.delete(astraEnding.Id)
      original.delete(shiftEnding.Id)
      const rare = Math.floor(Math.random() * 100) === 66 ||
        (original.size >= 16 && Math.floor(Math.random() * 20) === 6)
      dispatch({ ...event, rare })
    } else dispatch(event)
  }
  const env = {
    content, scale, options, fullscreen, configure(o: Options) { update(o); configure(o) },
  }
  const style = {
    transform: 'translate(-50%, -50%) scale(' + scale + ')',
    '--cursor': 'url("' + ui('cursor') + '") 8 1',
    '--hand': 'url("' + ui('cursor_hand') + '") 8 2',
  } as CSSProperties
  return <Env.Provider value={env}>
    <main className={'stage' + (options.reduced ? ' reduced' : '')} style={style}>
      {g ? <Gameplay.Provider value={{ g, send }}>
        <Desktop key={state.run} saves={saves} toTitle={() => dispatch({ type: 'title' })}
          shutdown={() => dispatch({ type: 'title', off: true })}
          onLoad={(slot, day) => day ? dispatch({ type: 'rewind', slot, day }) :
            dispatch({ type: 'start', game: newGame(slot, options.astraEnabled), fresh: true })} />
      </Gameplay.Provider> : <Boot off={state.off} returning={state.returning} reward={state.reward} saves={saves}
        start={(game, fresh) => dispatch({ type: 'start', game, fresh })} />}
      {error && <button className="storage-warning" onClick={() => fail('')}>{error} ×</button>}
    </main>
  </Env.Provider>
}

const root = createRoot(document.getElementById('root')!)
root.render(<div className="loading">Windose 20</div>)

async function initialize() {
  try {
    const [content, saves] = await Promise.all([loadContent(), loadSaves().catch(() => null)])
    document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href = ui('icon_game')
    root.render(<App content={content} banks={saves ?? { original: {}, extra: {} }} storageIssue={saves === null} />)
  } catch (error) {
    root.render(<div className="loading">
      <div className="missing">
        <h1>需要本地游戏资源</h1>
        <p>{error instanceof Error ? error.message : '读取失败'}</p>
        <p>请在项目目录执行本地导入命令，然后重新载入。</p>
        <code>npm run import:local</code>
        <button onClick={() => location.reload()}>重新载入</button>
      </div>
    </div>)
  }
}
void initialize()

