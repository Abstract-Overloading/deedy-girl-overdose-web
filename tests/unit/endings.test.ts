import { describe, expect, it, beforeAll } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { indexContent, type Content } from '../../src/content'
import { archiveDay, newGame, transition, type Game, type GameEvent } from '../../src/engine/game'
import { actionIds, canAct, groups } from '../../src/engine/rules'
import { checkpoint, restoreSaves, rewind, type Slot } from '../../src/engine/save'
import { enterNight, morning } from '../../src/engine/events'
import { astraEnding, canTryAstra } from '../../src/engine/astra'
import { shiftEnding } from '../../src/engine/shift'
import { broadcastFor } from '../../src/engine/broadcast'

const root = 'local-content/game/'
const data = (name: string) => JSON.parse(readFileSync(root + name + '.json', 'utf8'))
let c: Content

// Routes use actual desktop actions, including the follower and time restrictions.
// A parent action picks the available variant for that point in the route.
const repeat = (n: number, ...ids: string[]) => Array.from({ length: n }, () => ids).flat()
const video = 'InternetYoutube', game = 'EntameGame', post = 'InternetPoketter', forum = 'Internet2ch'
const play = 'PlayIchatuku', date = 'InternetDeai', love = 'PlayMakeLove'
const first = 'OkusuriDaypassOverdose', third = 'OkusuriHiPuronOverdose', fourth = 'OkusuriHappa', last = 'OkusuriPsyche'
const opening = [game, post, 'Imbouron_1', game, post, 'Imbouron_2', game, video, 'Gamejikkyou_1',
  'OdekakeAkihabara', 'Gamejikkyou_2']
const rising = [...opening, game, post, 'Gamejikkyou_3', game, post, 'Angel_1',
  game, video, 'Imbouron_3', 'OdekakeNakano', 'Gamejikkyou_4']
const million = [...rising, game, post, 'Gamejikkyou_5']
const rest = [...million, ...repeat(18, video)]
const angel = [...opening, game, post, 'Gamejikkyou_3', play, play, 'Angel_1', game, video, 'Imbouron_3',
  'OdekakeNakano', 'Gamejikkyou_4', play, play, 'Angel_3', game, post, 'Gamejikkyou_5']
const happy = [...angel, love, 'Angel_4', love, 'Angel_5']
const routes: Record<string, string[]> = {
  Grand: [...angel, third, 'Angel_4', third, video, fourth, video, fourth, video, fourth, 'Angel_5', love, love],
  Happy: happy,
  Meta: [...opening, ...repeat(8, first), ...repeat(5, last)],
  Normal: [...rising, video, video, 'PR_1', love, 'Angel_3', love, 'Zatudan_1', love],
  Bad: [...opening, date, video, date, video],
  Work: [...opening, ...repeat(4, play)],
  Needy: [...opening, ...repeat(9, game), ...repeat(9, first)],
  Yami: [...opening, first, 'Yamihaishin_1', 'InternetPoketterEgosa', video, 'Yamihaishin_2', play, play,
    'Yamihaishin_3', 'SleepToTomorrow', 'SleepToTomorrow', third, 'Yamihaishin_4', fourth, 'Yamihaishin_5'],
  Av: [...opening, game, video, 'Imbouron_3', game, post, 'Angel_1', play, play, 'Hnahaisin_1', love,
    'Hnahaisin_2', video, video, 'Hnahaisin_3', 'OdekakeShibuya', 'Hnahaisin_4', love, 'Hnahaisin_5'],
  Healthy: ['OdekakeHospital', 'OdekakeHospital'],
  Lust: [...repeat(6, date, love), love],
  Ntr: repeat(4, date),
  Sukisuki: [...opening, ...repeat(11, play)],
  Stressful: [...million, post, post, 'Zatudan_1', post, post, 'PR_1', post, post],
  Sucide: [...opening, ...repeat(9, first)],
  Jine: repeat(13, post),
  KowaiInternet: [...million, ...repeat(6, post, post, post, post, post, video)],
  Yarisute: million,
  Kyouso: [...rest, ...repeat(8, first), last, 'Imbouron_4', last, 'Imbouron_5', last],
  Jisatu: [...opening, ...repeat(9, first)],
  Jikka: [],
  Ginga: [...rest, forum, video, 'Kaidan_1', forum, video, 'Kaidan_2', 'OdekakeIchigaya', 'Kaidan_3',
    post, video, 'Kaidan_4', forum, video, 'Kaidan_5', first, 'OdekakeGinga'],
  DarkAngel: [...million, game, game, 'Angel_4', game, game, 'Angel_6'],
  Ideon: [...happy, date, 'PR_1', video, video, 'PR_2',
    game, post, 'PR_3', play, play, 'PR_4', 'InternetPoketterEgosa', post, 'PR_5', date, 'Hnahaisin_1', love,
    'Hnahaisin_2', video, post, 'Hnahaisin_3', 'OdekakeShibuya', 'Hnahaisin_4'],
  NetShut: happy,
}

