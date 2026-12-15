import type { Content, Command } from '../content'
import { actionIds, canBroadcast, canUse, clamp, groups, learn, predict, type Stats } from './rules'
import { afterFinalStream, afterHorror, afterYears, answerEvent, chipMessages, conclude, continueHorror, finishPromise, finishScene,
  enterNight, morning, night, replyText, weekdayMessage } from './events'
import { remindNeedy, sendLetter } from './needy'
import { broadcastFor, controlLive, initialPlayback, reading, type LiveControl, type Playback } from './broadcast'
import { addPosts, matchesTime, paired, postQueue, publicUpdates } from './social'
import { medicineWarning } from './medicine'
import { answerAstra, askForComfort, astraEnding, astraPost, canDelegate, canTryAstra, verifyProducer, type AstraStep } from './astra'
import { canSetAlarm, changeShift, type Shift, type ShiftAction } from './shift'

type Resume = 'free' | 'nextDay' | 'ending' | 'transform' | 'live' | 'letter' | 'promise' | 'memory' | 'farewell'
  | 'interlude' | 'headlines' | 'acting' | 'privateFeed' | 'years' | 'lastPosts' | 'lastChoice'
const privateSteps = { notice: 'followers', followers: 'profile', profile: 'request', request: 'blocked' } as const
type Phase = 'login' | 'intro' | 'beforeStream' | 'result' | 'afterStream'
  | 'goodnight' | 'morning' | 'stamp' | 'scene' | 'omen' | 'closedFeed' | 'beforeLastStream' | 'astra' | 'shift' | Resume
export type Message = { day: number; part: number; id: string; fromMe?: boolean; sticker?: boolean; text?: string; auto?: boolean }
export type Post = { id: string; day: number; part: number; followers?: number; text?: string }

export interface Game {
  version: 1
  slot: number
  day: number
  part: number
  phase: Phase
  stats: Stats
  before: Stats
  stressMax: number
  loveMax: number
  stressWarning: boolean
  events: string[]
  scene: string
  resume: Resume
  wish: number
  streak: number
  high: boolean
  bonus: { game: number; film: number; drug: number; charm: number; talk: number; sns: number; penalty: number }
  history: Message[]
  readCount: number
  ignored: number
  skippedMessage: boolean
  pending: string[]
  choices: string[]
  feed: Post[]
  forumText?: string
  privateStep?: keyof typeof privateSteps | 'blocked'
  shownPosts?: number
  lastChoices?: number
  actionPosts?: string[]
  published?: number
  topics: string[]
  unlocked: string[]
  used: string[]
  log: string[]
  current: string
  ending: string
  pats?: number
  medicineMovie?: number
  playback?: Playback
  diary?: number
  journalCount?: number
  returnDay?: number
  astraEnabled: boolean
  astra?: AstraStep
  shift?: Shift
}

export type GameEvent =
  | { type: 'advance'; offlineRepeat?: boolean }
  | { type: 'revealPost'; all?: boolean }
  | { type: 'letter'; text: string }
  | { type: 'write'; text?: string }
  | { type: 'remind'; lostFocus: boolean }
  | { type: 'seen' }
  | { type: 'pat' }
  | { type: 'login'; password: string }
  | { type: 'answer'; id: string }
  | { type: 'sticker'; id: string }
  | { type: 'command'; id: string; delegate?: boolean; movie?: number; alarm?: boolean }
  | { type: 'shift'; action: ShiftAction }
  | { type: 'astra'; action: 'trial' | 'verify' | 'renew' }
  | { type: 'finalBroadcast' }
  | { type: 'finishLive' }
  | LiveControl
  | { type: 'proceed'; rare?: boolean }

const seq = (start: number, end: number, day = 0) =>
  Array.from({ length: end - start + 1 }, (_, i) => 'Day' + day + '_JINE' + String(start + i).padStart(3, '0'))

