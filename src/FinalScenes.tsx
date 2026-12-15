import { useEffect, useState } from 'react'
import { ui } from './content'
import { useEnv, useGame, useTimer } from './context'
import { Panel, Modal } from './windows'
import { PostCards } from './Social'
import { Camera, Sprite } from './Character'
import { Forum, SearchResults } from './Network'
import { EndingFeed, Headlines, IdeonAfter } from './Headlines'
import { EndingScreen } from './Endings'
import { effect } from './sound'
import { lastPostIds } from './engine/game'
import { lastPostEndings } from './engine/events'
import { AstraReceipt } from './Astra'
import { astraEnding } from './engine/astra'
import './styles/scenes.css'

function Memory() {
  const { g, send } = useGame()
  const { content: c } = useEnv()
  const record = c.completed[g.day]
  const stream = c.streams[g.current]
  const clip = stream?.cues.find(cue => cue.animation)?.animation?.split('___')[0]
  return <Modal>
    <Panel title={'DAY ' + g.day} width={1260} height={778}>
      <div className="memory">
        <div>
          <div className="memory-actions">{record.actions.map((key, i) =>
            <span key={i}>{c.commands[key].LabelCn}</span>)}</div>
          <Camera><Sprite name={clip || 'stream_cho_akaruku'} /></Camera>
          {stream && <p>{c.talks[stream.title] || c.commands[g.current].LabelCn}</p>}
        </div>
        <div className="outcome"><PostCards posts={g.actionPosts ?? []} /></div>
        <button className="retro" onClick={() => send({ type: 'advance' })}>
          DAY {record.nextDay ?? g.day + 1} ▶</button>
      </div>
    </Panel>
  </Modal>
}

function Interlude() {
  const { g, send } = useGame()
  const { content: c } = useEnv()
  const after = g.scene.endsWith('_Afterhaisin')
  const rank = 'Horror_Day2_' + (after ? 'After' : 'Before') + 'Haishin'
  const news = g.feed.filter(row => row.day === g.day && row.id.startsWith('Ending_KowaiInternet')).map(row => row.id).reverse()
  return <Modal>
    <div className="interlude" data-day={g.day}>
      {g.day === 25 && <>
        <Panel title={c.text.Window_Egosa} width={634} height={498} x={26} y={72}>
          <SearchResults story="horrorday1" />
        </Panel>
        <Panel title="Poketter" width={742} height={890} x={678} y={38}>
          <div className="outcome"><PostCards posts={news} /></div>
        </Panel>
      </>}
      {g.day === 26 && <>
        <Panel title="搜索结果" width={670} height={465} x={32} y={42}>
          <SearchResults story={after ? 'horrorday2Afterr' : 'horrorday2Before'} />
        </Panel>
        <Panel title="Poketter" width={670} height={410} x={32} y={516}>
          <div className="outcome"><PostCards posts={news} /></div>
        </Panel>
        <Panel title="匿名版" width={660} height={878} x={738} y={46}>
          <Forum readOnly thread={rank} />
        </Panel>
      </>}
      {g.day === 27 && ['first', 'second', 'third'].map((name, index) =>
        <Panel title="匿名版" key={name} width={470} height={762} x={8 + index * 475} y={55 + index * 54}>
          <Forum readOnly thread={'Horror_Day3_' + name} />
        </Panel>)}
      {g.day === 28 && !after && <Panel title="Poketter" width={744} height={888} y={34}>
        <div className="outcome"><PostCards posts={news} /></div>
      </Panel>}
      {g.day === 28 && after && <div className="poem">
        {c.text.Ending_KowaiInternet_Day4_Poem1}<b>{c.text.Ending_KowaiInternet_Day4_Poem2}</b>
      </div>}
      <button className="retro" onClick={() => send({ type: 'advance' })}>{after || g.day === 25 ? '继续' : '开始直播'} ▶</button>
    </div>
  </Modal>
}

