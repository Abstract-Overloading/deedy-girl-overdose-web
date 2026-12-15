import { validText, type Content, type Tweet } from '../content'
import type { Game, Post } from './game'

export function addPosts(g: Game, ...ids: string[]): Post[] {
  if (!ids.length) return g.feed
  const posts = ids.map(id => ({ id, day: g.day, part: g.part, followers: g.stats.followers }))
  return [...posts.reverse(), ...g.feed]
}

export const audience = (count: number) => count < 10000 ? 'small' : count < 100000 ? 'middle' : 'large'

const hasPublic = (c: Content, t: Tweet) => validText(t.OmoteBodyCn) || !!c.pictures[t.OmoteImageId]
const hasPrivate = (c: Content, t: Tweet) => validText(t.UraBodyCn) || !!c.pictures[t.UraImageId]
export const paired = (c: Content, t: Tweet) => hasPublic(c, t) && hasPrivate(c, t)
export const matchesTime = (t: Tweet, part: number) => (!t.isDay || part === 0) && (!t.isNight || part === 2)

// Game and chat have only private rows. Occasionally pair one with a separate
// public update. Replaying oldest first also works for existing saves.
export function publicUpdates(c: Content, g: Game) {
  const updates = new Map<string, string>()
  if (!g.slot) return updates
  const used = new Set(g.feed.map(p => p.id))
  const pool = c.tables.Tweet.filter(t => t.CommandID === 'Tweet_eigyou' && t.Result === 'success' &&
    validText(t.OmoteBodyCn) && !c.pictures[t.OmoteImageId] && !used.has(t.Id))
  const counts: Record<string, number> = { Amechan_game: 0, Amechan_talk: 0 }
  for (let i = g.feed.length - 1; i >= 0 && pool.length; i--) {
    const post = g.feed[i]
    const t = c.tweets[post.id]
    if (!t || post.text || t.Result !== 'success' || !(t.CommandID in counts) || hasPublic(c, t) || !hasPrivate(c, t)) continue
    if (counts[t.CommandID]++ % 2) continue
    const index = pool.findIndex(row => matchesTime(row, post.part))
    if (index >= 0) updates.set(post.id, pool.splice(index, 1)[0].Id)
  }
  return updates
}

export function cards(c: Content, id: string, text?: string, publicId = id) {
  if (text) return [{ id, text, picture: '', icon: 'icon_cho', name: c.text.Account_Omote_Name, public: true }]
  const t = c.tweets[id]
  if (!t) return []
  const main = c.tweets[publicId] ?? t
  return [
    { id: main.Id, text: main.OmoteBodyCn, picture: main.OmoteImageId, icon: 'icon_cho', name: c.text.Account_Omote_Name, public: true },
    { id, text: t.UraBodyCn, picture: t.UraImageId, icon: 'icon_ame_ura', name: c.text.Account_Ura_Name, public: false },
  ].filter(card => validText(card.text) || c.pictures[card.picture])
}

// One action record may publish to both accounts. Keep the queue chronological
// and identify the actual records so older posts with the same ID stay intact.
export function postQueue(c: Content, g: Game) {
  const updates = publicUpdates(c, g)
  const expand = (post: Post) => cards(c, post.id, post.text, updates.get(post.id)).map(item => ({ post, item }))
  const pinned = new Set<Post>()
  const ids = g.actionPosts ?? g.feed.filter(p => p.day === g.day && p.part === g.part).map(p => p.id)
  for (const id of ids) {
    const post = g.feed.find(p => !pinned.has(p) && p.id === id && p.day === g.day && p.part === g.part)
    if (post) pinned.add(post)
  }
  return { queue: [...pinned].flatMap(expand), pinned, expand }
}

// The feed is replayable from a slot. Give each post its own stable random
// sequence so that opening an old post cannot change the next day's events.
export function rollFor({ id, day, part }: Pick<Post, 'id' | 'day' | 'part'>) {
  let state = day * 3 + part
  for (const char of id) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  return (max: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor(state / 4294967296 * max)
  }
}

function popularity(f: number, tweet: Tweet, roll: (max: number) => number) {
  const fav = tweet.BuzzPowerFav, rt = tweet.BuzzPowerRT
  if (f > 100000) return [Math.trunc(f * .13555 - 5555 + fav * (1 + roll(9))), Math.trunc(f * .00888 + 1111 + rt * (1 + roll(9)))]
  if (f > 10000) return [Math.trunc(f * .066 + 1333 + fav * (1 + roll(9))), Math.trunc(f * .018 + 166 + rt * (1 + roll(9)))]
  if (f > 1000) return [Math.trunc(f * .88 + 111), Math.trunc(f * .034 + 5)]
  return [Math.trunc(Math.max(Math.log10(f), .5) * fav * 2) + 1 + roll(9),
    Math.trunc(Math.max(Math.log10(f), 1) * rt) + 1 + roll(9)]
}

export function compactCount(n: number) {
  const short = (unit: number) => Math.trunc(n * 10 / unit) / 10
  if (n >= 1e9) return short(1e9) + 'G'
  if (n >= 1e6) return short(1e6) + 'M'
  return n >= 1e4 ? short(1e3) + 'K' : String(n)
}

export function reactions(c: Content, post: Post) {
  const roll = rollFor(post)
  const followers = post.followers ?? 1
  const [likes, reposts] = popularity(followers, c.tweets[post.id], roll)
  const group = /^AfterTweet_Angel[1-5]$/.test(post.id) ? 'Angel' : audience(followers)
  const pool = c.replies[group]
  const count = { small: 1, middle: 2, large: 3, Angel: 1 }[group]
  const replies = new Set<string>()
  for (let i = 0; i < count; i++) {
    if (group === 'Angel' || roll(100) < 50) replies.add(pool[roll(pool.length)])
  }
  return { likes, reposts, replies: Array.from(replies, id => ({
    id, text: c.commentsByPost[id].BodyCn, icon: 'icon_kusoripu' + (8 + roll(25)),
  })) }
}

