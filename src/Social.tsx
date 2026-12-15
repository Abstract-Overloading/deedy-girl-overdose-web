import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useEnv, useGame, useTimer } from './context'
import { ui, validText } from './content'
import { cards, compactCount, postQueue, publicUpdates, reactions } from './engine/social'
import type { Post } from './engine/game'
import { times } from './engine/rules'
import { effect } from './sound'

export function Picture({ id }: { id?: string }) {
  const { content } = useEnv()
  const preview = useRef<HTMLDialogElement>(null)
  if (!id || !content.pictures[id]) return null
  const [width, height, source] = content.pictures[id]
  const src = source === 'ui' ? ui(id) : '/local/pictures/' + id + '.png'
  return <>
    <button className="attached" aria-label="查看配图" onClick={e => {
      e.stopPropagation()
      preview.current?.showModal()
    }}><img src={src} width={width} height={height} alt="" loading="lazy" /></button>
    <dialog className="picture" ref={preview} onClick={e => { e.stopPropagation(); preview.current?.close() }}>
      <img src={src} alt="配图" style={{ width: width * 3 }} loading="lazy" />
      <span>×</span>
    </dialog>
  </>
}

type Stage = 'opening' | 'published' | 'history'
type Stats = ReturnType<typeof reactions>

function Counts({ stats, stage }: { stats: Stats; stage: Stage }) {
  const { content: c, options } = useEnv()
  const [progress, update] = useState(0)
  useEffect(() => {
    if (stage !== 'published') return
    let elapsed = 0
    let prev = performance.now()
    let frame = 0
    function tick(now: number) {
      elapsed += Math.max(0, now - prev)
      prev = now
      const t = Math.min(1, elapsed * options.speed / 1000)
      update(1 - (1 - t) ** 2)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    function sync() {
      cancelAnimationFrame(frame)
      prev = performance.now()
      if (!document.hidden && elapsed * options.speed < 1000) frame = requestAnimationFrame(tick)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [stage, options.speed])
  const value = (n: number) => stage === 'history' || progress === 1 ? compactCount(n) : Math.round(n * progress)
  return <div className="reactions">
    <span title={String(stats.reposts)}><img src={ui('icon_retweet')} alt={c.text.Poketter_RT} />{value(stats.reposts)}</span>
    <span title={String(stats.likes)}><img src={ui('icon_star')} alt={c.text.Poketter_Fav} />{value(stats.likes)}</span>
  </div>
}

function Replies({ replies, stage }: { replies: Stats['replies']; stage: Stage }) {
  const { options } = useEnv()
  const [count, show] = useState(0)
  useTimer(stage === 'published' && count < replies.length ? (count ? 900 : 2200) / options.speed : null, () => {
    effect('tweet_kusorep')
    show(n => n + 1)
  }, count)
  const items = replies.slice(0, stage === 'history' ? replies.length : count).reverse()
  return <>{items.map(reply => <div className={stage === 'history' ? '' : 'reply-in'} key={reply.id}>
    <div><div className="reply-post">
      <img src={ui('image_kusorep_arrow')} alt="" /><img src={ui(reply.icon)} alt="" />{reply.text}
    </div></div>
  </div>)}</>
}

function PostCard({ item, post, stage = 'history', animate = stage !== 'history' }: {
  item: ReturnType<typeof cards>[number]; post?: Post; stage?: Stage; animate?: boolean
}) {
  const { content: c, options } = useEnv()
  const stats = post && item.public && !post.text ? reactions(c, { ...post, id: item.id }) : null
  const card = <article data-post={item.id} data-account={item.public ? 'public' : 'private'}>
    <div className="post-title"><img src={ui(item.icon)} alt="" />{post && item.public ? c.text.Account_Omote : item.name}</div>
    {(post?.text || validText(item.text)) && <p>{item.text}</p>}
    <Picture id={item.picture} />
    {stats && <Counts stats={stats} stage={stage} />}
    {post && <small>{post.day >= 30 ? '????' : `DAY ${post.day}　${times[post.part]}　${c.text.Poketter_Date}`}</small>}
    {!!stats?.replies.length && <Replies replies={stats.replies} stage={stage} />}
  </article>
  return animate ? <div className="post-in" style={{ '--post-speed': options.speed } as CSSProperties}><div>{card}</div></div> : card
}

export function PostCards({ posts, details, order }: {
  posts: string[]; details?: boolean; order?: 'newest-first' | 'oldest-first'
}) {
  const { content: c, options } = useEnv()
  const { g } = useGame()
  // Ending scenes advance on their own clocks. Only animate newly added records.
  const [resumed] = useState(posts.length)
  const publishing = !!order && !options.reduced && posts.length > resumed
  useEffect(() => { if (publishing) effect('tweet_load') }, [publishing, posts.length])
  const updates = details ? publicUpdates(c, g) : undefined
  return <>{posts.flatMap((id, i) => {
    const index = order === 'newest-first' ? posts.length - 1 - i : i
    return cards(c, id, undefined, updates?.get(id)).map(item =>
      <PostCard key={index + item.icon} item={item} animate={publishing && index >= resumed}
        post={details ? g.feed.find(p => p.id === id) : undefined} />)
  })}</>
}

export function Social({ publishing = false }: { publishing?: boolean }) {
  const { g, send } = useGame()
  const { content: c, options } = useEnv()
  const [limit, load] = useState(25)
  const [readingSince, hold] = useState<number>()
  const list = useRef<HTMLDivElement>(null)
  const { queue, pinned, expand } = postQueue(c, g)
  const total = publishing ? queue.length : 0
  const shown = options.reduced ? total : Math.min(g.published ?? total, total)
  // Resuming a save must not replay the notifications for already visible cards.
  const [resumed] = useState(shown)
  const [ready, finish] = useState(shown)
  const opening = shown > ready && !options.reduced
  const waiting = !opening && shown < total
  const publish = () => {
    if (!waiting) return
    effect('tweet_load')
    send({ type: 'revealPost' })
  }
  useEffect(() => {
    if (options.reduced && publishing && (g.published ?? total) < total) send({ type: 'revealPost', all: true })
  }, [options.reduced, publishing, g.published, total])
  useTimer(waiting ? 1100 / options.speed : null, publish, shown)
  useTimer(opening ? (1300 + (queue[shown - 1].item.text?.length ?? 0) * 10) / options.speed : null,
    () => finish(shown), shown)
  const history = publishing ? g.feed.filter(p => !pinned.has(p)) : g.feed
  const feed = [...queue.slice(0, shown).reverse(), ...history.flatMap(post => expand(post).reverse())]
  const extra = readingSince === undefined ? 0 : Math.max(0, feed.length - readingSince)
  return <div className="social">
    <div className="timeline" ref={list} aria-busy={opening || waiting}
      style={{ overflowAnchor: readingSince === undefined ? 'none' : 'auto' }} onScroll={e => {
      const el = e.currentTarget
      hold(el.scrollTop > 12 ? readingSince ?? feed.length : undefined)
      if (limit + extra < feed.length && el.scrollHeight - el.clientHeight - el.scrollTop < 100) load(limit + 25)
    }}>
      {shown < total && <button className="post-loading" aria-label="发布下一条推博" disabled={!waiting} onClick={publish}>
        <span><span>{Array.from({ length: 8 }, (_, i) => <img key={i} src={ui('icon_loading_poketter_00' + i)} alt="" />)}</span></span>
      </button>}
      {!feed.length && !total && <div className="empty">还没有推文</div>}
      {feed.slice(0, limit + extra).map(({ post, item }, i) =>
        <PostCard key={post.id + item.icon + (feed.length - i)} post={post} item={item}
          stage={i >= shown - resumed || options.reduced ? 'history' : opening && i === 0 ? 'opening' : 'published'} />)}
    </div>
    {extra > 0 && <button className="jump-latest" onClick={() => {
      if (list.current) list.current.scrollTop = 0
      hold(undefined)
    }}>↑ {extra} 条新推博</button>}
  </div>
}