export function newGame(slot: number, astraEnabled = false): Game {
  const stats = { followers: 1, stress: 5, love: 40, dark: 15 }
  return {
    version: 1, slot, astraEnabled, day: 1, part: 2, phase: 'login', stats, before: stats, stressMax: 100,
    loveMax: 100, stressWarning: false, events: [], scene: '', resume: 'free', wish: 0,
    streak: 0, high: false, bonus: { game: 0, film: 0, drug: 0, charm: 0, talk: 0, sns: 0, penalty: 0 },
    history: [], readCount: 0, ignored: 0, skippedMessage: false,
    pending: ['Day0_JINE001', 'Event_Password_JINE001'], choices: [],
    feed: [], topics: ['Zatudan_1'], used: [], unlocked: [], log: [], current: '', ending: '',
  }
}

function message(g: Game, id: string, fromMe = false, sticker = false, text?: string) {
  const entry: Message = { id, fromMe, sticker, day: g.day, part: g.part, text }
  if (id === 'Astra_comfort') entry.auto = true
  return [...g.history, entry]
}

export function hasUnread(g: Game) {
  return g.history.length > g.readCount && !g.history.at(-1)?.fromMe
}

function accountForUnread(stats: Stats, maximum: number) {
  return { ...stats, stress: Math.min(maximum, stats.stress + 4), love: Math.max(0, stats.love - 5) }
}

const intimacyCount = (g: Game) => g.log.filter(id => id === 'PlayMakeLove' || id === 'PlayKimeLove').length

function actionEnding(g: Game, cmd: Command) {
  if (cmd.Id === 'Yamihaishin_5') return 'Ending_Yami'
  if (cmd.Id === 'Hnahaisin_5') return 'Ending_Av'
  if (cmd.Id === 'OdekakeGinga') return 'Ending_Ginga'
  if (cmd.ParentAct === 'PlayMakeLove' && intimacyCount(g) >= 6)
    return 'Ending_Lust'
  return g.ending
}

export function previewStats(g: Game, cmd: Command) {
  const live = cmd.ParentAct === 'Haishin'
  const before = live ? { ...g, streak: Math.min(30, g.streak + 1) } : g
  const stats = predict(before, cmd)
  return hasUnread(g) && !actionEnding(g, cmd) ? accountForUnread(stats, g.stressMax) : stats
}

function nextDay(g: Game, c: Content): Game {
  const day = g.day + 1
  const next: Game = {
    ...g, day, part: 0, high: false, current: '', before: g.stats, unlocked: [],
    journalCount: Math.min(4, g.log.filter(id => id === 'OkusuriPsyche').length),
    scene: '', resume: 'free', forumText: undefined, bonus: { ...g.bonus, sns: 0 },
    streak: day === 2 || c.commands[g.current]?.ParentAct === 'Haishin' ? g.streak : 0,
    stressMax: g.events.includes('ChipGet_Darkness_2') ? 120 : g.stressMax,
    phase: day === 2 ? 'morning' : 'free',
    pending: day === 2 ? seq(1, 8, 1) : [],
    choices: day === 2 ? ['Day1_JINE008_Option001'] : [],
  }
  return day === 2 ? next : morning(next, c)
}

export function actionPosts(g: Game, cmd: Command, c: Content) {
  if (cmd.Id === 'OdekakeZikka') return c.events.Action_OdekakeZikka.posts
  if (cmd.ParentAct === 'Haishin') {
    const after = 'AfterTweet_' + cmd.Id.replace('_', '').replace('Yamihaishin', 'Yamihaisin')
    return c.tables.Tweet.filter(t => t.Id === after || t.Id.startsWith(after + '_')).map(t => t.Id)
  }
  if (!cmd.TweetID || ['N/A', 'None'].includes(cmd.TweetID)) return []
  const already = new Set(g.feed.map(t => t.id))
  if (cmd.TweetID === 'Tweet_eigyou') {
    for (const id of publicUpdates(c, g).values()) already.add(id)
  }
  const result = cmd.ParentAct === 'PlayMakeLove' ? intimacyCount(g) + '回目' : 'success'
  const tweets = c.tables.Tweet.filter(t => t.CommandID === cmd.TweetID && t.Result === result &&
    !already.has(t.Id) && matchesTime(t, g.part))
  const both = g.slot && result === 'success' ? tweets.filter(t => paired(c, t)) : []
  const pool = both.length ? both : tweets
  return pool.length ? [pool[g.log.length % pool.length].Id] : []
}

