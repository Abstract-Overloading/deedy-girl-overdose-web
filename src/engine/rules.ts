import type { Command, Content } from '../content'
import type { Game } from './game'

export interface Stats { followers: number; stress: number; love: number; dark: number }
export type Group = 'stream' | 'play' | 'sleep' | 'meds' | 'net' | 'out'
export const groups: Group[] = ['stream', 'play', 'sleep', 'meds', 'net', 'out']
export const keys = ['followers', 'stress', 'love', 'dark'] as const
export const times = ['中午', '傍晚', '晚上']
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
export const format = (n: number) => n.toLocaleString('en-US')

// Each open sheet exposes only the commands for its own item.
export function medicineSheets(g: Game) {
  if (g.used.includes('Angel_5')) return []
  const level = Math.min(5, 1 + Math.floor(g.stats.dark / 20))
  const suffix = 'Y' + level
  return [
    ['OkusuriDaypassModerate', 'OkusuriDaypassOverdose' + suffix],
    ['OkusuriPuronModerate', 'OkusuriPuronOverdose' + suffix],
    ['OkusuriHipuronModerate', 'OkusuriHiPuronOverdose' + suffix],
    ['OkusuriHappa' + suffix],
    ['OkusuriPsyche'],
  ].slice(0, level)
}

// The inventory shows one card per genre, including empty and already-used slots.
export function streamSlots(g: Game, c: Content) {
  const latest = new Map<string, string>()
  for (const id of g.topics) {
    if (!c.commands[id]) continue
    const [genre, level] = id.split('_')
    if (+level > Number(latest.get(genre)?.split('_')[1] ?? 0)) latest.set(genre, id)
  }
  return Object.keys(c.unlocks).filter(id => id.endsWith('_1')).map(id => latest.get(id.slice(0, -2)) ?? '')
}

export function actionIds(group: Group, g: Game, c: Content): string[] {
  const { followers, love, dark } = g.stats
  const { part } = g
  const y = dark < 40 ? '12' : dark < 60 ? '3' : '45'
  switch (group) {
    case 'stream': return streamSlots(g, c).filter(id => id && !g.used.includes(id))
    case 'sleep': return [part === 0 && 'SleepToTwilight1', part < 2 && 'SleepToNight' + (2 - part),
      'SleepToTomorrow' + (3 - part)].filter((id): id is string => !!id)
    case 'play': return ['EntameGame', love < 40 ? 'PlayIchatukuTalk' : love >= 80 ? 'PlayIchatukuKizu' : 'PlayIchatukuIchatuku',
      g.high ? 'PlayKimeLove' : 'PlayMakeLove']
    case 'net': {
      const type = followers >= 10000 ? dark >= 60 ? 'F1Y45' : dark >= 40 ? 'F0Y45' : 'F1Y12'
        : dark >= 20 ? 'F0Y45' : 'F0Y12'
      return ['InternetPoketter' + (followers >= 100000 ? 'Poem' : type), 'InternetPoketterF0Y3',
        'InternetYoutube', 'Internet2chY' + y, 'InternetDeai2']
    }
    case 'meds': return medicineSheets(g).flat()
    case 'out': return c.places.filter(place => place.active ||
      (place.id === 'OdekakeGinga' && g.high && g.used.includes('Kaidan_5'))).map(place => place.id)
  }
}

export function canAct(g: Game) {
  const optional = g.phase === 'scene' && g.resume === 'free' && g.choices.length > 0
  return (g.phase === 'free' || optional) && !g.pending.length
}

export function canBroadcast(g: Game) {
  return canAct(g) && g.part === 2 && g.day >= (g.returnDay ?? 0)
}

export function canUse(g: Game, cmd: Command) {
  if (!canAct(g)) return false
  if (cmd.ParentAct === 'Haishin') return canBroadcast(g) && !g.events.includes('ChipGet_Imbouron_6') && g.topics.includes(cmd.Id) && !g.used.includes(cmd.Id)
  return true
}

