import type { Content, Scene } from '../content'
import type { Game } from './game'
import { calendarEnding, clamp, endingAtNight, finalEnding, keys, morningTopic } from './rules'
import { answerNeedy, letter, startNeedy } from './needy'
import { addPosts } from './social'
import { wakeWithAstra } from './astra'

function apply(g: Game, data: Scene): Game {
  const stats = { ...g.stats }
  const limits = { followers: 9999999, stress: g.stressMax, dark: 100, love: g.loveMax }
  for (const k of keys) stats[k] = clamp(stats[k] + (data.changes?.[k] ?? 0), 0, limits[k])
  const choices = Object.keys(data.choices ?? {}).flatMap(id => Array<string>(data.repeat ?? 1).fill(id))
  return { ...g, stats, pending: [...g.pending, ...data.lines], choices,
    feed: addPosts(g, ...data.posts) }
}

function scene(g: Game, c: Content, id: string, then: Game['resume'] = 'free'): Game {
  const data = c.events[id]
  const next = data ? apply(g, data) : g
  const waiting = next.pending.length > 0 || next.choices.length > 0
  return { ...next, scene: id, events: [...g.events, id], phase: waiting ? 'scene' : then, resume: then }
}

export function answerEvent(g: Game, c: Content, id: string): Game {
  if (g.ending === 'Ending_Needy') return answerNeedy(g, c, id)
  const branch = c.events[g.scene]?.choices?.[id]
  if (!branch) return g
  const next = apply(g, branch)
  if (g.scene === 'Event_Wishlist_day1') next.wish = Number(id.slice(-1))
  if (g.scene === 'Scenario_jikka') next.loveMax = 120
  if (g.scene === 'Event_Jisatumisui' && id === 'Event_Jisatumisui002_Option003')
    return { ...next, ending: 'Ending_Jisatu', resume: 'ending' }
  if (branch.next) return scene(next, c, branch.next, branch.next === 'Ending_Yarisute/eventContinue2' ? 'years' : g.resume)
  if (g.scene === 'Event_Dialog/eventContinue7') {
    const score = g.history.filter(m => m.fromMe && /^Event_Dialog_JINE\d+_Option001$/.test(m.id)).length
    const result = score > 6 ? 'Good' : score >= 3 ? 'Normal' : 'Bad'
    next.feed = addPosts(next, 'Event_Dialog_Tweet_' + result)
  }
  if (g.scene === 'Ending_Normal/quiz' && letter(g)?.slice(-3) === id.slice(-3))
    return scene(next, c, 'Ending_Normal/success', 'years')
  return next
}

export function replyText(g: Game, c: Content, text?: string): Game {
  if (g.phase !== 'free' || g.pending.length || !c.events[g.scene]?.input) return g
  const timed = g.scene === 'Event_Suki10' || g.scene === 'YamiHi_SukiHi_4'
  if (text === undefined) {
    if (!timed) return g
    return scene(g, c, g.scene + (g.scene === 'Event_Suki10' ? '/sent' : '/other'))
  }
  if (!text.trim()) return g
  const entry = { id: 'input', text, day: g.day, part: g.part }
  const next = { ...g, history: [...g.history, { ...entry, fromMe: true }] }
  if (g.scene === 'Event_Suki10') return next
  if (g.scene === 'Event_Pinojien') next.forumText = text
  if (g.scene === 'Event_Instead') next.feed = [{ ...entry, id: g.scene }, ...g.feed]
  const missed = g.scene === 'Event_Yandeiru/eventContinue3' &&
    !['愛してる', '我爱你', '사랑해'].includes(text) && !/i love you/i.test(text)
  return scene(next, c, g.scene + (missed ? '/other' : '/sent'))
}

const finalStreams: Record<string, string> = {
  Ending_DarkAngel: 'Ending_DarkAngel_haishin', Ending_Ginga: 'Ending_Ginga_haishin',
  Ending_Grand: 'Ending_Grand_haishin', Ending_Happy: 'Haishin_Happyend', Ending_Ideon: 'Ending_Ideon_haishin',
  Ending_Kyouso: 'Ending_kyouso_haishin', Ending_Meta: 'Ending_Meta_haishin',
  Ending_Ntr: 'Ending_Ntr_Haishin', Ending_Sucide: 'Ending_Sucide_haishin',
}