function settle(g: Game, cmd: Command, c: Content): Game {
  const b = g.bonus
  const live = cmd.ParentAct === 'Haishin'
  const posts = actionPosts(g, cmd, c)
  if (g.astraEnabled && g.astra === 'auto' && cmd.Id === 'SleepToTomorrow3') posts.unshift(astraPost.Id)
  const next: Game = {
    ...g, phase: 'result', before: g.stats, stats: predict(g, cmd), medicineMovie: undefined,
    returnDay: cmd.Id === 'Yamihaishin_3' ? g.day + 3 : g.returnDay,
    log: [...g.log, cmd.Id], used: live ? [...g.used, cmd.Id] : g.used,
    actionPosts: posts, published: 0, feed: addPosts(g, ...posts),
    high: g.high || (cmd.Id.startsWith('Okusuri') && cmd.OkusuriCount > 0),
    bonus: {
      game: clamp(b.game + cmd.GameCount, 0, 60), film: clamp(b.film + cmd.CinePhillCount, 0, 60),
      drug: clamp(b.drug + cmd.OkusuriCount, 0, 60), charm: clamp(b.charm + cmd.OirokeCount, 0, 60),
      talk: clamp(b.talk + cmd.ShabekuriCount, 0, 90), sns: live ? 0 : clamp(b.sns + cmd.SNS, 0, 2),
      penalty: clamp(b.penalty + cmd.Harumagedo, 0, 100),
    },
  }
  next.unlocked = learn(next, c, cmd.ParentAct)
  next.topics = [...next.topics, ...next.unlocked]
  next.ending = actionEnding(g, cmd)
  if (g.skippedMessage && !next.ending) {
    next.ignored++
    next.stats = accountForUnread(next.stats, next.stressMax)
    next.feed = addPosts(next, 'Tweet_Midokumushi00' + next.ignored)
    if (next.ignored >= 5) next.ending = 'Ending_Jine'
  }
  next.skippedMessage = false
  return next
}

// Data0 replays a fixed diary. Keep its log, posts and checkpoints separate from
// the three playable slots, and never run ordinary daily events or route gates.
export function archiveDay(g: Game, c: Content, day = 1): Game {
  const record = c.completed[day]
  const next: Game = { ...g, day, part: 0, scene: 'Ending_Completed/' + day,
    phase: 'scene', resume: day === 30 ? 'farewell' : 'memory',
    before: g.stats, current: '', pending: record.lines, choices: [], actionPosts: [] }
  return record.lines.length ? next : playMemory(next, c)
}

function playMemory(g: Game, c: Content): Game {
  const record = c.completed[g.day]
  let next: Game = { ...g, pending: [], readCount: g.history.length }
  const posts: string[] = []
  for (const id of [...record.actions, ...(record.stream ? [record.stream] : [])]) {
    const cmd = c.commands[id]
    if (cmd.ParentAct === 'Haishin') next = { ...next, part: 2, streak: next.streak + 1 }
    next = settle(next, cmd, c)
    posts.push(...(next.actionPosts ?? []))
    next.part = Math.min(2, next.part + cmd.PassingTime)
  }
  if (record.followers !== undefined) next.stats = { ...next.stats, followers: record.followers }
  return { ...next, before: g.stats, phase: 'memory', current: record.stream ?? '', ending: '',
    actionPosts: posts, unlocked: [] }
}