export function followerFactors(g: Game, cmd: Command) {
  const live = cmd.ParentAct === 'Haishin'
  const b = g.bonus
  const factors: [string, number][] = []
  if (live) factors.push(['RenzokuHaishinCount', g.streak + 1])
  if (b.sns) factors.push(['SNSzizenKokutiBonus', 1.2])
  if (cmd.Id.startsWith('Game')) factors.push(['GameCountBonus', 1 + b.game / 2])
  if (/^(Otakutalk|AnimeTalk)/.test(cmd.Id)) factors.push(['CinePhillCountBonus', 1 + b.film / 2])
  if (/^(Yamihaishin|Darkness)/.test(cmd.Id)) factors.push(['OkusuriedCounter', 1 + b.drug / 2])
  if (/^(ASMR|Hnahaisin)/.test(cmd.Id)) factors.push(['OirokeCounter', 1 + b.charm / 2])
  if (live) factors.push(['DougaTVShabekuriCountBonus', Math.fround(1 + Math.fround(b.talk / 10))])
  if (live && b.penalty) factors.push(['Harumagedo', Math.fround(1 - Math.fround(b.penalty / 100))])
  return factors
}

function increment(g: Game, cmd: Command) {
  const { followers } = g.stats
  // Unity uses single precision between factors and integer division for the seed audience.
  const f = Math.fround
  const base = Math.min(f(f(Math.log10(Math.max(1, followers))) * 25), Math.floor(followers / 100))
  let x = f(cmd.FollowerDelta * base)
  for (const [, multiplier] of followerFactors(g, cmd)) x = f(x * f(multiplier))
  return Math.ceil(x)
}

export function predict(g: Game, cmd: Command): Stats {
  const s = g.stats
  const stress = g.used.includes('Angel_5') && cmd.ParentAct === 'Haishin' ? 0 : cmd.StressDelta
  return {
    followers: clamp(s.followers + increment(g, cmd), 0, 9999999),
    stress: clamp(s.stress + stress, 0, g.stressMax),
    love: clamp(s.love + cmd.FavorDelta, 0, g.loveMax),
    dark: clamp(s.dark + cmd.YamiDelta, 0, 100),
  }
}

export function learn(g: Game, c: Content, action: string) {
  const found: string[] = []
  for (const [id, requirement] of Object.entries(c.unlocks)) {
    if (!c.commands[id] || g.topics.includes(id)) continue
    const [genre, n] = id.split('_')
    const level = Number(n)
    if (level > 1 && !g.used.includes(genre + '_' + (level - 1))) continue
    if (genre === 'Angel' || id === 'PR_1' || requirement !== action) continue
    if (g.stats.followers < (topicGoals[level] ?? Infinity)) continue
    found.push(id)
  }
  return found
}

export const topicGoals = [0, 0, 0, 10000, 100000, 250000]
export const specialTopics: [string, number][] = [
  ['Angel_1', 10000], ['PR_1', 30000], ['Angel_2', 100000], ['Angel_3', 250000],
  ['Angel_4', 500000], ['Angel_5', 1000000], ['Angel_6', 1000000],
]

export function morningTopic(g: Game) {
  return specialTopics.find(([id, minimum]) => {
    if (g.stats.followers < minimum || g.topics.includes(id)) return false
    if (id === 'Angel_5') return g.stressMax === 100 && !g.used.includes('Angel_6')
    if (id === 'Angel_6') return g.stressMax === 120 && !g.used.includes('Angel_5')
    return true
  })?.[0]
}

export function endingAtNight(g: Game) {
  const { stress, love, dark } = g.stats
  if (stress >= 120) return 'Ending_Stressful'
  if (dark === 0) return 'Ending_Healthy'
  if (love === g.loveMax) return 'Ending_Sukisuki'
  if (love === 0) return 'Ending_Ntr'
  if (!g.events.includes('ChipGet_Imbouron_6') && g.log.filter(id => id === 'OkusuriPsyche').length >= 5) return 'Ending_Meta'
  return ''
}

export function calendarEnding(g: Game) {
  const { followers } = g.stats
  if (g.day === 10 && followers < 10000) return 'Ending_Jikka'
  if (followers >= 9999999) return 'Ending_Ideon'
  return ''
}

export function finalEnding(g: Game) {
  const { followers, love, dark } = g.stats
  if (g.events.includes('ChipGet_Imbouron_6')) return 'Ending_Kyouso'
  if (followers >= 1000000 && dark >= 80 && love >= 80 && g.used.includes('Angel_5')) return 'Ending_Grand'
  if (followers >= 1000000 && love >= 80) return 'Ending_Happy'
  if (followers >= 500000) return love >= 80 ? 'Ending_Normal' : 'Ending_Yarisute'
  if (dark >= 60) return love >= 60 ? 'Ending_Needy' : 'Ending_Sucide'
  return love >= 60 ? 'Ending_Work' : 'Ending_Bad'
}