function PrivateFeed() {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const step = g.privateStep ?? 'notice'
  const next = () => send({ type: 'advance' })
  const name = c.text.Ending_Happy_Follower1
  const icons = ['icon_ame_ura', 'icon_kusoripu_black', 'icon_kusoripu_yellow']
  useEffect(() => {
    if (step === 'notice') effect('Notification')
    if (step === 'request') effect('piporo')
    if (step === 'blocked') effect('Error')
  }, [step])
  useTimer(step === 'request' || step === 'blocked' ? 2200 / options.speed : null, next, step)
  return <Modal>
    <Panel title="Poketter" className="private-feed" width={1436} height={1032} x={0} y={0}>
      {step === 'notice' ? <>
        <div className="outcome">
          <PostCards posts={['Ending_Happy_Tweet001']} />
          {c.tables.KRep.filter(r => r.ParentID === g.ending).map((row, i) =>
            <div className="reply-post" key={row.Id}>
              <img src={ui('icon_kusoripu' + (10 + i))} alt="" />{row.BodyCn}
            </div>)}
        </div>
        <button className="notification" onClick={next}>
          <span><img src={ui('icon_taskbar_poketter')} alt="" />{c.text.Ending_Happy_System001}</span>
        </button>
      </> : <div className="private-page">
        <div className="post-title">
          <img src={ui(step === 'followers' ? 'icon_ame' : 'icon_ame_ura')} alt="" />
          {step === 'followers' ? c.text.Account_Ura_Name : name}
          <button className="retro" disabled={step !== 'profile'} onClick={next}>
            {step === 'followers' ? c.text.ZZZ_Ending_Happy_Follow : c.text.ZZZ_Ending_Happy_FollowRequest}
          </button>
        </div>
        {step === 'followers' ? <div className="follower-list">
          <h2>{c.text.Status_Follower}</h2>
          {[3, 2, 1].map(i => <button key={i} className="post-title" disabled={i !== 1} onClick={next}>
            <img src={ui(icons[i - 1])} alt="" />{c.text['Ending_Happy_Follower' + i]}
          </button>)}
        </div> : step === 'blocked' ? <div className="blocked" role="status">
          <h2>{c.text.Ending_Normal_System002}</h2>{c.text.Poketter_Blocked_Description}
        </div> : <div className="outcome" key="profile">
          {[1, 2, 3, 4, 5].map(i => <article key={i} style={{ animationDuration: 2200 / options.speed + 'ms',
            animationDelay: (i - 1) * 2200 / options.speed + 'ms' }}>
            <div className="post-title"><img src={ui('icon_ame_ura')} alt="" />{name}</div>
            <p>{c.text['Ending_Happy_UrauraTweet00' + i]}</p>
          </article>)}
        </div>}
      </div>}
    </Panel>
  </Modal>
}

function Years() {
  const { g, send } = useGame()
  const { options } = useEnv()
  const [tick, setTick] = useState(options.reduced ? 40 : 0)
  const next = () => send({ type: 'advance' })
  useEffect(() => { effect('renewal') }, [])
  useTimer(tick < 40 ? 100 / options.speed : null, () => setTick(t => t + 1), tick)
  useTimer(4400 / options.speed, next)
  const day = String(g.day).padStart(4, '0')
  const label = Array.from(day, (_, i) => tick >= (i + 1) * 10 ? '?' : (tick * 7 + i * i + g.day) % 10).join('')
  return <button className="next-day years" onClick={next} aria-label="跳过时间流逝">
    <span>{tick < 4 ? 'DAY ' + g.day : label}</span>
  </button>
}

