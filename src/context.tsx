import { createContext, useContext, useEffect, useRef } from 'react'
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

// Spend time only while the page is visible. A caller can also retain the
// unspent part of a cue while the player is choosing a comment.
export function visibleTimeout(callback: () => void, ms: number) {
  let remaining = ms
  let started = 0
  let timer: number | undefined
  function pause() {
    if (timer === undefined) return
    clearTimeout(timer)
    remaining = Math.max(0, remaining - (performance.now() - started))
    timer = undefined
  }
  function sync() {
    if (document.hidden) return pause()
    if (timer !== undefined) return
    started = performance.now()
    timer = window.setTimeout(() => {
      document.removeEventListener('visibilitychange', sync)
      timer = undefined
      remaining = 0
      callback()
    }, remaining)
  }
  document.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    document.removeEventListener('visibilitychange', sync)
    pause()
    return remaining
  }
}

export function useTimer(ms: number | null, callback: () => void, key?: unknown, paused = false) {
  const run = useRef(callback)
  run.current = callback
  const left = useRef(ms)
  useEffect(() => { left.current = ms }, [ms, key])
  useEffect(() => {
    if (paused || left.current === null) return
    const stop = visibleTimeout(() => run.current(), left.current)
    return () => { left.current = stop() }
  }, [ms, key, paused])
}

