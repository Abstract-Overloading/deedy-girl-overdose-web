import { useEffect, useRef, useState } from 'react'
import { useEnv, useGame, useTimer } from './context'
import { ui, validText } from './content'
import { Panel } from './windows'
import { Camera, Sprite } from './Character'
import { Forum } from './Network'
import { Picture, PostCards } from './Social'
import { effect } from './sound'

export function EndingFeed({ scene, proceed }: { scene: 'Grand' | 'NetShut'; proceed: () => void }) {
  const { content: c, options } = useEnv()
  const [paused, pause] = useState(false)
  const offline = scene === 'NetShut'
  const duration = offline ? 120000 : 106000
  const feed = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = feed.current
    if (options.reduced || paused || !el) return
    const start = performance.now()
    let frame: number
    function step(now: number) {
      if (!el) return
      const progress = Math.min(1, (now - start) * options.speed / duration)
      el.scrollTop = (el.scrollHeight - el.clientHeight) * progress
      if (progress < 1) frame = requestAnimationFrame(step)
      else proceed()
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [options.reduced, options.speed, paused, duration])
  return <div className={'modal headlines ' + (offline ? 'net-shut' : 'grand')}>
    <Panel title={c.text.window_sosite} width={806} height={1080} y={0}>
      <div className="outcome" ref={feed} onWheel={() => pause(true)} onPointerDown={() => pause(true)}>
        {c.threads[scene].map(({ post, replies }) => <div key={post} data-thread={post}>
          <PostCards posts={[post]} />
          {replies.map((id, index) => {
            const row = c.commentsByPost[id]
            const icon = validText(row.IconId) ? row.IconId : 'icon_kusoripu' + (10 + index % 21)
            return <div className="reply-post" key={id} data-reply={id}>
              <img src={ui(icon)} alt="" />
              <div>
                {validText(row.UserId) && <strong>{row.UserId}</strong>}
                {row.BodyCn}
                <Picture id={row.ImageId} />
              </div>
            </div>
          })}
        </div>)}
      </div>
    </Panel>
    <button className="retro" onClick={proceed}>{offline ? '继续' : '开始直播'} ▶</button>
  </div>
}

const pages = [
  [81, 'waiting', '直播'], [78, '2ch', '匿名版'], [83, 'hutaba', '三叶频道'],
  [84, 'nico', '视频网站'], [85, 'news', '新闻'], [86, 'Insta', '相册'], [87, 'wiki', '百科'],
] as const

function PageBody({ name }: { name: typeof pages[number][1] }) {
  const { content: c } = useEnv()
  const { send } = useGame()
  const picture = (id: string) => <img src={'/local/pictures/' + id + '.png'} alt="" />
  const text = (n: number) => c.text['Ideon_' + name + '_res' + n]
  const responses = Array.from({ length: 10 }, (_, i) => text(i + 1))
  if (name === '2ch') return <Forum readOnly thread="Ideon" />
  if (name === 'waiting') return <div className="broadcast ideon-wait">
    <div className="video"><Camera bg="bg_stream_shield_gold"><Sprite name="stream_cho_akaruku" /></Camera></div>
    <div className="video-title">{c.talks.Ideon_000}</div>
    <div className="video-detail">100000000 {c.text.Haisin_Watching_Number}</div>
    <div className="comments">{responses.map((_, i) => <div className="comment" key={i}>
      <img src={ui('icon_kusoripu' + (10 + i))} alt="" />{c.text['Ending_Ideon_taikii00' + i]}
    </div>)}</div>
    <button className="retro" onClick={() => send({ type: 'advance' })}>开始直播 ▶</button>
  </div>
  if (name === 'wiki') return <div className="news-body wiki">
    <h2>{text(0)}</h2>{picture('wikipedia')}
    {responses.slice(0, 3).map((row, i) => <p key={i}>{row}</p>)}
  </div>
  if (name === 'Insta') return <div className="news-body insta">
    {picture('insta')}
    <div><strong><img src={ui('icon_cho')} alt="" />{c.text.Account_Omote}</strong>
      <p>{text(0)}</p>{responses.map((row, i) => <p key={i}>♡　{row}</p>)}</div>
  </div>
  if (name === 'news') return <div className="news-body newspaper">
    <h2>{text(1)}</h2>{picture('news')}
    {responses.slice(1, 4).map((row, i) => <p key={i}>{row}</p>)}
  </div>
  if (name === 'nico') return <div className="news-body ranking">
    {responses.slice(0, 5).map((row, i) => <div key={i}>
      <b>{i + 1}</b>
      {i === 0 ? picture('seinarukana') :
        <Camera bg="bg_stream_gold"><Sprite name={i === 1 ? 'stream_cho_anken_juice3' : 'stream_cho_akaruku'} /></Camera>}
      <p>{row}</p>
    </div>)}
  </div>
  return <div className="news-body hutaba">{responses.map((row, i) => <div key={i}>
    {(i === 0 || i === 6) && picture(i === 0 ? 'futaba' : 'futaba2')}
    <b>{text(0)}　No.{i + 1}</b><p>{row}</p>
  </div>)}</div>
}

