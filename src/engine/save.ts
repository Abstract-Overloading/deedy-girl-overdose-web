import { newGame, type Game } from './game'
import { astraEnding } from './astra'
import { shiftEnding } from './shift'

export interface Slot { latest: Game; days: Record<string, Game> }
export type Saves = Record<number, Slot>
export interface SaveBanks { original: Saves; extra: Saves }
export const bankFor = (enabled: boolean) => enabled ? 'extra' : 'original'
const endingKey = 'windose:endings'

export function loadEndings(): Set<string> {
  try {
    const ids = JSON.parse(localStorage.getItem(endingKey) ?? '[]')
    if (Array.isArray(ids)) return new Set(ids.filter(id => typeof id === 'string'))
  } catch { /* browser settings can restrict access to storage */ }
  return new Set()
}

export function rememberEnding(id: string) {
  const ids = loadEndings()
  ids.add(id)
  localStorage.setItem(endingKey, JSON.stringify([...ids]))
}

let db: Promise<IDBDatabase> | undefined
function open() {
  return db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('windose-web', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('slots')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Older builds used numeric keys. Keep those records intact and prefer a
// mode-specific save once the player has continued or restarted that slot.
function playedExtra(g: Game) {
  return !!g.shift || g.ending === shiftEnding.Id || !!g.astra || g.scene === 'Astra' || g.phase === 'astra' || g.ending === astraEnding.Id ||
    g.history?.some(m => m.id?.startsWith('Astra_')) || g.feed?.some(p => p.id?.startsWith('Astra_'))
}

export function restoreSaves(records: Slot[]): SaveBanks {
  const banks: SaveBanks = { original: {}, extra: {} }
  for (const { latest, days } of records) {
    if (latest?.version !== 1) continue
    const enabled = latest.astraEnabled ?? (playedExtra(latest) || Object.values(days).some(playedExtra))
    const slots = banks[bankFor(enabled)]
    if (latest.astraEnabled === undefined && slots[latest.slot]) continue
    const defaults = newGame(latest.slot)
    const restore = (g: Game) => ({ ...defaults, ...g, astraEnabled: enabled })
    slots[latest.slot] = {
      latest: restore(latest),
      days: Object.fromEntries(Object.entries(days).map(([k, day]) => [k, restore(day)])),
    }
  }
  return banks
}

export async function loadSaves(): Promise<SaveBanks> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('slots')
    const request = tx.objectStore('slots').getAll()
    tx.oncomplete = () => {
      try { resolve(restoreSaves(request.result)) } catch (error) { reject(error) }
    }
    tx.onabort = () => reject(tx.error)
  })
}

export async function storeSlot(data: Slot) {
  const database = await open()
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('slots', 'readwrite')
    tx.objectStore('slots').put(data, bankFor(data.latest.astraEnabled) + ':' + data.latest.slot)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    // Ask IndexedDB to commit before a quick reload can discard the queued
    // success event. Transaction completion still determines write success.
    tx.commit?.()
  })
}

export function checkpoint(prev: Slot | undefined, game: Game): Slot {
  const days = prev?.days ?? {}
  if (prev?.latest.day === game.day) return { latest: game, days }
  return { latest: game, days: { ...days, [game.day]: game } }
}


export function rewind(slot: Slot, day: number): Slot {
  if (!slot.days[day]) return slot
  const days = Object.fromEntries(Object.entries(slot.days).filter(([key]) => Number(key) <= day))
  return { latest: days[day], days }
}