function run(g: Game, e: GameEvent) {
  return transition(g, e, c)
}

function next(g: Game, offlineRepeat = false) {
  return run(g, { type: 'advance', offlineRepeat })
}

function read(g: Game) {
  while (g.pending.length) g = next(g)
  return g
}

function answer(g: Game, i: number) {
  return read(run(g, { type: 'answer', id: g.choices[i] }))
}

function playRoute(name: string): Game {
  let g = newGame(1)
  const route = [...routes[name]]
  const broadcasts: string[] = []
  for (let n = 0; n < 1200 && g.phase !== 'ending'; n++) {
    if (name !== 'Jine' || g.day === 1) g = run(g, { type: 'seen' })
    if (g.pending.length) g = next(g)
    else if (g.choices.length && !(name === 'Jine' && canAct(g))) {
      const i = name === 'Jisatu' && g.scene === 'Event_Jisatumisui' ? 2 : 0
      g = run(g, { type: 'answer', id: g.choices[i] })
    } else if (g.phase === 'login') g = run(g, { type: 'login', password: c.text.Password })
    else if (g.phase === 'stamp') g = run(g, { type: 'sticker', id: 'ok' })
    else if (g.pats !== undefined) g = run(g, { type: 'pat' })
    else if (g.phase === 'live') {
      expect(c.streams[g.current].cues.length).toBeGreaterThan(0)
      broadcasts.push(g.current)
      g = run(g, { type: 'finishLive' })
    } else if (g.phase === 'result') g = run(g, { type: 'proceed' })
    else if (canAct(g)) {
      const want = route.shift() ?? video
      const ids = groups.flatMap(group => actionIds(group, g, c))
      const id = ids.find(key => key === want || c.commands[key].ParentAct === want)
      if (!id) throw new Error('Day ' + g.day + ' 无法执行 ' + want)
      g = run(g, { type: 'command', id })
      expect(canAct(g), id).toBe(false)
    } else g = next(g, name === 'NetShut')
  }
  if (name === 'KowaiInternet') expect(broadcasts.slice(-5)).toEqual([1, 2, 3, 4, 5].map(n => 'haishin_horror_day' + n))
  if (name === 'Happy') expect(broadcasts.at(-1)).toBe('Haishin_Happyend')
  if (name === 'NetShut') expect(broadcasts).not.toContain('Haishin_Happyend')
  return g
}