function Ideon() {
  const { content: c, options } = useEnv()
  const { g, send } = useGame()
  const [order, arrange] = useState<number[]>([])
  const [shown, show] = useState(false)
  const [count, display] = useState(options.reduced ? 4 : 1)
  const [paused, pause] = useState(false)
  const news = g.feed.filter(p => p.id.startsWith('Ending_ideon_')).map(p => p.id).reverse()
  const comments = c.tables.KRep.filter(row => row.ParentID === 'Ideon')
  const reveal = () => {
    show(true)
    arrange(pages.map(([id]) => id))
    effect('kari')
  }
  useTimer(shown || count >= news.length ? null : 2000 / options.speed, () => display(n => n + 1), count)
  useTimer(shown || paused || options.reduced || count < news.length ? null : 14000 / options.speed, reveal)
  function front(id: number) {
    arrange(all => all.at(-1) === id ? all : [...all.filter(key => key !== id), id])
  }
  return <div className="modal headlines ideon">
    {!shown && <Panel title="Poketter" width={768} height={904} y={24}>
      <div className="outcome" onWheel={() => pause(true)} onPointerDown={() => pause(true)}>
        <PostCards posts={news.slice(0, count)} order="oldest-first" />
        {count === news.length && comments.map((row, i) => <div key={row.Id} className="reply-post">
          <img src={ui('icon_kusoripu' + (10 + i))} alt="" />{row.BodyCn}
        </div>)}
      </div>
    </Panel>}
    {shown && pages.map(([id, name, title]) => {
      const z = order.indexOf(id)
      if (z < 0) return null
      const app = c.tables.Apps.find(a => a.appType === id)!
      return <Panel key={id} className={'press-' + name} title={title} width={app.FirstWidth} height={app.FirstHeight}
        x={app.FirstPosX} y={Math.min(1080 - app.FirstPosY, 1028 - app.FirstHeight)}
        active={order.at(-1) === id} z={z + 1} onFocus={() => front(id)}
        onClose={id === 81 ? undefined : () => arrange(all => all.filter(key => key !== id))}>
        <PageBody name={name} />
      </Panel>
    })}
    <div className="headline-controls">
      {shown && pages.filter(([id]) => order.includes(id)).map(([id, , title]) => <button key={id}
        aria-pressed={order.at(-1) === id} onClick={() => front(id)}>{title}</button>)}
      <button className="retro" onClick={() => shown ? send({ type: 'advance' }) : reveal()}>
        {shown ? '开始直播' : '继续'} ▶</button>
    </div>
  </div>
}

export function Headlines() {
  const { g, send } = useGame()
  return g.ending === 'Ending_Grand' ? <EndingFeed scene="Grand" proceed={() => send({ type: 'advance' })} /> : <Ideon />
}

export function IdeonSky() {
  const { g } = useGame()
  const { content: c, options } = useEnv()
  const [tick, next] = useState(0)
  useTimer(options.reduced ? null : 180, () => next(n => n + 1), tick)
  const stream = c.streams[g.current]
  const pos = g.playback?.pos ?? 0
  const invoke = stream.cues.findIndex(cue => cue.id === 'Ideon_020')
  const light = Math.min(8, Math.floor(8 * pos / invoke))
  return <>
    <div className="side left cosmos">
      <img src={ui('ide_space_l')} alt="" />
      <img className="planet" src={ui('ide_earth_00' + tick % 5)} alt="" />
      <img className="shine" src={ui('ide_earth_shine')} alt="" />
      <img className="twinkle" src={ui('ide_star_twinkle_00' + tick % 7)} alt="" />
      <img src={ui('ide_light_00' + light)} alt="" />
    </div>
    <div className="side right cosmos">
      <img className="sky" src={ui('ide_space_r')} alt="" />
      <img className="moon" src={ui('ide_moon')} alt="" />
      <img src={ui('ide_light_00' + light)} alt="" />
    </div>
  </>
}

export function IdeonAfter({ finish }: { finish: () => void }) {
  const { options } = useEnv()
  const [visible, show] = useState(options.reduced)
  useTimer(visible ? null : 4000 / options.speed, () => show(true))
  useTimer(visible ? 8000 / options.speed : null, finish)
  return <div className="workspace final-story ideon-after">
    {visible && <Panel title="webcam" width={716} height={508} x={173} y={60}>
      <Camera bg="bg_stream_no_chair">{null}</Camera>
    </Panel>}
    <button className="retro" onClick={finish}>继续 ▶</button>
  </div>
}

