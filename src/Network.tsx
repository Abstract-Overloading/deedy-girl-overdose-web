import { useEffect, useRef, useState } from 'react'
import { useEnv, useGame, useTimer } from './context'
import { ui } from './content'
import { actionIds, learn } from './engine/rules'
import { audience } from './engine/social'
import { canTryAstra } from './engine/astra'
import { ActionButton } from './ActionButton'
import { effect } from './sound'

const profiles = ['dog', 'cameraman', 'horse', 'beetle', 'robot', 'gorilla']
export function Dating({ ready, onReady }: { ready: boolean; onReady: () => void }) {
  const { g } = useGame()
  const { content: c, options } = useEnv()
  const [person, change] = useState((g.day + g.log.length) % profiles.length)
  const [swiping, swipe] = useState(false)
  const matching = g.phase === 'acting' && g.current === 'InternetDeai2'
  const duration = options.reduced ? 0 : (matching ? 500 : 800) / options.speed
  useTimer(swiping ? duration : null, () => {
    change((person + 1) % profiles.length)
    swipe(false)
  })
  return <div className="dating">
    <div className="profiles">
      {matching ? <img src={ui('tinder_match')} alt="匹配成功" onLoad={onReady} onError={onReady} /> :
        swiping && <img src={ui('tinder_' + profiles[(person + 1) % profiles.length])} alt="" />}
      <img key={person} className={matching && ready ? 'match' : swiping ? 'swipe' : undefined}
        style={{ animationDuration: duration + 'ms' }} src={ui('tinder_' + profiles[person])} alt="约约头像" />
    </div>
    {!matching && <div className="buttons">
      <button className="retro" disabled={swiping} onClick={() => { effect('kuraiSelect'); swipe(true) }}>{c.text.Dinder_Nope}</button>
      <ActionButton className="retro" disabled={swiping} cmd={c.commands.InternetDeai2}>{c.text.Dinder_Like}</ActionButton>
    </div>}
  </div>
}

function threadRank(followers: number) {
  const thresholds = [2000, 5000, 10000, 40000, 80000, 100000, 200000, 400000, 500000, 750000, 1000000, Infinity]
  const n = thresholds.findIndex(limit => followers <= limit)
  return ['Normal', 'Shuueki', 'Angel', 'Legend'][Math.floor(n / 3)] + (n % 3 + 1)
}

export function Forum({ readOnly = false, thread }: { readOnly?: boolean; thread?: string }) {
  const { g } = useGame()
  const { content: c, options } = useEnv()
  const list = useRef<HTMLDivElement>(null)
  const submitted = !readOnly && g.current.startsWith('Internet2ch') && (g.phase === 'acting' || g.phase === 'result')
  const draft = (c.tables.Kitune.find(row => row.Id === 'Kitune_Ending_Charisma_12')?.BodyCn ?? '') + c.forumArt
  useEffect(() => {
    const el = list.current
    if (!el || !submitted) return
    const start = performance.now()
    const from = el.scrollTop
    let frame: number
    function step(now: number) {
      if (!el) return
      const progress = options.reduced ? 1 : Math.min(1, (now - start) * options.speed / 4000)
      el.scrollTop = from + (el.scrollHeight - el.clientHeight - from) * progress ** 2
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [submitted, options.reduced, options.speed])
  const cmd = c.commands[actionIds('net', g, c)[3]]
  const rank = thread ?? (g.ending === 'Ending_Yami' ? 'Charisma' : g.ending === 'Ending_Ideon' ? 'Ideon' : threadRank(g.stats.followers))
  const rows = c.tables.Kitune.filter(row => row.FollowerRank === rank)
  return <div className="forum">
    <div className="thread" ref={list}>
      <h2>{c.text['Suretai_' + rank.replace(/[123]$/, '')]}</h2>
      {rows.map(row => <div key={row.Id}>
        <b>{row.ResNumber}　{c.text.Kitsune_Handle}</b><p>{row.BodyCn}</p>
      </div>)}
      {!readOnly && g.forumText && <div className="guest-post">
        <b>{rows.length + 1}　{c.text.Kitsune_Handle}</b>
        <p>{g.forumText}</p>
      </div>}
      {submitted && <div className="submitted">
        <b>{rows.length + (g.forumText ? 2 : 1)}　{c.text.Kitsune_Handle}</b>
        <p>{draft}</p>
      </div>}
    </div>
    {!readOnly && <div className="compose">
      <textarea readOnly aria-label="帖子内容" value={submitted ? '' : draft} />
      <ActionButton className="retro" cmd={cmd}>{c.text.System_WriteBBS}</ActionButton>
    </div>}
  </div>
}

export function SearchResults({ story }: { story?: string }) {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const [loading, setLoading] = useState(!options.reduced && g.phase !== 'result')
  useEffect(() => { if (loading) effect('yokan') }, [loading])
  useTimer(loading ? 600 / options.speed : null, () => {
    setLoading(false)
    effect('tweet_kusorep')
  })
  const rank = audience(g.stats.followers)
  const recent = g.used.at(-1)
  const items = c.tables.Egosa
  // Keep the same selection during the action and its result.
  const seed = g.log.length + g.day - Number(g.phase === 'result' && g.current === 'InternetPoketterF0Y3')
  const pick = (condition: string, offset = 0) => {
    const matches = items.filter(item => item.Jouken === condition)
    return matches.length ? matches[(seed + offset) % matches.length] : undefined
  }
  const count = Math.max(1, Math.floor(Math.log10(g.stats.followers)) - 4)
  const rows = story ? items.filter(row => row.Jouken === story) : [
    recent && pick(recent), pick(rank), ...Array.from({ length: count }, (_, i) => pick('random', i)),
  ]
  if (!story && (g.unlocked.includes('PR_5') || learn(g, c, 'InternetPoketterEgosa').includes('PR_5')))
    rows.push(pick('NetaGet_PR5'))
  return <div className="search-results">
    <div className="search-title">{c.text.Search_egosa}</div>
    {!story && canTryAstra(g) && <button className="astra-ad" aria-pressed={!!g.astra}
      onClick={() => { effect('kirarin'); send({ type: 'astra', action: 'trial' }) }}>
      <i aria-hidden /><span>{g.astra ? '试用中 · 晚上选好直播素材，就能让 Astra 写企划' : 'P酱也想下班吗？　GPT-6.3 Astra'}</span>
      <b>{g.astra ? '取消' : '试用代班'}</b>
    </button>}
    {loading ? <img className="search-glass" style={{ animationDuration: 600 / options.speed + 'ms' }}
      src={ui('icon_desktop_egosearch')} alt="搜索中" /> :
    <div className="search-feed">{rows.map((row, i) => row && <div className="reply-post" key={row.Id}>
      <img src={ui('icon_kusoripu' + (10 + i % 9))} alt="" />{row.BodyCn}
    </div>)}</div>}
  </div>
}