function LastPosts() {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const pre = g.phase === 'beforeLastStream'
  const leave = g.ending === 'Ending_Jine'
  const healthy = g.ending === 'Ending_Healthy'
  const success = g.events.includes('Ending_Normal/success')
  const ids = lastPostIds(g, c)
  const count = g.shownPosts ?? 1
  const [reading, pause] = useState(false)
  const [skipped, skip] = useState(false)
  const complete = count >= ids.length
  const next = () => send({ type: 'advance' })
  const gap = pre || success || healthy ? 4400 : 2200
  const hold = pre ? 13200 : g.ending === 'Ending_Bad' ? 11000 : healthy ? 8800 : success ? 6600 : leave ? 4400 : 2200
  const wait = complete ? hold : gap
  useTimer(reading ? null : wait / options.speed, () => complete ? next() : send({ type: 'revealPost' }), count)
  return <Modal>
    <Panel title="Poketter" className="private-feed last-posts" width={1436} height={1032} x={0} y={0}>
      <div className="outcome" onWheel={() => pause(true)} onPointerDown={() => pause(true)}>
        <PostCards posts={ids.slice(0, count).reverse()} details={!pre && !success} order={skipped ? undefined : 'newest-first'} />
      </div>
      <button className="retro" onClick={() => {
        if (complete) return next()
        skip(true)
        send({ type: 'revealPost', all: true })
      }}>
        {!complete ? '显示全部' : pre ? '开始直播' : '继续'} ▶
      </button>
    </Panel>
  </Modal>
}

function ClosedFeed() {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const leave = g.ending === 'Ending_Jine'
  const deleted = g.ending === 'Ending_Stressful'
  const next = () => send({ type: 'advance' })
  useTimer((leave ? 2200 : g.ending === 'Ending_Bad' ? 8800 : 4400) / options.speed, next)
  return <Modal>
    {leave ? <Panel title="webcam" width={716} height={508} x={173} y={60}>
      <Camera>{null}</Camera>
    </Panel> : <Panel title="Poketter" className="private-feed closed-feed" width={1436} height={1032} x={0} y={0}>
      <div className="blocked" role="status">
        <h2>{deleted ? c.text.Poketter_Deleted_Header : c.text.Poketter_Blocked_Header}</h2>
        {deleted ? c.text.Poketter_Deleteded_Description : c.text.Poketter_Blocked_Description}
      </div>
      <button className="retro" onClick={next}>继续 ▶</button>
    </Panel>}
  </Modal>
}

function LastChoice() {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const app = c.tables.Apps.find(a => a.appType === 72)!
  const [waiting, wait] = useState(false)
  useTimer(waiting ? (options.reduced ? 300 : 3400) / options.speed : null, () => wait(false))
  return <Modal>
    <Panel title="陪玩" className="last-choice" width={app.FirstWidth} height={app.FirstHeight}
      x={app.FirstPosX} y={1080 - app.FirstPosY}>
      <div className="actions play" aria-busy={waiting} key={g.lastChoices ?? 0}>
        <div className="group-heading"><img src={ui('icon_desktop_asobu')} alt="" />陪玩</div>
        <div className="action-list">
          {[0, 1, 2].map(i => <button key={i} disabled={waiting} onClick={() => {
            wait(true)
            send({ type: 'advance' })
          }}>
            <img className="action-icon" src={ui('icon_desktop_hnakoto')} alt="" />
            <span>{c.acts.PlayMakeLove.TitleCn}</span>
          </button>)}
        </div>
      </div>
    </Panel>
  </Modal>
}

function LoveMessages() {
  const { content: c, options } = useEnv()
  if (options.reduced) return null
  // Each ten messages shorten the interval by a millisecond.
  let delay = 0
  return <div className="love-messages" aria-hidden>
    {Array.from({ length: 200 }, (_, i) => {
      const position = { left: (i * 449 + 137) % 1236, top: (i * 113 + i * i + 71) % 1040,
        animationDelay: delay / options.speed + 'ms' }
      delay += 41 - Math.floor(i / 10)
      return <span key={i} style={position}>{c.text.Status_Affection80}</span>
    })}
  </div>
}

