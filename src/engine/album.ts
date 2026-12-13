import type { Content } from '../content'
import type { Game } from './game'

const albumKey = 'windose:album'
export interface Collection { images: string[]; folders: number[] }

export function loadCollection(): Collection {
  try {
    const data = JSON.parse(localStorage.getItem(albumKey) ?? '{}')
    if (Array.isArray(data.images) && Array.isArray(data.folders)) return data
  } catch { /* Storage may be disabled. */ }
  return { images: [], folders: [] }
}

export function rememberPictures(images: string[], folder?: number) {
  const saved = loadCollection()
  const known = new Set(saved.images)
  for (const name of images) known.add(name)
  const extra = !!folder && !saved.folders.includes(folder)
  if (known.size === saved.images.length && !extra) return
  if (folder && extra) saved.folders.push(folder)
  localStorage.setItem(albumKey, JSON.stringify({ images: [...known], folders: saved.folders }))
}

export function albumImages(g: Game, c: Content) {
  const seen = []
  for (const m of g.history) seen.push(c.lines[m.id]?.ImageId)
  for (const post of g.feed) {
    const row = c.tweets[post.id]
    if (row) seen.push(row.OmoteImageId, row.UraImageId)
  }
  if (g.ending === 'Ending_Ideon' && (g.phase === 'live' || g.phase === 'ending'))
    seen.push('wikipedia', 'seinarukana', 'news', 'futaba2', 'futaba', 'insta')
  if (g.phase === 'ending') {
    if (g.ending === 'Ending_Kyouso') seen.push('kyouso_ending')
    if (g.ending === 'Ending_NetShut') seen.push('tweet_selfie_cho_net_disconnection')
  }
  return seen.filter((id): id is string => !!id && !!c.pictures[id])
}

export const packCount = 30

export function albumFolders(c: Content) {
  const rows = c.tables.Album
  const story = rows.filter(row => !row.title.startsWith('@'))
  const art = rows.filter(row => row.title.startsWith('@'))
  return [
    ...Array.from({ length: Math.ceil(story.length / 11) }, (_, i) => ({
      label: c.text.PictureFolder + (i ? ' ' + i : ''), number: 0, entries: story.slice(i * 11, i * 11 + 11),
    })),
    ...Array.from({ length: packCount }, (_, i) => ({
      label: String(i + 1), number: i + 1, entries: art.filter((_, index) => index % packCount === i),
    })),
  ]
}