export const lastPostEndings = new Set(['Ending_Stressful', 'Ending_Normal', 'Ending_Jine', 'Ending_Bad', 'Ending_Healthy'])

export function conclude(g: Game, c: Content, ending: string): Game {
  const stream = finalStreams[ending]
  if (ending === 'Ending_Yami') {
    // Older saves can reach the end of this stream without the pre-show timeline.
    return g.events.includes(ending) ? { ...g, ending, phase: 'years' } : scene({ ...g, ending }, c, ending, 'years')
  }
  if (ending === 'Ending_Meta') return scene({ ...g, ending, current: stream }, c, ending, 'transform')
  if (ending === 'Ending_Lust') return scene({ ...g, ending }, c, ending, 'lastChoice')
  if (stream && c.streams[stream]) return scene({ ...g, current: stream, ending }, c, ending,
    ending === 'Ending_Ideon' || ending === 'Ending_Grand' ? 'headlines' : 'live')
  const next = scene({ ...g, ending }, c, ending, lastPostEndings.has(ending) ? 'lastPosts' : 'ending')
  if (ending === 'Ending_Work') return { ...next, pending: next.pending.slice(0, -1), choices: [], resume: 'years' }
  if (ending === 'Ending_Needy') return startNeedy(next)
  if (ending === 'Ending_Normal' && letter(g)) return scene(next, c, 'Ending_Normal/quiz', 'lastPosts')
  return next
}

export function afterYears(g: Game, c: Content): Game {
  if (g.ending === 'Ending_Work') {
    const work = c.events.Ending_Work
    return { ...g, phase: 'scene', resume: 'ending', pending: work.lines.slice(-1), choices: Object.keys(work.choices!) }
  }
  return { ...g, phase: g.ending === 'Ending_Normal' ? 'lastPosts' : 'ending' }
}

export function afterFinalStream(g: Game, c: Content): Game {
  if (g.ending === 'Ending_Grand') {
    const posts = c.tables.Tweet.filter(row => row.Id.startsWith('Ending_Grand_')).map(row => row.Id)
    return { ...apply(g, { lines: [], posts }), phase: 'ending' }
  }
  return scene(g, c, g.ending + '_AfterHaishin', g.ending === 'Ending_Happy' ? 'privateFeed' : 'ending')
}

export function finishScene(g: Game, c: Content, offline?: boolean): Game {
  if (g.scene === 'Ending_Happy' && offline) return conclude(g, c, 'Ending_NetShut')
  if (g.scene === 'Scenario_horror_day4_day/eventContinue1')
    return scene(g, c, 'Scenario_horror_day4_day_hakkyoed', 'interlude')
  if (g.resume === 'live') return { ...g, phase: 'live', part: 2 }
  if (g.resume === 'farewell') return { ...g, ending: 'Ending_Completed', phase: 'farewell' }
  return { ...g, phase: g.resume }
}

function horror(g: Game, c: Content): Game {
  const day = g.day - 24
  const name = 'Scenario_horror_day' + day + '_day'
  const next = scene({ ...g, current: 'haishin_horror_day' + day }, c, name, day <= 3 ? 'interlude' : 'live')
  // The first search interrupts the conversation before the player can reply.
  if (day === 1) return { ...next, pending: next.pending.slice(0, 3), choices: [] }
  return next
}

export function continueHorror(g: Game, c: Content): Game {
  if (g.scene.endsWith('_Afterhaisin')) return { ...g, phase: 'nextDay', part: 2 }
  if (g.day === 25) {
    const dialogue = c.events[g.scene]
    return { ...g, phase: 'scene', pending: dialogue.lines.slice(3), choices: Object.keys(dialogue.choices ?? {}), resume: 'live' }
  }
  return { ...g, phase: g.day === 28 ? 'transform' : 'live', part: 2 }
}

export function afterHorror(g: Game): Game {
  if (g.day === 29) return { ...g, phase: 'ending', ending: 'Ending_KowaiInternet' }
  if (g.day === 26 || g.day === 28)
    return { ...g, phase: 'interlude', scene: 'Scenario_horror_day' + (g.day - 24) + '_Afterhaisin' }
  return { ...g, phase: 'nextDay' }
}

export function finishPromise(g: Game, c: Content): Game {
  return scene(g, c, 'Action_Needy', 'ending')
}