export function SpecialScene({ close }: { close: () => void }) {
  const { g, send } = useGame()
  const { content: c } = useEnv()
  if (g.phase === 'years') return <Years />
  if (g.phase === 'beforeLastStream' || g.phase === 'lastPosts') return <LastPosts />
  if (g.phase === 'closedFeed') return <ClosedFeed />
  if (g.phase === 'lastChoice') return <LastChoice />
  if (g.phase === 'headlines') return <Headlines />
  if (g.phase === 'privateFeed') return <PrivateFeed />
  if (g.phase === 'scene' && g.ending === 'Ending_Sukisuki' && g.pending.length <= 7) return <LoveMessages />
  if (g.phase === 'memory') return <Memory key={g.day} />
  if (g.phase === 'interlude') return <Interlude />
  if (g.phase === 'promise') return <Modal>
    <Panel title="陪玩" width={496} height={294}>
      <button className="promise" onClick={() => send({ type: 'advance' })}>
        <img src={ui('icon_desktop_hnakoto')} alt="" />{c.acts.PlayMakeLove.TitleCn}
      </button>
    </Panel>
  </Modal>
  if (g.phase === 'omen') return <Modal>
    <div className="omen">
      <Camera><Sprite name="stream_ame_craziness" /></Camera>
      <p>{c.text.Ending_Megaten_JINE001}</p>
      <Panel title="Windose" width={700} height={410}>
        <button className="close-omen" onClick={close}>{c.text.Ending_Megaten_System001}<b className="retro">确定</b></button>
      </Panel>
    </div>
  </Modal>
  return null
}

export function Rain() {
  const { options } = useEnv()
  const [frame, change] = useState(1)
  useTimer(options.reduced ? null : 240, () => change(n => n % 5 + 1), frame)
  return <img className="ending-rain" src={ui('water_' + frame)} alt="" />
}

export function Finale({ close }: { close: () => void }) {
  const { g } = useGame()
  const { content: c, options } = useEnv()
  const [done, finish] = useState(false)
  const [reading, pause] = useState(false)
  const ending = g.ending
  const parent = ending === 'Ending_KowaiInternet' ? 'Ending_horror' : ending
  const comments = c.tables.KRep.filter(row => row.ParentID === parent)
  const posts = g.feed.filter(row => row.day === g.day && row.id.startsWith('Ending_')).map(row => row.id).reverse()
  const forum = ending === 'Ending_Yami'
  const show = !done && !lastPostEndings.has(ending) &&
    !['Ending_Grand', 'Ending_Ideon', 'Ending_NetShut', 'Ending_Happy'].includes(ending) &&
    !!(posts.length || comments.length || forum)
  useTimer(show && !reading ? (forum ? 39600 : 18000) / options.speed : null, () => finish(true))
  useTimer(!done && ending === 'Ending_Kyouso' ? 18000 / options.speed : null, () => finish(true))
  if (!done && ending === astraEnding.Id) return <AstraReceipt finish={() => finish(true)} />
  if (!done && ending === 'Ending_NetShut') return <div className="workspace final-story">
    <EndingFeed scene="NetShut" proceed={() => finish(true)} />
  </div>
  if (!done && ending === 'Ending_Kyouso') return <div className="workspace final-story final-photo">
    <img src="/local/pictures/kyouso_ending.png" alt="结局配图" />
    <button className="retro" onClick={() => finish(true)}>继续 ▶</button>
  </div>
  if (!done && ending === 'Ending_Ideon') return <IdeonAfter finish={() => finish(true)} />
  if (!show) return <EndingScreen id={ending} close={close} />
  return <div className="workspace final-story" onWheel={() => pause(true)} onPointerDown={() => pause(true)}>
    {forum ? <Panel title="匿名版" width={1436} height={1032} x={0} y={0}><Forum readOnly /></Panel> :
    <Panel title="Poketter" width={762} height={905} x={337} y={26}>
      <div className="outcome">
        <PostCards posts={posts} />
        {comments.map((row, i) => <div key={row.Id} className="reply-post">
          <img src={ui('icon_kusoripu' + (10 + i % 21))} alt="" />{row.BodyCn}
        </div>)}
      </div>
    </Panel>}
    <button className="retro" onClick={() => finish(true)}>继续 ▶</button>
  </div>
}
