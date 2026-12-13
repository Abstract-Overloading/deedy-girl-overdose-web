import { useEffect, useRef, useState } from 'react'
import { useEnv, useGame } from './context'
import { ui, validText } from './content'
import { cards, publicUpdates, reactions } from './engine/social'
import type { Post } from './engine/game'
import { times } from './engine/rules'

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

const compact = (n: number) => n > 1000000 ? Math.trunc(n / 100000) + 'M' : n > 10000 ? Math.trunc(n / 1000) + 'K' : String(n)

function PostCard({ item, post }: { item: ReturnType<typeof cards>[number]; post?: Post }) {
  const { content: c } = useEnv()
  const stats = post && item.public && !post.text ? reactions(c, { ...post, id: item.id }) : null
  return <article data-post={item.id} data-account={item.public ? 'public' : 'private'}>
    <div className="post-title"><img src={ui(item.icon)} alt="" />{post && item.public ? c.text.Account_Omote : item.name}</div>
    {(post?.text || validText(item.text)) && <p>{item.text}</p>}
    <Picture id={item.picture} />
    {stats && <div className="reactions">
      <span title={String(stats.reposts)}><img src={ui('icon_retweet')} alt={c.text.Poketter_RT} />{compact(stats.reposts)}</span>
      <span title={String(stats.likes)}><img src={ui('icon_star')} alt={c.text.Poketter_Fav} />{compact(stats.likes)}</span>
    </div>}
    {post && <small>DAY {post.day}　{times[post.part]}　{c.text.Poketter_Date}</small>}
    {stats?.replies.map(reply => <div className="reply-post" key={reply.id}>
      <img src={ui('image_kusorep_arrow')} alt="" /><img src={ui(reply.icon)} alt="" />{reply.text}
    </div>)}
  </article>
}

export function PostCards({ posts, details }: { posts: string[]; details?: boolean }) {
  const { content: c } = useEnv()
  const { g } = useGame()
  const updates = details ? publicUpdates(c, g) : undefined
  return <>{posts.flatMap((id, i) => cards(c, id, undefined, updates?.get(id)).map(item =>
    <PostCard key={i + item.icon} item={item} post={details ? g.feed.find(p => p.id === id) : undefined} />))}</>
}

export function Social({ current = [] }: { current?: string[] }) {
  const { g } = useGame()
  const { content: c } = useEnv()
  const [limit, load] = useState(25)
  const list = useRef<HTMLDivElement>(null)
  const updates = publicUpdates(c, g)
  // Pin only this action's records. The same tweet ID may also occur on earlier days.
  const pinned = current.map(id => g.feed.find(p => p.id === id && p.day === g.day && p.part === g.part))
    .filter(p => p !== undefined)
  const posts = pinned.length ? [...pinned, ...g.feed.filter(p => !pinned.includes(p))] : g.feed
  const feed = posts.flatMap((post, index) => {
    const items = cards(c, post.id, post.text, updates.get(post.id))
    if (index >= pinned.length) items.reverse()
    return items.map(item => ({ post, item }))
  })
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [g.feed.length])
  return <div className="social">
    <div className="timeline" ref={list} onScroll={e => {
      const el = e.currentTarget
      if (limit < feed.length && el.scrollHeight - el.clientHeight - el.scrollTop < 100) load(limit + 25)
    }}>
      {!feed.length && <div className="empty">还没有推文</div>}
      {feed.slice(0, limit).map(({ post, item }, i) =>
        <PostCard key={post.id + item.icon + (feed.length - i)} post={post} item={item} />)}
    </div>
  </div>
}