export function chipMessages(g: Game, c: Content, topics: string[]): Game {
  let next = { ...g }
  for (const id of topics) {
    const data = c.events['ChipGet_' + id]
    if (data) next = apply(next, data)
  }
  return next
}

export function weekdayMessage(g: Game, c: Content) {
  if (g.stats.stress >= 80 || g.events.includes('ChipGet_Imbouron_6')) return
  const seen = new Set(g.history.map(m => m.id))
  const pool = c.tables.Line.filter(row => row.ParentId === 'weekday' && row.Speaker === 'ame' &&
    row.BodyCn && row.BodyCn !== 'N/A' && !seen.has(row.Id))
  const index = g.day * 17 + g.log.length * 7 + g.part + g.stats.love + g.stats.dark
  return pool[index % pool.length]?.Id
}

function daily(g: Game, c: Content): Game {
  const { dark, love, stress, followers } = g.stats
  if (stress >= 80) return g
  const groups: string[] = []
  for (const threshold of [20, 15, 10, 5]) if (dark < threshold) groups.push('YamiLow' + threshold)
  if (dark > 40 && love > 40) groups.push('YLHigh1')
  if (dark > 60 && love > 60) groups.push('YLHigh2')
  if (dark > 80 && love > 80) groups.push('YLHigh4')
  for (const [i, level] of [100000, 250000, 500000, 1000000].entries()) {
    if (followers <= level) continue
    if (g.stressMax >= 120) groups.push('SFHigh' + (i + 1))
    if (dark > 60 && i > 0) groups.push('YFHigh' + (i + 2))
  }
  if (followers > 500000) groups.push('FollowerHigh')
  if (followers < 100000) groups.push('FollowerLow')
  if (followers < 100000 && c.commands[g.log.at(-1) ?? '']?.ParentAct === 'Haishin') groups.push('FollowerLowAfterHaishin')
  if (love > 60) groups.push('LoveHigh')
  if (love < 20) groups.push('LoveLow')
  if (dark > 60) groups.push('YamiHigh')
  if (dark < 40) groups.push('YamiLow')
  if (stress > 60) groups.push('StressHigh')
  if (stress > 60 && g.log.slice(-3).includes('InternetPoketterF0Y3')) groups.push('StressHigh_egosa')
  if (stress < 20) groups.push('StressLow')
  if (followers > 10000 && !g.log.slice(-12).some(id => c.commands[id]?.ParentAct === 'Haishin')) groups.push('HaishinSiyou')
  // A given save and action history must select the same event on reload.
  const pool = groups.flatMap(k => c.pools[k] ?? []).filter(key => !g.events.includes(key))
  if (pool.length < 5) pool.push(...c.pools.heijouEvents.filter(key => !g.events.includes(key)))
  const index = (g.day * 17 + g.log.length * 7 + love + dark) >>> 0
  return pool.length ? scene(g, c, pool[index % pool.length]) : g
}

export function morning(g: Game, c: Content): Game {
  const { day, stats: { stress, love, followers } } = g
  if (g.returnDay === day) {
    const back = 'Event_hukkatu'
    g = { ...apply(g, c.events[back]), events: [...g.events, back], returnDay: undefined }
  }
  if (g.events.includes('ChipGet_Imbouron_6') && day < 30) return g
  if (g.used.includes('Angel_6')) return conclude(g, c, 'Ending_DarkAngel')
  if ((day === 25 && g.events.includes('ChipGet_Darkness_2') && stress >= 80) ||
    (day > 25 && day <= 29 && g.events.includes('Scenario_horror_day1_day'))) return horror(g, c)
  if (g.astraEnabled && g.astra === 'auto' && day < 30) return wakeWithAstra(g)
  if (g.astraEnabled && g.shift?.step === 'armed' && day < 30)
    return { ...g, phase: 'shift', shift: { ...g.shift, step: 'offer' } }
  if (day === 3) return scene(g, c, 'Scenario_Yachin')
  if (day === 5) return scene(g, c, 'Event_Wishlist_day1')
  if (day === 6 && g.wish) return scene(g, c, 'Event_Wishlist_day2_' + g.wish)
  if (day === 16 && g.events.includes('Event_LongLine')) return scene(g, c, 'YamiHi_SukiHi_3')
  if (day === 20) return scene(g, c, 'Event_Day20')
  if (day === 24 && love >= 80 && g.events.includes('Scenario_jikka'))
    return { ...g, phase: 'acting', current: 'OdekakeZikka' }
  if (day === 27 && followers >= 500000) return scene(g, c, 'Event_MV_shuroku')
  if (day === 29 && g.events.includes('Event_MV_shuroku')) return scene(g, c, 'Event_MV_koukai')
  if (day >= 30) return conclude(g, c, finalEnding(g))

  const first = g.events.includes('Status_Stress1_Day')
  if (!first && stress >= 80 && g.stressWarning) {
    return scene({ ...g, current: 'DarknessS1', stressWarning: false }, c, 'Status_Stress1_Day', 'acting')
  }
  if (first && g.stressMax === 100 && stress === 100) {
    return scene({ ...g, current: 'DarknessS2' }, c, 'Status_Stress2_Day', 'acting')
  }
  const next = { ...g, stressWarning: !first && stress >= 80 }
  const topic = morningTopic(next)
  if (topic && c.commands[topic]) {
    return scene({ ...next, topics: [...next.topics, topic], unlocked: [topic] }, c, 'ChipGet_' + topic)
  }
  return daily(next, c)
}

