import { newGame, type Game } from './game'

export interface Slot { latest: Game; days: Record<string, Game> }
export type Saves = Record<number, Slot>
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

export async function loadSaves(): Promise<Saves> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('slots')
    const request = tx.objectStore('slots').getAll()
    tx.oncomplete = () => {
      const all: Saves = {}
      for (const slot of request.result as Slot[]) {
        if (slot.latest?.version !== 1) continue
        const defaults = newGame(slot.latest.slot)
        const restored = (g: Game) => ({ ...defaults, ...g })
        all[slot.latest.slot] = {
          latest: restored(slot.latest),
          days: Object.fromEntries(Object.entries(slot.days).map(([k, day]) => [k, restored(day)])),
        }
      }
      resolve(all)
    }
    tx.onabort = () => reject(tx.error)
  })
}

export async function storeSlot(data: Slot) {
  const database = await open()
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('slots', 'readwrite')
    tx.objectStore('slots').put(data, data.latest.slot)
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

