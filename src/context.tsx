import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { Content } from './content'
import type { Game, GameEvent } from './engine/game'
import type { Options } from './sound'

export interface Environment {
  content: Content
  scale: number
  options: Options
  configure: (o: Options) => void
  fullscreen: () => void
}
export const Env = createContext<Environment>(null!)
export const useEnv = () => useContext(Env)

export interface Session {
  g: Game
  send: (e: GameEvent) => void
}
export const Gameplay = createContext<Session>(null!)
export const useGame = () => useContext(Gameplay)

export function useTimer(ms: number | null, callback: () => void, key?: unknown) {
  const run = useRef(callback)
  run.current = callback
  const [hidden, setHidden] = useState(document.hidden)
  useEffect(() => {
    const sync = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])
  useEffect(() => {
    if (hidden || ms === null) return
    const id = window.setTimeout(() => run.current(), ms)
    return () => clearTimeout(id)
  }, [ms, hidden, key])
}