function nightEvent(g: Game) {
  const { day, stats: { followers, dark, love } } = g
  if (day === 8 && followers < 10000) return 'Scenario_Yachin_Aseri'
  if (day === 10) return 'Scenario_Achieved_Aim'
  if (day === 14) return 'Scenario_start_follower_' + (followers >= 100000 ? 'high' : 'low')
  const onTrack = g.events.includes('Scenario_start_follower_high') || g.events.some(id => id.startsWith('Scenario_happa_') && id.endsWith('ikeike'))
  if (day === 17) return 'Scenario_happa_' + (dark >= 60 ? 'yami' : 'ken') + (love >= 60 ? 'tora' : 'hate')
    + (onTrack || followers > 250000 ? 'ikeike' : '')
  if (day === 22) return 'Scenario_topstreamer_' + (followers >= 250000 ? 'yadakenjoikeike' : dark >= 60 ? 'trahappa' : 'trakenjo')
  if (day === 23 && love >= 80) return 'Scenario_jikka'
  if (day === 27) {
    if (followers < 1000000) return 'Scenario_topstreamer_' + (followers >= 500000 ? 'yadahappa' : 'yadakenjo')
    const variant = love < 80 ? 'yadahappakeike' : dark >= 60 ? 'trahappaikeike' : 'trakenjoikeike'
    return 'Scenario_topstreamer_' + variant + (onTrack ? '' : 'atonobi')
  }
  if (g.used.includes('Kaidan_5') && !g.events.includes('Event_OpenGinga')) return 'Event_OpenGinga'
  for (const n of [150, 300, 500]) {
    const id = 'Event_' + n + 'mil'
    if (followers >= n * 10000 && !g.events.includes(id)) return id
  }
  return ''
}

// These conditions are checked on entering the night slot. A command that
// advances straight to the next day only runs the calendar events below.
export function enterNight(g: Game, c: Content, rare = false): Game {
  const ending = endingAtNight(g)
  if (rare && g.stats.dark === 100 && !['Ending_Stressful', 'Ending_Sukisuki'].includes(ending))
    return { ...g, phase: 'omen', pending: [], choices: [] }
  return ending ? conclude(g, c, ending) : g
}

export function night(g: Game, c: Content): Game {
  if (g.day === 23) {
    const { love } = g.stats
    g = { ...g, diary: love < 20 ? 4 : love < 40 ? 3 : love < 80 ? 2 : 1 }
  }
  const ending = g.ending || calendarEnding(g)
  if (ending && ending !== 'Ending_Ideon') return conclude(g, c, ending)
  if (g.day === 15) {
    const { dark, love } = g.stats
    if (dark < 60 || love < 60) return scene(g, c, 'Event_Dialog', 'nextDay')
    const id = 'Event_LongLINE00' + (1 + (g.slot + g.log.length + dark + love) % 5)
    return scene({ ...g, pending: [...g.pending, id], events: [...g.events, 'Event_LongLine'] },
      c, 'Scenario_trauma_bimyou', 'nextDay')
  }
  const id = nightEvent(g)
  if (id) return scene(g, c, id, 'nextDay')
  if (ending) return conclude(g, c, ending)
  return { ...g, phase: g.pending.length ? 'scene' : 'nextDay', resume: 'nextDay', scene: '' }
}