describe.skipIf(!existsSync(root + 'story.json'))('结局与存档', () => {
  beforeAll(() => { c = indexContent(data('tables'), data('story'), data('animations'), data('pictures')) })

  it('收集条件只包含 24 格，另外覆盖两条特殊路线', () => {
    const tested = Object.keys(routes).map(name => 'Ending_' + name)
    expect(new Set(tested)).toEqual(new Set([...c.endingOrder, 'Ending_NetShut']))
    expect(new Set([...tested, 'Ending_Completed'])).toEqual(new Set(c.tables.Ending.map(row => row.Id)))
    expect(new Set([...tested, 'Ending_Completed', astraEnding.Id, shiftEnding.Id])).toEqual(new Set(Object.keys(c.endings)))
    expect(c.endingOrder).not.toContain(astraEnding.Id)
    expect(c.endingOrder).not.toContain(shiftEnding.Id)
  })

  it('原版模式默认关闭代班入口，委托、开场白和验证也不能绕过开关', () => {
    const original: Game = { ...newGame(1), day: 2, part: 0, phase: 'free', pending: [],
      history: [{ day: 2, part: 0, sticker: true, fromMe: true, id: 'love' }] }
    const search = next(run(original, { type: 'command', id: 'InternetPoketterF0Y3' }))
    expect(canTryAstra(search)).toBe(false)
    expect(run(search, { type: 'astra', action: 'trial' })).toBe(search)
    const stale: Game = { ...original, astra: 'standby' }
    expect(run(stale, { type: 'command', id: 'SleepToTomorrow3', delegate: true })).toBe(stale)
    expect(broadcastFor({ ...original, astra: 'script', current: 'Zatudan_1' }, c).cues[0].id).not.toBe('Astra_open')
    const verify: Game = { ...original, phase: 'astra', astra: 'verify' }
    expect(run(verify, { type: 'astra', action: 'verify' })).toBe(verify)
    expect(run(verify, { type: 'sticker', id: 'love' })).toBe(verify)
    expect(morning({ ...original, astra: 'auto' }, c).phase).not.toBe('astra')
  })

  it('旧档按剧情归类，日初与最新进度同模式，旧副本不会覆盖重开进度', () => {
    const legacy = (day: number, extra: Partial<Game> = {}) => {
      const g = { ...newGame(1), day, ...extra }
      Reflect.deleteProperty(g, 'astraEnabled')
      return g
    }
    const plain = checkpoint(undefined, legacy(8))
    const old = checkpoint(checkpoint(undefined, legacy(1)), legacy(4, { phase: 'astra', astra: 'verify' }))
    const both = restoreSaves([plain, old])
    expect(both.original[1].latest).toMatchObject({ day: 8, astraEnabled: false })
    expect(both.extra[1].latest).toMatchObject({ day: 4, astraEnabled: true, astra: 'verify' })
    expect(rewind(both.extra[1], 1).latest.astraEnabled).toBe(true)
    const after = checkpoint(undefined, legacy(6, { history: [{ id: 'Astra_back', day: 4, part: 0 }] }))
    expect(restoreSaves([after]).extra[1].latest.day).toBe(6)
    const fresh = checkpoint(undefined, newGame(1, true))
    for (const order of [[old, fresh], [fresh, old]]) expect(restoreSaves(order).extra[1]).toEqual(fresh)
  })

  it('Astra 只接受实际搜索后的委托，普通开播和亲自安慰均可避开结局', () => {
    const start: Game = { ...newGame(1, true), day: 2, part: 1, phase: 'free', pending: [],
      history: [{ day: 2, part: 0, sticker: true, fromMe: true, id: 'love' }] }
    const trial = { type: 'astra', action: 'trial' } as const
    const plan = { type: 'command', id: 'Zatudan_1', delegate: true } as const
    expect(run(start, trial)).toBe(start)
    const result = next(run(start, { type: 'command', id: 'InternetPoketterF0Y3' }))
    expect(canTryAstra(result)).toBe(true)
    expect(canTryAstra({ ...result, slot: 0 })).toBe(false)
    expect(canTryAstra({ ...result, history: [] })).toBe(false)
    expect(run(run(result, trial), trial).astra).toBeUndefined()
    const normal = run(read(run(result, { type: 'proceed' })), { type: 'seen' })
    expect(run(normal, plan)).toBe(normal)
    const evening = run(read(run(run(result, trial), { type: 'proceed' })), { type: 'seen' })
    const personal = next(run(evening, { ...plan, delegate: false }))
    expect(broadcastFor(personal, c).cues[0].id).not.toBe('Astra_open')
    const live = next(run(evening, plan))
    expect(broadcastFor(live, c).cues[0].id).toBe('Astra_open')
    expect(broadcastFor(structuredClone(live), c)).toEqual(broadcastFor(live, c))
    const ask = read(run(run(live, { type: 'finishLive' }), { type: 'proceed' }))
    expect(ask.choices).toEqual(['Astra_me', 'Astra_comfort'])
    expect(canAct(ask)).toBe(false)
    expect(next(answer(ask, 0)).astra).toBeUndefined()
    const day3 = next(next(answer(ask, 1)))
    expect(day3).toMatchObject({ day: 3, scene: 'Scenario_Yachin', astra: 'standby' })
    expect(day3.history.find(m => m.id === 'Astra_comfort')?.auto).toBe(true)
  })

  it('整天秒回后可以用首枚表情取回身份，回档后也能让 Astra 复制表情并走到续费', () => {
    const noon: Game = { ...newGame(2, true), day: 3, part: 0, phase: 'free', pending: [], astra: 'standby',
      history: ['zzz', 'ok'].map(id => ({ day: 2, part: 0, sticker: true, fromMe: true, id })) }
    const sleep = { type: 'command', id: 'SleepToTomorrow3', delegate: true } as const
    const verify = { type: 'astra', action: 'verify' } as const
    const renew = { type: 'astra', action: 'renew' } as const
    const wake = (g: Game, delegate: boolean) => {
      const night = read(run(next(run(g, { ...sleep, delegate })), { type: 'proceed' }))
      return next(night.phase === 'scene' ? next(night) : night)
    }
    expect(run(noon, verify)).toBe(noon)
    expect(run(noon, renew)).toBe(noon)
    expect(run(noon, { ...sleep, id: 'SleepToNight2' })).toBe(noon)
    expect(wake(noon, false).phase).not.toBe('astra')
    const start = wake(noon, true)
    expect(start).toMatchObject({ day: 4, phase: 'astra', astra: 'verify' })
    expect(run(start, verify)).toBe(start)
    const wrong = read(run(read(start), { type: 'sticker', id: 'ok' }))
    expect(wrong.astra).toBe('verify')
    const human = next(read(run(wrong, { type: 'sticker', id: 'zzz' })))
    expect(human.astra).toBeUndefined()
    expect(human.ending).toBe('')
    expect(human.scene).toBe(wake(noon, false).scene)
    const save = checkpoint(checkpoint(checkpoint(undefined, noon), start), human)
    const reset = rewind(structuredClone(save), 4)
    const echo = run(read(reset.latest), verify)
    expect(echo.history.at(-1)).toMatchObject({ auto: true, sticker: true, id: 'zzz' })
    expect(run(echo, verify)).toBe(echo)
    const bought = read(next(read(echo)))
    const features = answer(bought, 0)
    const bill = run(features, { type: 'answer', id: 'Astra_role' })
    expect(run(bill, renew)).toBe(bill)
    const final = run(read(structuredClone(bill)), renew)
    expect(final).toMatchObject({ phase: 'ending', ending: 'Ending_Astra', pending: [], choices: [] })
    expect(final.history.slice(-5).map(m => c.lines[m.id].BodyCn)).toEqual([
      'P酱，我买了个 GPT 账号！', '用来写直播企划吗？', '它会写企划，会安慰我，还能24小时秒回我的消息。', '那我以后负责什么？', '续费。',
    ])
    expect(rewind(save, 3).latest).toEqual(noon)
    expect(run(final, renew)).toBe(final)
  })

  it.each(Object.keys(routes))('从新存档通过玩家操作抵达 %s', name => {
    const final = playRoute(name)
    expect(final.phase).toBe('ending')
    expect(final.ending).toBe('Ending_' + name)
    expect(final.choices).toHaveLength(0)
    expect(final.pending).toHaveLength(0)
    for (const row of final.feed) if (!c.tweets[row.id]) throw new Error(row.id)
    for (const m of final.history)
      if (!m.sticker && !m.text && !c.lines[m.id] && !c.commands[m.id]) throw new Error(m.id)
    if (name === 'Av') expect(final.feed.filter(p => p.id.startsWith('Ending_AV'))).toHaveLength(1)
    if (name === 'Lust') {
      expect(final.log.filter(id => id === love)).toHaveLength(7)
      expect(final.lastChoices).toBe(2)
      expect(final.feed.filter(p => c.tweets[p.id].CommandID === 'Yaru_sex')).toHaveLength(6)
    }
    if (name === 'Ideon') expect(final.stats.followers).toBe(9999999)
    if (name === 'Yami') expect(final.feed.filter(p => p.id === 'Event_hukkatu_001')).toHaveLength(1)
    if (name === 'Kyouso') expect(final.feed.map(p => p.id)).toContain('Scenario_gedatsu_Tweet001')
  })

  it.each([0, 1])('Meta 等待每次有效回复，最后选项 %i 可以继续到结局', last => {
    const g = { ...newGame(1), day: 12, part: 2, pending: [], log: Array(5).fill('OkusuriPsyche') }
    const queued = enterNight({ ...g, pending: ['HangOut_LINE001'] }, c)
    expect(queued.phase).toBe('scene')
    const pre = next(read(queued))
    expect(pre.history.at(-1)?.id).toBe('HangOut_LINE001')
    expect(pre.phase).toBe('transform')
    let live = next(pre)
    expect(live.phase).toBe('live')
    const answers: number[] = []
    for (const cue of c.streams[live.current].cues) {
      const step = { type: 'control', control: 'step' } as const
      if (cue.choices) {
        answers.push(cue.choices.length)
        expect(run(live, step)).toBe(live)
        expect(run(live, { ...step, choice: 'invalid' })).toBe(live)
        live = run(structuredClone(live), { ...step, choice: cue.choices[last] ?? cue.choices[0] })
      } else live = run(live, step)
    }
    expect(answers).toEqual([1, 1, 2])
    expect(live.phase).toBe('ending')
    expect(live.ending).toBe('Ending_Meta')
    expect(live.streak).toBe(g.streak)
  })

  it('Data0 依照日程跳转，恢复日初和中途存档后都能看到告别', () => {
    let game = archiveDay(newGame(0), c)
    let save: Slot | undefined
    for (let n = 0; n < 100 && game.phase !== 'farewell'; n++) {
      save = checkpoint(save, game)
      const before = structuredClone(game)
      if (game.phase === 'memory' && game.day > 1) {
        expect(game.current).toBe(c.completed[game.day].stream)
        expect(game.log.slice(-1)).toEqual([game.current])
      }
      game = next(structuredClone(save.latest))
      expect(save.latest).toEqual(before)
    }
    expect(game.phase).toBe('farewell')
    expect(game.ending).toBe('Ending_Completed')
    expect(Object.keys(save!.days).map(Number)).toEqual([...Array.from({ length: 22 }, (_, i) => i + 1), 30])
    expect(game.used).toHaveLength(21)
    expect(game.slot).toBe(0)
    expect(game.history.slice(-4).map(m => m.id)).toEqual(c.completed[30].lines)
    const day = save!.days[22]
    expect(next(next(read(day))).day).toBe(30)
  })

  it('回忆题按第一次出门和旧消息核对，读档不洗牌，长信和短回复分别进入两种收尾', () => {
    const g: Game = { ...newGame(1), day: 30, pending: [], phase: 'free', part: 0,
      log: ['EntameGame', 'OdekakeNakano', 'OdekakeAkihabara', 'PlayMakeLove'],
      history: [{ id: 'Event_LongLINE004', day: 15, part: 2 }],
      stats: { followers: 32100, stress: 15, love: 70, dark: 78 } }
    const start = read(morning(g, c))
    const dates = answer(start, 2)
    expect(dates.choices).toEqual(answer(structuredClone(start), 2).choices)
    expect(new Set(dates.choices).size).toBe(4)
    const index = dates.choices.indexOf('OdekakeNakano')
    expect(index).toBeGreaterThanOrEqual(0)
    expect(next(answer(dates, (index + 1) % 4)).phase).toBe('ending')
    const recall = answer(answer(dates, index), 0)
    expect(recall.choices).toHaveLength(5)
    const letter = next(answer(recall, 3))
    expect(letter.phase).toBe('letter')
    expect(next(read(run(letter, { type: 'letter', text: '糖糖' }))).phase).toBe('ending')
    expect(next(read(run(letter, { type: 'letter', text: '好'.repeat(100) }))).phase).toBe('ending')
    const promise = next(read(run(letter, { type: 'letter', text: '糖糖' + '好'.repeat(98) })))
    expect(promise.phase).toBe('promise')
    const final = next(promise)
    expect(final.phase).toBe('ending')
    expect(final.feed).toHaveLength(2)
    expect(final.ending).toBe('Ending_Needy')
  })

  it('极低概率的夜间事件不占用一个收集格，不覆盖压力上限结局', () => {
    const g = newGame(1)
    g.stats.dark = 100
    const result = enterNight(g, c, true)
    expect(result.phase).toBe('omen')
    expect(result.ending).toBe('')
    g.stats.stress = 120
    expect(enterNight(g, c, true).ending).toBe('Ending_Stressful')
  })
})