export function transition(g: Game, event: GameEvent, c: Content): Game {
  switch (event.type) {
    case 'shift': {
      const next = changeShift(g, event.action)
      return next !== g && next.phase === 'free' ? morning(next, c) : next
    }
    case 'astra':
      if (!g.astraEnabled) return g
      if (event.action === 'trial' && canTryAstra(g)) return { ...g, astra: g.astra ? undefined : 'trial' }
      if (event.action === 'verify') return verifyProducer(g)
      if (event.action === 'renew' && g.phase === 'astra' && g.astra === 'renew' && !g.pending.length)
        return { ...g, phase: 'ending', ending: astraEnding.Id }
      return g
    case 'revealPost': {
      if (g.phase === 'result' && g.published !== undefined) {
        const total = postQueue(c, g).queue.length
        return g.published < total ? { ...g, published: event.all ? total : g.published + 1 } : g
      }
      if (g.phase !== 'beforeLastStream' && g.phase !== 'lastPosts') return g
      const total = lastPostIds(g, c).length
      const count = g.shownPosts ?? 1
      return count < total ? { ...g, shownPosts: event.all ? total : count + 1 } : g
    }
    case 'pat':
      if (g.phase !== 'acting' || g.pats === undefined) return g
      if (g.pats < 2) return { ...g, pats: g.pats + 1 }
      return settle({ ...g, pats: undefined }, c.commands[g.current], c)
    case 'seen':
      return g.readCount === g.history.length ? g : { ...g, readCount: g.history.length }
    case 'advance':
      if (g.pending.length) {
        const id = g.pending[0]
        const line = c.lines[id]
        const reply = g.history.at(-1)
        const text = reply?.id === 'input' && line?.BodyCn.includes('{0}') ?
          line.BodyCn.replace('{0}', () => reply.text ?? '') : undefined
        return { ...g, history: message(g, id, line?.Speaker === 'pi', false, text), pending: g.pending.slice(1) }
      }
      if (g.phase === 'astra') {
        if (g.astra === 'human') return morning({ ...g, astra: undefined, scene: '', phase: 'free' }, c)
        if (g.astra === 'echo') return { ...g, astra: 'bought', pending: ['Astra_bought'], choices: ['Astra_plan'] }
        return g
      }
      if (g.phase === 'scene' && g.scene === 'Astra' && !g.choices.length) return night({ ...g, scene: '' }, c)
      if (g.phase === 'scene' && !g.choices.length)
        return g.resume === 'memory' ? playMemory(g, c) : finishScene(g, c, event.offlineRepeat)
      if (g.phase === 'headlines') return { ...g, phase: 'live', part: 2 }
      if (g.phase === 'years') return afterYears(g, c)
      if (g.phase === 'lastChoice') {
        const count = g.lastChoices ?? 0
        return intimacyCount(g) + count > 8 ? { ...g, phase: 'ending' } : { ...g, lastChoices: count + 1 }
      }
      if (g.phase === 'lastPosts') return { ...g, phase: g.ending === 'Ending_Healthy' ? 'ending' : 'closedFeed' }
      if (g.phase === 'closedFeed') return { ...g, phase: 'ending' }
      if (g.phase === 'privateFeed') {
        if (g.privateStep === 'blocked') return { ...g, phase: 'ending' }
        return { ...g, privateStep: privateSteps[g.privateStep ?? 'notice'] }
      }
      if (g.phase === 'interlude') return continueHorror(g, c)
      if (g.phase === 'promise') return finishPromise(g, c)
      if (g.phase === 'memory') return archiveDay(g, c, c.completed[g.day].nextDay ?? g.day + 1)
      if (g.phase === 'beforeStream') return { ...g, phase: 'transform', current: 'Haishin_Day0' }
      if (g.phase === 'goodnight') return { ...g, phase: 'nextDay' }
      if (g.phase === 'nextDay') return nextDay(g, c)
      if (g.phase === 'transform' && g.current === 'Yamihaishin_5') return {
        ...g, phase: 'beforeLastStream', events: [...g.events, 'Ending_Yami'],
        feed: addPosts(g, ...c.events.Ending_Yami.posts),
      }
      if (g.phase === 'transform' || g.phase === 'beforeLastStream') return {
        ...g, phase: 'live', streak: g.ending || g.current.startsWith('haishin_horror_') ? g.streak : Math.min(30, g.streak + 1),
      }
      if (g.phase === 'acting') {
        if (g.pats !== undefined) return g
        const next = settle(g, c.commands[g.current], c)
        if (g.current === 'OdekakeGinga') return conclude(next, c, next.ending)
        if (g.current === 'OdekakeZikka') {
          next.history = message(g, c.events.Action_OdekakeZikka.lines[0])
        } else if (g.current.startsWith('Odekake') && g.current !== 'OdekakeHospital') {
          const n = (g.day + g.part + g.log.length) % 5 + 1
          next.history = message(g, 'HangOut_LINE00' + n)
        }
        return next
      }
      break
    case 'letter':
      return sendLetter(g, event.text)
    case 'write':
      return replyText(g, c, event.text)
    case 'remind':
      return remindNeedy(g, event.lostFocus)
    case 'login':
      if (g.phase === 'login' && !g.pending.length &&
        [c.text.Password, c.text.Password.replace('lk', 'lik')].includes(event.password)) {
        return { ...g, phase: 'intro', pending: seq(2, 8), choices: ['Day0_JINE008_Option001', 'Day0_JINE008_Option002'] }
      }
      break
    case 'answer': {
      if (g.pending.length || !g.choices.includes(event.id)) return g
      const reply = { ...g, history: message(g, event.id, true), choices: [] }
      if (g.scene === 'Astra') return g.astraEnabled ? answerAstra(reply, event.id) : g
      if (g.phase === 'intro') return { ...reply, phase: 'beforeStream', pending: seq(9, 16) }
      if (g.phase === 'afterStream') return {
        ...reply, phase: 'goodnight', pending: [event.id.endsWith('001') ? 'Day0_JINE024' : 'Day0_JINE025', ...seq(26, 30)],
      }
      if (g.phase === 'morning') return { ...reply, phase: 'stamp', pending: seq(9, 9, 1) }
      if (g.phase === 'scene') return answerEvent(reply, c, event.id)
      break
    }
    case 'sticker':
      if (g.phase === 'astra') return verifyProducer(g, event.id)
      if (!g.pending.length && (g.phase === 'stamp' || g.phase === 'free' && !c.events[g.scene]?.input)) {
        return { ...g, phase: 'free', history: message(g, event.id, true, true) }
      }
      break
    case 'finalBroadcast':
      if (!canBroadcast(g) || !g.events.includes('ChipGet_Imbouron_6')) return g
      return { ...conclude({ ...g, choices: [] }, c, 'Ending_Kyouso'), phase: 'transform' }
    case 'command': {
      const cmd = c.commands[event.id]
      if (!cmd || !canUse(g, cmd) || !groups.some(group => actionIds(group, g, c).includes(cmd.Id))) return g
      const live = cmd.ParentAct === 'Haishin' && c.streams[event.id]
      if (event.delegate && !canDelegate(g, cmd)) return g
      if (event.alarm && (event.delegate || !canSetAlarm(g, cmd))) return g
      return { ...g, current: cmd.Id, phase: live ? 'transform' : 'acting', unlocked: [],
        history: medicineWarning(cmd.Id, g.stats.stress) ? message(g, 'Event_Badtrip_Sihan_JINE001') : g.history,
        medicineMovie: cmd.Id === 'OkusuriPsyche' ? clamp(Math.trunc(event.movie || 1), 1, 32) : undefined,
        astra: event.delegate ? (live ? 'script' : 'auto') : g.astra,
        shift: event.alarm ? { step: 'armed', minute: 0, night: false } : undefined,
        pats: cmd.Id === 'PlayIchatukuIchatuku' || cmd.Id === 'PlayIchatukuKizu' ? 0 : undefined,
        readCount: g.history.length, skippedMessage: hasUnread(g), choices: [], scene: '' }
    }
    case 'reaction':
    case 'control': {
      if (g.phase !== 'live') return g
      const stream = broadcastFor(g, c)
      const player = g.playback ?? initialPlayback
      const playback = controlLive(stream, g.current, player, event)
      if (playback === player) return g
      if (event.type === 'reaction' && playback.removed.length > player.removed.length && stream.cues[event.index].bad)
        return { ...g, playback, stats: { ...g.stats, stress: Math.max(0, g.stats.stress - 1) } }
      if (playback.pos >= reading(stream, g.current, playback).timeline.length)
        return transition(g, { type: 'finishLive' }, c)
      return { ...g, playback }
    }
    case 'finishLive':
      if (g.phase !== 'live') return g
      g = { ...g, playback: undefined }
      if (g.current.startsWith('haishin_horror_day')) return afterHorror(g)
      if (g.ending) return afterFinalStream(g, c)
      if (g.current === 'Yamihaishin_5') return conclude(settle(g, c.commands[g.current], c), c, 'Ending_Yami')
      if (g.current !== 'Haishin_Day0') return settle(g, c.commands[g.current], c)
      return {
        ...g, phase: 'result', before: g.stats,
        stats: { ...g.stats, followers: g.stats.followers + 1000, stress: g.stats.stress + 10 },
        actionPosts: ['Day0_Poketter_001'], published: 0, feed: addPosts(g, 'Day0_Poketter_001'),
      }
    case 'proceed': {
      if (g.phase !== 'result') return g
      g = { ...g, published: undefined }
      if (g.current === 'Haishin_Day0') return {
        ...g, phase: 'afterStream', pending: seq(17, 23),
        choices: ['Day0_JINE023_Oprtion001', 'Day0_JINE023_Oprtion002'],
      }
      if (g.ending) return conclude(g, c, g.ending)
      const part = g.part + c.commands[g.current].PassingTime
      let next = chipMessages(g, c, g.unlocked)
      if (g.current === 'OkusuriPsyche' && g.used.includes('Imbouron_5') && !g.events.includes('ChipGet_Imbouron_6')) {
        next = chipMessages({ ...next, events: [...g.events, 'ChipGet_Imbouron_6'] }, c, ['Imbouron_6'])
      }
      if (g.astraEnabled && g.astra === 'script') return askForComfort(next)
      if (part >= 3) return night(next, c)
      if (g.current === 'DarknessS1' || g.current === 'DarknessS2') {
        const current = 'Darkness_' + g.current.at(-1)
        return { ...next, part, current, resume: 'transform', phase: next.pending.length ? 'scene' : 'transform',
          stressMax: current === 'Darkness_2' ? 120 : g.stressMax, scene: 'ChipGet_' + current,
          events: [...next.events, 'ChipGet_' + current] }
      }
      next = { ...next, part, phase: 'free', current: '', unlocked: [] }
      if (part === 2) {
        const evening = enterNight(next, c, event.rare)
        if (evening !== next) return evening
      }
      const line = weekdayMessage(next, c)
      if (line && next.pending.length) next.pending = [...next.pending, line]
      else if (line) next.history = message(next, line)
      return next
    }
  }
  return g
}

export function lastPostIds(g: Game, c: Content) {
  if (g.phase === 'beforeLastStream') return c.events.Ending_Yami.posts
  if (g.ending === 'Ending_Jine') return ['Tweet_Midokumushi005']
  return c.events[g.events.includes('Ending_Normal/success') ? 'Ending_Normal/success' : g.ending].posts
}

