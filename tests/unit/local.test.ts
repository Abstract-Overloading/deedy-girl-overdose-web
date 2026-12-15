import { describe, it, expect, beforeAll } from 'vitest'
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { indexContent, validText, type Content, type Scene } from '../../src/content'
import { newGame, transition, actionPosts, previewStats, lastPostIds, type Game } from '../../src/engine/game'
import { actionIds, groups, learn, medicineSheets, streamSlots } from '../../src/engine/rules'
import { addPosts, audience, cards, postQueue, publicUpdates, reactions } from '../../src/engine/social'
import { morning, night } from '../../src/engine/events'
import { shiftEnding, type ShiftAction } from '../../src/engine/shift'
import { medicines } from '../../src/engine/medicine'
import { broadcastFor, broadcastMusic, celebration, characterDelay, controlLive, cueDuration, hasEndCard, initialPlayback, mainLoopMusic, openingSpeed, reading } from '../../src/engine/broadcast'
import { albumFolders, albumImages } from '../../src/engine/album'
import { checkpoint, rewind } from '../../src/engine/save'
import { campaignDay } from '../campaign'

const root = 'local-content/game/'
const data = (name: string) => JSON.parse(readFileSync(root + name + '.json', 'utf8'))
let c: Content

function day(n: number): Game {
  return { ...newGame(1), day: n, phase: 'free', pending: [], part: 0,
    stats: { followers: 1001, love: 40, stress: 15, dark: 15 } }
}
function drain(g: Game): Game {
  for (let i = 0; i < 100; i++) {
    if (!g.pending.length && (g.phase !== 'scene' || g.choices.length)) return g
    g = transition(g, { type: 'advance' }, c)
  }
  throw new Error('剧情未结束 ' + g.scene)
}
function command(g: Game, id: string) {
  const busy = transition(g, { type: 'command', id }, c)
  const acted = transition(busy, { type: 'advance' }, c)
  const result = acted.phase === 'live' ? transition(acted, { type: 'finishLive' }, c) : acted
  expect(result.phase, id).toBe('result')
  expect(transition(result, { type: 'finishLive' }, c)).toBe(result)
  return drain(transition(result, { type: 'proceed' }, c))
}

describe.skipIf(!existsSync(root + 'story.json'))('玩家本地资源集成', () => {
  beforeAll(() => { c = indexContent(data('tables'), data('story'), data('animations'), data('pictures')) })

  it('打卡闹钟只允许在同人档睡到明天时设置，不会劫持原结局或 Astra', () => {
    const sleep = { type: 'command', id: 'SleepToTomorrow3', alarm: true } as const
    const enabled = { ...day(2), astraEnabled: true }
    for (const g of [day(2), { ...enabled, day: 1 }, { ...enabled, day: 29 }, { ...enabled, slot: 0 },
      { ...enabled, astra: 'standby' as const }, { ...enabled, events: ['ChipGet_Imbouron_6'] }]) {
      expect(transition(g, sleep, c)).toBe(g)
    }
    expect(transition(enabled, { ...sleep, id: 'SleepToNight2' }, c)).toBe(enabled)
    expect(transition(enabled, { ...sleep, alarm: false }, c).shift).toBeUndefined()
    for (const part of [0, 1, 2]) {
      const g = transition({ ...enabled, part }, { ...sleep, id: 'SleepToTomorrow' + (3 - part) }, c)
      expect(g.shift?.step).toBe('armed')
    }
    expect(c.endingOrder).not.toContain(shiftEnding.Id)
  })

  it('同一晚四个结果互斥，重试不重复睡觉，私聊线照常收到第 3 天的房租邮件', () => {
    let g = transition({ ...day(2), astraEnabled: true }, { type: 'command', id: 'SleepToTomorrow3', alarm: true }, c)
    g = transition(g, { type: 'advance' }, c)
    g = drain(transition(g, { type: 'proceed' }, c))
    g = transition(g, { type: 'advance' }, c)
    expect(g).toMatchObject({ phase: 'shift', shift: { step: 'offer' }, day: 3 })
    const play = (start: Game, ...actions: ShiftAction[]) =>
      actions.reduce((s, action) => transition(s, { type: 'shift', action }, c), start)
    expect(play(g, 'finish', 'work', 'punch')).toBe(g)
    const early = play(g, 'take', 'wake', 'punch')
    expect(early.shift?.step).toBe('warning')
    const earlySlip = play(early, 'leaveEarly', 'receipt')
    expect(play(earlySlip, 'inbox')).toBe(earlySlip)
    const onTime = play(earlySlip, 'undoNight', 'decline', 'wake', 'punch', 'receipt')
    expect(onTime.shift).toEqual({ step: 'slip', night: false, minute: 0 })
    const late = play(onTime, 'undoTime', 'snooze', 'punch', 'receipt')
    expect(late.shift).toEqual({ step: 'slip', night: false, minute: 5 })
    expect(play(late, 'inbox')).toBe(late)
    const full = play(early, 'snooze', 'punch', 'receipt')
    expect(play(late, 'undoNight', 'take', 'wake', 'snooze', 'punch', 'receipt')).toEqual(full)
    const breakfast = play(full, 'inbox', 'private')
    const resumed = play(breakfast, 'resume')
    expect(resumed).toMatchObject({ day: 3, part: 0, scene: 'Scenario_Yachin', stats: g.stats, log: g.log })
    expect(resumed.shift).toBeUndefined()
    const badge = play(breakfast, 'inbox', 'work')
    expect(play(badge, 'finish')).toMatchObject({ phase: 'ending', ending: shiftEnding.Id, day: 3, stats: g.stats, log: g.log })
    expect(play({ ...badge, astraEnabled: false }, 'finish').ending).toBeFalsy()
  })

  it('对话分支等待自由输入，代发的文字只写入当日游戏记录', () => {
    const text = '今天见！ $& {0} <b>阿P</b>'
    const write = (g: Game) => drain(transition(g, { type: 'write', text }, c))
    const ask = (scene: string) => ({ ...day(9), scene })
    expect(write(ask('Event_Instead')).feed[0]).toEqual({ id: 'Event_Instead', text, day: 9, part: 0 })
    const forum = write(ask('Event_Pinojien'))
    expect(forum.forumText).toBe(text)
    expect(forum.history.at(-1)?.text).toContain(text)
    expect(transition({ ...forum, phase: 'nextDay' }, { type: 'advance' }, c).forumText).toBeUndefined()
    expect(write(ask('Event_Test')).history.at(-1)?.text).toContain(text)
    const second = write(ask('Event_Kurorekishi'))
    expect(c.events[second.scene].input).toBe(true)
    const third = write(structuredClone(second))
    expect(third.choices).toHaveLength(3)
    expect(write(third)).toBe(third)
    const done = drain(transition(third, { type: 'answer', id: third.choices[1] }, c))
    expect(done.stats.stress).toBe(13)
    expect(done.history.filter(m => m.id === 'input')).toHaveLength(2)
  })

  it('追问、三条相同选项和限时回应的两个分支不会混入彼此的台词', () => {
    const write = (g: Game, text?: string) => drain(transition(g, { type: 'write', text }, c))
    const ask = { ...day(10), scene: 'YamiHi_SukiHi_4' }
    expect(write(ask, '我在').stats.stress).toBe(13)
    expect(write(ask).stats.stress).toBe(17)
    expect(write(ask).history.map(m => m.id)).toEqual(c.events['YamiHi_SukiHi_4/other'].lines)
    const list = write({ ...ask, scene: 'Event_Suki10' }, '一')
    expect(write(list, '二').scene).toBe('Event_Suki10')
    expect(write(list).stats.stress).toBe(14)
    for (const scene of ['Event_Yandeiru', 'Event_Yutabon']) {
      let g: Game = { ...day(8), scene, phase: 'scene', choices: Object.keys(c.events[scene].choices!) }
      for (let i = 0; i < 3; i++) g = drain(transition(g, { type: 'answer', id: g.choices[0] }, c))
      if (scene === 'Event_Yutabon') {
        expect(g.choices).toEqual(Array(3).fill('Event_Yutabon004_Option001'))
        expect(drain(transition(g, { type: 'answer', id: g.choices[1] }, c)).phase).toBe('free')
      } else {
        expect(write(g, '我爱你').history.at(-1)?.id).toBe('Event_Yandeiru014')
        expect(write(g, '其他').history.at(-1)?.id).toBe('Event_Yandeiru015')
      }
    }
  })

  it('进入晚上时判定属性结局，直接过夜时仍判定房租期限', () => {
    const g = day(2)
    g.stats.dark = 2
    expect(command(g, 'SleepToNight2').ending).toBe('Ending_Healthy')
    expect(command(g, 'SleepToTomorrow3').ending).toBe('')
    expect(command({ ...g, day: 10 }, 'SleepToTomorrow3').ending).toBe('Ending_Jikka')
  })

  it('Healthy 和 Bad 的推博逐条显示，读档后仅 Bad 出现屏蔽页', () => {
    const g = day(2)
    g.stats.dark = 2
    const healthy = command(g, 'SleepToNight2')
    const bad = drain(morning(day(30), c))
    expect(lastPostIds(healthy, c)).toEqual(['Ending_Kenjou_Tweet001', 'Ending_Kenjou_Tweet002', 'Ending_Kenjou_Tweet003'])
    expect(lastPostIds(bad, c)).toEqual(['Ending_bad_ura', 'Ending_bad_omote'])
    for (const start of [healthy, bad]) {
      expect(start.phase).toBe('lastPosts')
      const saved = structuredClone(transition(start, { type: 'revealPost' }, c))
      expect(saved.shownPosts).toBe(2)
      const all = transition(saved, { type: 'revealPost', all: true }, c)
      expect(all.shownPosts).toBe(start === healthy ? 3 : 2)
      const next = transition(all, { type: 'advance' }, c)
      expect(next.phase).toBe(start === healthy ? 'ending' : 'closedFeed')
      if (start === bad) expect(transition(next, { type: 'advance' }, c).phase).toBe('ending')
    }
  })

  it('高压力两次剧情各占两个时段，自动衔接对应直播并提高压力上限', () => {
    let g = day(7)
    g.stats.stress = 90
    const warning = morning(g, c)
    expect(warning.stressWarning).toBe(true)
    g.stressWarning = true
    for (const n of [1, 2]) {
      g = drain(morning({ ...g, day: 7 + n, stats: { ...g.stats, stress: n === 1 ? 90 : 100 } }, c))
      expect(g.phase).toBe('acting')
      expect(g.current).toBe('DarknessS' + n)
      const result = transition(g, { type: 'advance' }, c)
      expect(result.phase).toBe('result')
      g = drain(transition(result, { type: 'proceed' }, c))
      expect(g.part).toBe(2)
      expect(g.phase).toBe('transform')
      expect(g.events).toContain('ChipGet_Darkness_' + n)
      expect(g.current).toBe('Darkness_' + n)
      g = transition(g, { type: 'advance' }, c)
      expect(g.phase).toBe('live')
      g = transition(g, { type: 'finishLive' }, c)
      expect(g.used).toContain('Darkness_' + n)
      expect(g.stressMax).toBe(n === 1 ? 100 : 120)
      g = { ...g, part: 0, phase: 'free' }
    }
  })

  it('休播期间不可开播，第三天复播，特殊觉醒后改为直接直播', () => {
    const g: Game = { ...day(12), part: 2, phase: 'live', current: 'Yamihaishin_3' }
    const result = transition(g, { type: 'finishLive' }, c)
    expect(result.returnDay).toBe(15)
    const locked: Game = { ...result, phase: 'free', day: 14 }
    const stream = { type: 'command', id: 'Zatudan_1' } as const
    expect(transition(locked, stream, c)).toBe(locked)
    const back = drain(morning({ ...locked, day: 15 }, c))
    expect(back.feed.map(row => row.id)).toContain('Event_hukkatu_001')
    expect(transition(back, stream, c).phase).toBe('transform')
    const special = { ...back, events: [...back.events, 'ChipGet_Imbouron_6'] }
    expect(transition(special, stream, c)).toBe(special)
    const start = transition(special, { type: 'finalBroadcast' }, c)
    expect(start.phase).toBe('transform')
    expect(start.current).toBe('Ending_kyouso_haishin')
    expect(transition(transition(start, { type: 'advance' }, c), { type: 'finishLive' }, c).ending).toBe('Ending_Kyouso')
  })

  it('特殊推博只显示各自窗口指定的回复、用户名和配图', () => {
    for (const group of Object.values(c.threads)) {
      for (const thread of group) {
        expect(c.tweets[thread.post]).toBeTruthy()
        for (const id of thread.replies) {
          const row = c.commentsByPost[id]
          expect(row.BodyCn).toBeTruthy()
          if (validText(row.IconId)) expect(existsSync(root + 'ui/' + row.IconId + '.png')).toBe(true)
        }
      }
    }
    expect(c.threads.Grand.map(t => t.replies.length)).toEqual([4, 5, 5, 10, 8, 6, 19, 9, 40])
    expect(c.threads.NetShut[0].replies).toHaveLength(58)
    expect(c.commentsByPost[c.threads.NetShut[0].replies[56]].ImageId).toBe('tweet_selfie_cho_net_disconnection')
  })

  it('日记保留第 23 天晚上的好感分支，体验记录在次日增加且最多四篇', () => {
    for (const [love, diary] of [[19, 4], [20, 3], [39, 3], [40, 2], [79, 2], [80, 1]]) {
      const g = day(23)
      g.stats.love = love
      const result = night(g, c)
      expect(result.diary).toBe(diary)
      expect(c.text['Event_Diary00' + diary]).toBeTruthy()
      const later = night({ ...result, day: 24, stats: { ...g.stats, love: 45 } }, c)
      expect(later.diary).toBe(diary)
    }
    for (let i = 0; i <= 6; i++) {
      const log = [...Array(i).fill('OkusuriPsyche'), 'PlayMakeLove']
      const next = transition({ ...day(8), log, phase: 'nextDay' }, { type: 'advance' }, c)
      expect(next.journalCount).toBe(Math.min(4, i))
      if (i >= 1 && i <= 4) expect(c.text['Event_Psyche_Nikki_' + i]).toBeTruthy()
    }
  })

  it('读取日初只截断目标后的日期，不修改原存档或其他时点', () => {
    const slot = [day(18), day(19), day(20)].reduce((s, g) => checkpoint(s, g), checkpoint(undefined, day(17)))
    const back = rewind(slot, 18)
    expect(back.latest).toBe(slot.days[18])
    expect(Object.keys(back.days)).toEqual(['17', '18'])
    expect(slot.latest.day).toBe(20)
    expect(rewind(slot, 5)).toBe(slot)
  })

  it('相册按剧情和奖励分组，解锁推博及结局时的配图', () => {
    const folders = albumFolders(c)
    const story = folders.filter(f => !f.number)
    const packs = folders.filter(f => f.number)
    expect(story).toHaveLength(13)
    expect(story.flatMap(f => f.entries)).toHaveLength(135)
    expect(packs).toHaveLength(30)
    expect(packs.flatMap(f => f.entries)).toHaveLength(422)
    expect(packs[0].entries).toHaveLength(15)
    expect(packs[29].entries).toHaveLength(14)
    const missing = c.tables.Album.filter(row => !c.pictures[row.file])
    expect(missing.every(row => row.file.startsWith('tweet_selfie_cho_av'))).toBe(true)
    expect(c.pictures.tweet_selfie_cho_yami_002[2]).toBe('ui')
    expect(c.pictures['@9csms_2'][2]).toBe('ui')
    const g = { ...day(2), feed: [{ id: 'Day0_Poketter_001', day: 1, part: 2 }] }
    expect(albumImages(g, c)).toEqual(['tweet_selfie_cho_start_001'])
    expect(albumImages({ ...g, phase: 'ending', ending: 'Ending_NetShut' }, c)).toContain('tweet_selfie_cho_net_disconnection')
    expect(albumImages({ ...g, phase: 'ending', ending: 'Ending_Kyouso' }, c)).toContain('kyouso_ending')
  })

  it('出行的四套独立场景按图层继承位置，关键帧指向本地图片', () => {
    const scenes = c.tables.Journeys
    expect(scenes.map(layers => layers.length)).toEqual([11, 11, 11, 13])
    expect(new Set(scenes.slice(0, 3).map(layers => layers[0].image)).size).toBe(3)
    expect(scenes[3][0].image).toBe(scenes[2][0].image)
    expect(scenes[3][1].tracks.y?.length).toBeGreaterThan(1)
    expect(new Set(scenes.map(layers => layers.find(l => l.image.includes('train'))?.image)).size).toBe(4)
    for (const layers of scenes) {
      const files = new Set<string>()
      layers.forEach((layer, i) => {
        expect(layer.parent).toBeLessThan(i)
        if (layer.image) files.add(layer.image)
        for (const [, name] of layer.tracks.image ?? []) if (name) files.add(name)
        for (const keys of Object.values(layer.tracks)) {
          const times = keys.map(([time]) => time)
          expect(times).toEqual([...times].sort((a, b) => a - b))
        }
      })
      expect([...files].filter(n => !existsSync(root + 'ui/' + n + '.png'))).toEqual([])
    }
  })

  it('陪玩时糖糖的小号和公开账号分别发帖，旧档、换时段和新增推文均保留之前的内容', () => {
    const g = day(2)
    g.feed = addPosts(g, 'Tweet002', 'Tweet003', 'Tweet028', 'Tweet_Midokumushi001')
    const updates = publicUpdates(c, g)
    expect([...updates.keys()]).toEqual(['Tweet002', 'Tweet028'])
    const [main, personal] = cards(c, 'Tweet002', undefined, updates.get('Tweet002'))
    expect(main.public).toBe(true)
    expect(c.tweets[main.id].CommandID).toBe('Tweet_eigyou')
    expect(main.text).toBe(c.tweets[main.id].OmoteBodyCn)
    expect(main.picture).toBe('N/A')
    expect(personal.public).toBe(false)
    expect(personal.text).toBe(c.tweets.Tweet002.UraBodyCn)
    expect(personal.picture).toBe(c.tweets.Tweet002.UraImageId)
    expect(personal.picture).not.toBe('N/A')
    expect(publicUpdates(c, { ...g, slot: 0 }).size).toBe(0)
    g.part = 2
    const ids = actionPosts(g, c.commands.InternetPoketterF1Y12, c)
    expect(ids).toHaveLength(1)
    expect([...updates.values()]).not.toContain(ids[0])
    g.feed = addPosts(g, ...ids, 'Tweet004')
    const later = publicUpdates(c, structuredClone(g))
    expect(later.size).toBe(3)
    expect(new Set(later.values()).size).toBe(3)
    for (const [key, id] of updates) expect(later.get(key)).toBe(id)
    expect(c.tweets[later.get('Tweet004')!].isDay).toBeFalsy()
  })

  it('日常推博优先用成对记录，单账号记录仍可在后续发出', () => {
    const g = day(2)
    const cmd = c.commands.InternetPoketterF0Y12
    const rows = c.tables.Tweet.filter(t => t.CommandID === cmd.TweetID && t.Result === 'success' && !t.isNight)
    const counts = []
    for (const _ of rows) {
      const [id] = actionPosts(g, cmd, c)
      counts.push(cards(c, id).length)
      g.feed = addPosts(g, id)
    }
    expect(counts[0]).toBe(2)
    expect(counts.at(-1)).toBe(1)
    expect(actionPosts(g, cmd, c)).toEqual([])
    expect(publicUpdates(c, g).size).toBe(0)
  })

  it('推博按发帖时粉丝量选回复，读档和涨粉不刷新历史，普通行动用尽后不重复发帖', () => {
    const g = day(2)
    const cmd = c.commands.EntameGame
    const available = c.tables.Tweet.filter(t => t.CommandID === cmd.TweetID && t.Result === 'success' && !t.isNight)
    expect(available.length).toBeGreaterThan(1)
    for (const _ of available) {
      const ids = actionPosts(g, cmd, c)
      expect(ids).toHaveLength(1)
      g.feed = addPosts(g, ...ids)
    }
    expect(actionPosts(g, cmd, c)).toHaveLength(0)
    expect(new Set(g.feed.map(t => t.id)).size).toBe(available.length)
    const original = reactions(c, g.feed[0])
    g.stats.followers = 100001
    g.feed = addPosts(g, 'AfterTweet_Angel1')
    expect(g.feed[0].followers).toBe(100001)
    expect(g.feed[1].followers).toBe(1001)
    expect(reactions(c, structuredClone(g.feed[1]))).toEqual(original)
    expect(c.replies.Angel).toContain(reactions(c, g.feed[0]).replies[0].id)
    expect([9999, 10000, 99999, 100000].map(audience)).toEqual(['small', 'middle', 'middle', 'large'])
    for (const [i, followers] of [1001, 10000, 100000].entries()) {
      const results = Array.from({ length: 30 }, (_, day) => reactions(c, { ...g.feed[1], followers, day }))
      expect(Math.max(...results.map(r => r.replies.length))).toBe(i + 1)
      for (const reply of results.flatMap(r => r.replies)) {
        expect(c.replies[audience(followers)]).toContain(reply.id)
        expect(reply.text).toBeTruthy()
      }
    }
  })

  it('片尾进度格按枚举顺序指向 24 个有名称的结局', () => {
    expect(new Set(c.endingOrder).size).toBe(24)
    expect(c.endingOrder[0]).toBe('Ending_Grand')
    expect(c.endingOrder.at(-1)).toBe('Ending_Ideon')
    for (const id of c.endingOrder) expect(c.endings[id].EndingNameCn).toBeTruthy()
    expect(c.tables.EndScreen.credits).toBeTruthy()
    const bitmap = c.tables.EndScreen.bitmap
    expect(bitmap.join('')).toContain('1')
    expect(bitmap.every(row => row.length === bitmap[0].length)).toBe(true)
    for (const file of ['PixelMplus10-Regular.ttf', 'zpix.ttf', 'sound/bluescreen.ogg', 'sound/kuraiSelect.ogg', 'sound/yokan.ogg'])
      expect(statSync(root + file).size, file).toBeGreaterThan(0)
  })

  it('事件和直播中的文本、推文、可选分支和图片帧均有目标', () => {
    const missing: string[] = []
    const audio = (track?: string) => {
      if (track && !existsSync(root + 'sound/' + track + '.ogg')) missing.push(track)
    }
    function check(scene: Scene) {
      audio(scene.music)
      if (scene.camera && !c.animations[scene.camera]) missing.push(scene.camera)
      if (scene.next && !c.events[scene.next]) missing.push(scene.next)
      for (const id of scene.lines) if (!c.lines[id]?.BodyCn) missing.push(id)
      for (const post of scene.posts) if (!c.tweets[post]) missing.push(post)
      for (const [id, branch] of Object.entries(scene.choices ?? {})) {
        if (!c.lines[id]?.BodyCn) missing.push(id)
        check(branch)
      }
    }
    for (const event of Object.values(c.events)) check(event)
    for (const stream of Object.values(c.streams)) {
      audio(stream.music)
      for (const cue of stream.cues) {
        if (cue.type === 'sound') audio(cue.id)
        if (cue.type === 'silent' && cue.animation && !c.animations[cue.animation]) missing.push(cue.animation)
        if (cue.type === 'speak' && !c.talks[cue.id]) missing.push(cue.id)
        if (cue.type === 'comment' && !c.comments[cue.id]) missing.push(cue.id)
        for (const reply of cue.choices ?? []) if (!c.talks[reply]) missing.push(reply)
        for (const reply of cue.replies ?? []) if (!c.talks[reply]) missing.push(reply)
      }
    }
    for (const clip of Object.values(c.animations)) {
      for (const [, id] of clip.frames) if (!existsSync(root + 'frames/' + id + '.png')) missing.push(id)
    }
    for (const [id, [, , source]] of Object.entries(c.pictures))
      if (!existsSync(root + (source ?? 'pictures') + '/' + id + '.png')) missing.push(id)
    for (const place of c.places) {
      if (!c.commands[place.id]) missing.push(place.id)
      if (place.icon && !existsSync(root + 'ui/' + place.icon + '.png')) missing.push(place.icon)
    }
    expect([...new Set(missing)]).toEqual([])
  })

  it('库存只保留各分类最高等级，使用后必须解锁下一级', () => {
    const g: Game = { ...day(12), part: 2, topics: ['Zatudan_1', 'Angel_3', 'Angel_2', 'Gamejikkyou_1'] }
    expect(streamSlots(g, c)).toHaveLength(13)
    expect(actionIds('stream', g, c)).toEqual(['Zatudan_1', 'Gamejikkyou_1', 'Angel_3'])
    expect(transition(g, { type: 'command', id: 'Angel_2' }, c)).toBe(g)
    expect(actionIds('stream', { ...g, used: ['Angel_3'] }, c)).toEqual(['Zatudan_1', 'Gamejikkyou_1'])
    expect(actionIds('stream', { ...g, topics: [...g.topics, 'Angel_4'] }, c)).toContain('Angel_4')
  })

  it('日常直播按开播时的粉丝数和天数选曲，结算涨粉不打断音乐', () => {
    const g: Game = { ...day(2), part: 2, phase: 'live', current: 'Zatudan_1' }
    for (const [date, followers, track] of [
      [1, 1, 'mainloop_kenjo'], [2, 4999, 'mainloop_kenjo'], [2, 5000, 'mainloop_normal'],
      [10, 9999, 'mainloop_normal'], [10, 10000, 'mainloop_yami'], [11, 10000, 'mainloop_middle'],
      [19, 1, 'mainloop_middle'], [20, 1, 'mainloop_shuban'], [30, 1000000, 'mainloop_shuban'],
    ] as const) {
      const state = { ...g, day: date, current: date === 1 ? 'Haishin_Day0' : g.current, stats: { ...g.stats, followers } }
      expect(broadcastMusic(state, c)).toEqual({ track, loop: true })
      expect(existsSync(root + 'sound/' + track + '.ogg')).toBe(true)
    }
    const result = transition({ ...g, stats: { ...g.stats, followers: 4999 } }, { type: 'finishLive' }, c)
    expect(result.stats.followers).toBeGreaterThanOrEqual(5000)
    expect(broadcastMusic(result, c).track).toBe('mainloop_kenjo')
    expect(mainLoopMusic(2, 5000, true)).toBe('mainloop_kenjo')
    expect(mainLoopMusic(2, 10000, true)).toBe('mainloop_normal')
  })

  it('专场配乐优先于日期，循环方式由场次决定', () => {
    const music = (current: string) => broadcastMusic({ ...day(28), current, phase: 'live' }, c)
    expect(music('haishin_horror_day4')).toEqual({ track: 'horrornoise_B', loop: true })
    expect(music('Ending_Meta_haishin')).toEqual({ track: 'event_emo', loop: true })
    expect(music('Ending_Ginga_haishin')).toEqual({ track: 'ending_ginga', loop: false })
    expect(music('Ending_Ideon_haishin')).toEqual({ track: 'ending_ideon', loop: false })
    expect(music('Ending_Ntr_Haishin')).toEqual({ track: 'ending_kenjo', loop: false })
    expect(music('ASMR_5')).toEqual({ track: 'ending_kenjo', loop: true })
    const ids = Object.keys(c.streams)
    expect(ids.filter(id => music(id).track === 'InternetOverdose8bit').sort()).toEqual(['Angel_5', 'Ending_DarkAngel_haishin'])
    expect(ids.filter(id => !music(id).loop)).toHaveLength(3)
  })

  it('每个直播指令都有时间轴，普通直播后两个账号都有动态', () => {
    const g = { ...day(3), part: 2 }
    const broadcasts = c.tables.Cmd.filter(cmd => cmd.ParentAct === 'Haishin')
    expect(broadcasts).toHaveLength(63)
    for (const cmd of broadcasts) {
      expect(c.streams[cmd.Id]?.cues.length, cmd.Id).toBeGreaterThan(0)
      expect(c.talks[c.streams[cmd.Id].title], cmd.Id).toBeTruthy()
      if (['Yamihaishin_5', 'Hnahaisin_5'].includes(cmd.Id)) continue
      const tweets = actionPosts(g, cmd, c).map(id => c.tweets[id])
      expect(tweets.some(t => validText(t.OmoteBodyCn) || c.pictures[t.OmoteImageId]), cmd.Id).toBeTruthy()
      expect(tweets.some(t => validText(t.UraBodyCn) || c.pictures[t.UraImageId]), cmd.Id).toBeTruthy()
    }
    expect(actionPosts(g, c.commands.Zatudan_2, c)).toHaveLength(2)
  })

  it('所有行动的悬浮数值和实际结算一致，包含跨日、连播、未读与直接结局', () => {
    const seen = new Set<string>()
    const topics = c.tables.Cmd.filter(row => row.ParentAct === 'Haishin').map(row => row.Id)
    for (const dark of [15, 20, 40, 60, 80]) for (const part of [0, 1, 2]) for (const unread of [false, true]) {
      const g: Game = { ...day(2), part, streak: 4, high: dark > 60, used: dark > 60 ? ['Kaidan_5'] : [],
        history: unread ? [{ id: 'Day0_JINE001', day: 2, part }] : [],
        stats: { followers: dark === 15 ? 1001 : 66666, stress: 15, dark, love: dark }, log: Array<string>(5).fill('PlayMakeLove') }
      const ids = groups.filter(group => group !== 'stream').flatMap(group => actionIds(group, g, c))
      for (const id of part === 2 ? [...ids, ...topics] : ids) {
        const cmd = c.commands[id]
        const state = cmd.ParentAct === 'Haishin' ? { ...g, used: [], topics: [id] } : g
        let next = transition(state, { type: 'command', id }, c)
        if (next.pats !== undefined) {
          for (let i = 0; i < 3; i++) {
            expect(next.pats).toBe(i)
            expect(transition(next, { type: 'advance' }, c)).toBe(next)
            next = transition(next, { type: 'pat' }, c)
          }
        } else next = transition(next, { type: 'advance' }, c)
        if (id === 'OdekakeGinga') {
          expect(next.phase).toBe('live')
          expect(next.current).toBe('Ending_Ginga_haishin')
          expect(next.ending).toBe('Ending_Ginga')
        } else if (id === 'Yamihaishin_5') {
          expect(next.phase).toBe('beforeLastStream')
          expect(next.feed.map(post => post.id).reverse()).toEqual(c.events.Ending_Yami.posts)
          next = transition(structuredClone(next), { type: 'advance' }, c)
          expect(next.phase).toBe('live')
          next = transition(next, { type: 'finishLive' }, c)
          expect(next.phase).toBe('years')
          expect(next.feed.filter(row => row.id.startsWith('Ending_Yandakarisuma'))).toHaveLength(6)
          expect(transition(next, { type: 'advance' }, c).phase).toBe('ending')
        } else {
          if (next.phase === 'live') next = transition(next, { type: 'finishLive' }, c)
          expect(next.phase, id).toBe('result')
        }
        expect(next.stats, id).toEqual(previewStats(state, cmd))
        seen.add(id)
      }
    }
    expect(seen.size).toBeGreaterThan(110)
  })

  it('逐个地点核对出行推博和返程消息，医院不发普通出门消息，回老家只发一次', () => {
    const start = day(2)
    const places = actionIds('out', start, c)
    expect(places).toHaveLength(16)
    for (const id of places) {
      const ride = transition(start, { type: 'command', id }, c)
      const end = transition(ride, { type: 'advance' }, c)
      expect(end.phase, id).toBe('result')
      expect(end.feed, id).toHaveLength(1)
      expect(c.tweets[end.feed[0].id].CommandID, id).toBe(c.commands[id].TweetID)
      if (id === 'OdekakeHospital') expect(end.history).toEqual(start.history)
      else expect(end.history.at(-1)?.id, id).toMatch(/^HangOut_LINE00[1-5]$/)
    }
    const date = day(24)
    date.stats.love = 80
    const arrive = transition(morning({ ...date, events: ['Scenario_jikka'] }, c), { type: 'advance' }, c)
    expect(arrive.actionPosts).toEqual(['Event_Hometown_Tweet001'])
    expect(arrive.feed.map(p => p.id)).toEqual(arrive.actionPosts)
    expect(arrive.history.at(-1)?.id).toBe('Event_Hometown_JINE001')
    const later = drain(transition(arrive, { type: 'proceed' }, c))
    expect(later.history.filter(m => m.id === 'Event_Hometown_JINE001')).toHaveLength(1)
  })

  it('地点和药品的可见条件也在执行入口校验', () => {
    const g = day(2)
    expect(actionIds('out', g, c)).toHaveLength(16)
    expect(actionIds('out', { ...g, high: true }, c)).not.toContain('OdekakeGinga')
    expect(actionIds('out', { ...g, used: ['Kaidan_5'], high: true }, c)).toContain('OdekakeGinga')
    for (const id of ['OdekakeGinga', 'OdekakeOdaiba', 'OdekakeZikka', 'OkusuriPsyche'])
      expect(transition(g, { type: 'command', id }, c)).toBe(g)
    for (let dark = 0; dark <= 100; dark++) {
      const now = { ...g, stats: { ...g.stats, dark } }
      const packs = medicineSheets(now)
      expect(packs).toHaveLength(Math.min(5, 1 + Math.floor(dark / 20)))
      for (const id of packs.flat()) expect(c.commands[id], id).toBeDefined()
    }
    expect(medicineSheets({ ...g, used: ['Angel_5'] })).toEqual([])
  })

  it('吃药指令覆盖五套独立帧、四组音效和 32 段本地影片', () => {
    const commands = c.tables.Cmd.filter(cmd => cmd.Id.startsWith('Okusuri'))
    expect(commands).toHaveLength(18)
    const clips = new Set<string>(), sounds = new Set<string>()
    for (const cmd of commands) {
      const plan = medicines[cmd.ParentAct]!
      expect(plan, cmd.Id).toBeDefined()
      expect(!!plan.effect, cmd.Id).toBe(cmd.OkusuriCount > 0)
      clips.add(plan.clip)
      if (plan.sound) sounds.add(plan.sound)
    }
    expect(clips.size).toBe(5)
    expect(sounds.size).toBe(4)
    for (const id of clips) {
      const clip = c.animations[id]
      expect(clip.duration).toBe(7283)
      expect(clip.frames.length).toBeGreaterThan(20)
      for (const [, file] of clip.frames) expect(existsSync(root + 'frames/' + file + '.png'), file).toBe(true)
    }
    for (const name of sounds) expect(existsSync(root + 'sound/' + name + '.ogg'), name).toBe(true)
    expect(existsSync(root + 'ui/HappyParticle.png')).toBe(true)
    const type = Buffer.alloc(4)
    for (let i = 1; i <= 32; i++) {
      const file = root + 'video/psyche' + i + '.mp4'
      const fd = openSync(file, 'r')
      try {
        expect(readSync(fd, type, 0, type.length, 4), file).toBe(type.length)
        expect(type.toString('ascii'), file).toBe('ftyp')
      } finally {
        closeSync(fd)
      }
    }
  })

  it('吃药按压力和指令发一次 JINE，影片编号随行动存档，跳过和自然播放只结算一次', () => {
    const warning = 'Event_Badtrip_Sihan_JINE001'
    expect(c.lines[warning]).toBeDefined()
    const alerts = new Set(['OkusuriDaypassOverdoseY1', 'OkusuriPuronOverdoseY2', 'OkusuriHiPuronOverdoseY3'])
    const g = day(6)
    for (const stress of [80, 81]) for (const dark of [15, 35, 55, 65, 85]) {
      const start = { ...g, stats: { ...g.stats, dark, stress } }
      for (const id of actionIds('meds', start, c)) {
        const cmd = c.commands[id]
        const acting = transition(start, { type: 'command', id, movie: 17 }, c)
        expect(acting.phase, id).toBe('acting')
        expect(acting.stats).toEqual(start.stats)
        expect(acting.history.map(m => m.id)).toEqual(stress > 80 && alerts.has(id) ? [warning] : [])
        const save = checkpoint(undefined, acting)
        expect(save.latest.medicineMovie).toBe(id === 'OkusuriPsyche' ? 17 : undefined)
        const end = transition(save.latest, { type: 'advance' }, c)
        expect(end.medicineMovie).toBeUndefined()
        expect(end.history).toEqual(acting.history)
        expect(end.stats).toEqual(previewStats(start, cmd))
        expect(end.high).toBe(cmd.OkusuriCount > 0)
        expect(end.bonus.drug).toBe(cmd.OkusuriCount)
        expect(end.log).toEqual([id])
        expect(transition(end, { type: 'advance' }, c)).toBe(end)
      }
    }
  })

  it('开场验证输入、拒绝提前跳转、首播结算幂等', () => {
    const start = newGame(2)
    expect(transition(start, { type: 'login', password: c.text.Password }, c)).toBe(start)
    const ready = drain(start)
    expect(transition(ready, { type: 'login', password: '' }, c)).toBe(ready)
    const ask = drain(transition(ready, { type: 'login', password: c.text.Password }, c))
    expect(transition(ask, { type: 'answer', id: 'bad' }, c)).toBe(ask)
    for (const id of ask.choices) {
      let g = drain(transition(ask, { type: 'answer', id }, c))
      g = transition(g, { type: 'advance' }, c)
      expect(g.phase).toBe('transform')
      g = transition(g, { type: 'advance' }, c)
      expect(g.phase).toBe('live')
      g = transition(g, { type: 'finishLive' }, c)
      expect(g.stats.followers).toBe(1001)
      expect(transition(g, { type: 'finishLive' }, c)).toBe(g)
    }
  })

  it('不同时间和数值下的桌面指令映射均存在', () => {
    const g = day(2)
    const invalid = new Set<string>()
    for (g.part of [0, 1, 2]) for (g.stats.dark of [0, 20, 40, 60, 80, 100])
      for (g.stats.followers of [1, 10000, 100000]) for (g.stats.love of [1, 40, 80])
        for (const group of groups) for (const id of actionIds(group, g, c)) {
          if (!c.commands[id]) invalid.add(id)
        }
    expect([...invalid]).toEqual([])
    expect(actionIds('net', g, c)).toContain('InternetPoketterF0Y3')
    expect(actionIds('out', g, c)).not.toContain('OdekakeGinga')
    expect(learn(g, c, 'EntameGame')).toContain('Gamejikkyou_1')
  })

  it('第 2 天到第 3 天，素材消息、直播消耗、邮件及粉丝目标', () => {
    let g = command(day(2), 'EntameGame')
    expect(g.history.map(m => m.id)).toEqual([...c.events.ChipGet_Gamejikkyou_1.lines, expect.stringMatching(/^LineWeekDay\d+$/)])
    const evening = g.history.at(-1)!
    expect(evening.part).toBe(1)
    g = command(g, 'InternetPoketterF0Y12')
    expect(g.history.at(-1)).toMatchObject({ part: 2, id: expect.stringMatching(/^LineWeekDay\d+$/) })
    expect(g.history.at(-1)!.id).not.toBe(evening.id)
    g = command(g, 'Gamejikkyou_1')
    expect(g.phase).toBe('nextDay')
    g = drain(transition(g, { type: 'advance' }, c))
    expect(g.day).toBe(3)
    expect(g.events).toContain('Scenario_Yachin')
    expect(g.history.at(-1)?.id).toBe('Event_Aim_Rent_LINE004')
    expect(g.bonus.sns).toBe(0)
    expect(actionIds('stream', g, c)).not.toContain('Gamejikkyou_1')
  })

  it.each([1, 2, 3, 4])('愿望单第 %i 项跨日保留，消息及状态只应用一次', n => {
    const g = drain(morning(day(5), c))
    expect(g.choices).toHaveLength(4)
    expect(transition(g, { type: 'advance' }, c)).toBe(g)
    const answered = drain(transition(g, { type: 'answer', id: g.choices[n - 1] }, c))
    expect(answered.wish).toBe(n)
    expect(answered.history.at(-1)?.id).toBe('Event_Wishlist_JINE003')
    const next = drain(transition({ ...answered, phase: 'nextDay' }, { type: 'advance' }, c))
    expect(next.history.at(-1)?.id).toBe('Event_Wishlist_JINE00' + (n + 3))
    expect(next.stats.stress).toBe(n === 4 ? 15 : 14)
    expect(next.phase).toBe('free')
  })

  it('第 8 天提醒、第 10 天两条路线以及第 30 天日初结局', () => {
    expect(night(day(8), c).scene).toBe('Scenario_Yachin_Aseri')
    const end = drain(night(day(10), c))
    expect(end.ending).toBe('Ending_Jikka')
    expect(end.phase).toBe('ending')
    const success = day(10)
    success.stats.followers = 10000
    expect(drain(night(success, c)).phase).toBe('nextDay')
    expect(night(success, c).scene).toBe('Scenario_Achieved_Aim')
    expect(drain(morning(day(30), c)).ending).toBe('Ending_Bad')
    expect(morning({ ...day(30), used: ['Angel_6'] }, c).ending).toBe('Ending_DarkAngel')
  })

  it.each([[8, 'Good'], [6, 'Normal'], [3, 'Normal'], [2, 'Bad']] as const)(
    '第 15 天完整八轮问答，%i 分触发对应动态', (score, result) => {
      let g = drain(night(day(15), c))
      for (let i = 0; i < 8; i++) {
        expect(g.choices).toHaveLength(3)
        g = drain(transition(g, { type: 'answer', id: g.choices[i < score ? 0 : 2] }, c))
      }
      expect(g.phase).toBe('nextDay')
      expect(g.stats.stress).toBe(15 - score)
      expect(g.feed.map(p => p.id)).toEqual(['Event_Dialog_Tweet_' + result])
    })

  it('第 15 天的长消息决定第 30 天提问和正确答案，读档后保持一致', () => {
    for (let i = 0; i < 5; i++) {
      const mid = day(15)
      mid.stats.love = 80
      mid.stats.dark = 60 + i
      const saved = drain(night(mid, c))
      const letter = saved.history.at(-1)!.id
      expect(letter).toMatch(/^Event_LongLINE00[1-5]$/)
      expect(saved.phase).toBe('nextDay')
      const final: Game = { ...structuredClone(saved), day: 30, stats: { ...saved.stats, followers: 500000 } }
      const g = drain(morning(final, c))
      expect(g.choices).toHaveLength(5)
      for (const id of g.choices) {
        let end = drain(transition(g, { type: 'answer', id }, c))
        const correct = id.slice(-3) === letter.slice(-3)
        expect(end.events.includes('Ending_Normal/success')).toBe(correct)
        if (correct) {
          expect(end.phase).toBe('years')
          end = transition(end, { type: 'advance' }, c)
        }
        expect(end.phase).toBe('lastPosts')
        end = transition(end, { type: 'advance' }, c)
        expect(end.phase).toBe('closedFeed')
        expect(transition(end, { type: 'advance' }, c).phase).toBe('ending')
      }
      expect(drain(morning({ ...final, history: [] }, c)).choices).toHaveLength(0)
    }
  })

  it.each([['Ending_Work', 50000, 75, 4], ['Ending_Yarisute', 500000, 50, 2]] as const)(
    '%s 等待最后一轮回复再进入结局', (id, followers, love, count) => {
      const start = day(30)
      start.stats.followers = followers
      start.stats.love = love
      let g = drain(morning(start, c))
      expect(g.ending).toBe(id)
      if (id === 'Ending_Work') {
        expect(g.phase).toBe('years')
        expect(g.history.at(-1)?.id).toBe('Ending_Futaride_JINE003')
        g = drain(transition(g, { type: 'advance' }, c))
        expect(g.history.at(-1)?.id).toBe('Ending_Futaride_JINE004')
      }
      for (let i = 0; i < count; i++) {
        expect(g.phase).toBe('scene')
        expect(g.choices.length).toBeGreaterThan(0)
        g = drain(transition(g, { type: 'answer', id: g.choices.at(-1)! }, c))
      }
      if (id === 'Ending_Yarisute') {
        expect(g.phase).toBe('years')
        g = transition(g, { type: 'advance' }, c)
        expect(g.feed).toHaveLength(19)
      }
      expect(g.phase).toBe('ending')
    })

  it('日期事件优先于特殊素材，回到日常后每天只补一个', () => {
    const g = day(3)
    g.stats.followers = 100000
    const initial = drain(morning(g, c))
    expect(initial.topics).not.toContain('Angel_1')
    const next = drain(morning({ ...initial, day: 4 }, c))
    expect(next.unlocked).toEqual(['Angel_1'])
    expect(next.topics).not.toContain('PR_1')
    expect(drain(morning({ ...next, day: 7 }, c)).unlocked).toEqual(['PR_1'])
  })

  it('弹幕随粉丝分档和直播等级展开，刷新不改变选中的留言，旧档沿用原顺序', () => {
    const g = { ...day(9), current: 'Gamejikkyou_1' }
    for (const [followers, rank, count] of [[10000, 1, 2], [10001, 2, 2], [100001, 3, 2], [1000000, 3, 3]]) {
      g.stats.followers = followers
      const stream = broadcastFor(g, c)
      const crowd = stream.cues.slice(1, count + 1)
      expect(crowd.every(x => x.id.startsWith('MobFirstRank' + rank) && c.comments[x.id])).toBe(true)
      expect(stream.cues[count + 1].id).toBe('Gamejikkyou1_Kuso001')
      const paid = stream.cues.findIndex(x => x.reply)
      const cleared = controlLive(stream, g.current, { ...initialPlayback, pos: 3 }, { type: 'reaction', index: 2 })
      expect(cleared.selected).toEqual([])
      expect(cleared.removed).toEqual([2])
      const playback = controlLive(stream, g.current, { ...cleared, pos: paid }, { type: 'reaction', index: paid })
      const loaded = broadcastFor(structuredClone({ ...g, playback }), c)
      expect(reading(loaded, g.current, playback).selected).toEqual([stream.cues[paid]])
      const legacy = { ...initialPlayback, pos: 3, selected: [2] }
      expect(reading(loaded, g.current, legacy).selected).toEqual([crowd[1]])
      expect(controlLive(loaded, g.current, legacy, { type: 'reaction', index: 2 }).selected).toEqual([])
      expect(cueDuration(c, crowd[0], 3)).toBe(71 * c.comments[crowd[0].id].length)
    }
    const saved = { ...initialPlayback, expanded: undefined, pos: 2, selected: [1] }
    const old = broadcastFor({ ...g, playback: saved }, c)
    expect(reading(old, g.current, saved).selected[0].id).toBe('Gamejikkyou1_Kuso001')
    const angel = broadcastFor({ ...g, current: 'Angel_5' }, c)
    expect(angel.cues.filter(x => x.id === 'rainbow')).toHaveLength(2)
    expect(angel.cues.slice(-15).every(x => x.type === 'comment')).toBe(true)
    expect(c.tables.MobComment.every(r => !!c.comments[r.Id])).toBe(true)
    expect(c.streams.Gamejikkyou_5.cues.some(x => x.type === 'sound' && x.id === 'chime_horror')).toBe(true)
  })

  it('发布队列区分同名旧帖，按两账号分别存进度，略过发布仍保留完整历史', () => {
    const id = 'AfterTweet_Angel1'
    const g: Game = { ...day(12), part: 2, phase: 'result', current: 'Angel_1', actionPosts: [id],
      published: 0, feed: [{ id, day: 12, part: 2, followers: 56000 }, { id, day: 4, part: 2, followers: 1500 }] }
    const { queue, pinned } = postQueue(c, g)
    expect(queue.map(({ post, item }) => [post.day, item.public])).toEqual([[12, true], [12, false]])
    expect(pinned.has(g.feed[1])).toBe(false)
    const first = structuredClone(transition(g, { type: 'revealPost' }, c))
    expect(first.published).toBe(1)
    expect(first.shownPosts).toBeUndefined()
    const all = transition(first, { type: 'revealPost', all: true }, c)
    expect(all.published).toBe(2)
    expect(transition(all, { type: 'revealPost' }, c)).toBe(all)
    const old = { ...g, published: undefined }
    expect(transition(old, { type: 'revealPost' }, c)).toBe(old)
    const skip = transition(first, { type: 'proceed' }, c)
    expect(skip.published).toBeUndefined()
    expect(skip.feed).toEqual(g.feed)
  })

  it('普通直播的收尾画面可读档，不能在收尾时改速或重复结算，特殊结局保留自己的演出', () => {
    const live: Game = { ...day(1), part: 2, phase: 'live', current: 'Haishin_Day0' }
    expect(hasEndCard(live)).toBe(true)
    const off = structuredClone(transition(live, { type: 'control', control: 'end' }, c))
    expect(off.playback?.offAir).toBe(true)
    expect(transition(off, { type: 'control', control: 'speed' }, c)).toBe(off)
    const result = transition(off, { type: 'finishLive' }, c)
    expect(result.phase).toBe('result')
    expect(result.playback).toBeUndefined()
    expect(result.published).toBe(0)
    expect(transition(result, { type: 'finishLive' }, c)).toBe(result)
    for (const ending of ['Meta','KowaiInternet','Kyouso','Grand','Sucide','Ginga','DarkAngel','Ideon'])
      expect(hasEndCard({ ...live, ending: 'Ending_' + ending })).toBe(false)
    expect(hasEndCard({ ...live, current: 'haishin_horror_day4' })).toBe(false)
    expect(Object.keys(c.streams).filter(celebration)).toHaveLength(19)
    for (const icon of ['stream_cho_end', 'CommentIcon', 'icon_bear', 'icon_heart', 'icon_mendako', 'icon_pien_cat', 'icon_tea'])
      expect(existsSync(root + 'ui/' + icon + '.png')).toBe(true)
    for (const sound of ['endHaishin', 'haisin_superchat', 'piporo', 'pien', 'renewal', 'stress_down', 'piyo', 'tweet_load', 'tweet_kusorep'])
      expect(existsSync(root + 'sound/' + sound + '.ogg')).toBe(true)
  })

  it('普通留言仅删除，黑评减一点压力，重复删除、读档和开读后不能重复生效', () => {
    const cues = c.streams.Haishin_Day0.cues
    const bad = cues.findIndex(x => x.bad)
    const normal = cues.findIndex(x => x.type === 'comment' && !x.bad && !x.reply)
    const live: Game = { ...newGame(1), phase: 'live', current: 'Haishin_Day0', playback: { ...initialPlayback, pos: bad } }
    const del = (g: Game, index: number) => transition(g, { type: 'reaction', index }, c)
    expect(transition(live, { type: 'finishLive' }, c).stats.stress).toBe(15)
    const first = del(live, normal)
    expect(first.playback?.removed).toEqual([normal])
    expect(first.stats).toEqual(live.stats)
    const loaded = structuredClone(del(first, bad))
    expect(loaded.stats.stress).toBe(live.stats.stress - 1)
    expect(del(loaded, bad)).toBe(loaded)
    expect(del({ ...live, stats: { ...live.stats, stress: 0 } }, bad).stats.stress).toBe(0)
    const reading = { ...live, playback: { ...initialPlayback, pos: cues.findIndex(x => x.type === 'read') } }
    expect(del(reading, bad)).toBe(reading)
    expect(transition(loaded, { type: 'finishLive' }, c).stats.stress).toBe(live.stats.stress + 9)
  })

  it('直播三档独立控制中文字幕和留言的节奏，回到普通速度不丢进度', () => {
    const name = 'Haishin_Day0'
    const stream = c.streams[name]
    const [line, comment] = stream.cues
    let p = initialPlayback
    for (const [speed, ms, delay] of [[1, 3000, 50], [3, 1000, 20], [10, 300, 20]]) {
      expect(p.speed).toBe(speed)
      expect(characterDelay(p.speed)).toBe(delay)
      expect(cueDuration(c, line, p.speed)).toBe(ms + 137)
      expect(cueDuration(c, comment, p.speed)).toBe(Math.floor(ms / 14) * c.comments[comment.id].length)
      p = controlLive(stream, name, p, { type: 'control', control: 'speed' })
    }
    expect(p).toEqual(initialPlayback)
    expect(openingSpeed('Zatudan_1', 10)).toBe(10)
    expect(openingSpeed('Zatudan_1', 99)).toBe(1)
    expect(openingSpeed('Ending_Ginga_haishin', 10)).toBe(3)
    expect(openingSpeed('Ending_Grand_haishin', 3)).toBe(1)
    expect(openingSpeed('Ending_Ideon_haishin', 10)).toBe(1)
    expect(controlLive(c.streams.Ending_Ideon_haishin, 'Ending_Ideon_haishin', p, { type: 'control', control: 'speed' })).toBe(p)
  })

  it('待读留言保留最近两条，连续回复分开配上动作', () => {
    const name = 'Gamejikkyou_1'
    const stream = c.streams[name]
    const last = stream.cues.findIndex(x => x.type === 'read') - 1
    const multi = stream.cues.findIndex(x => x.replies?.length === 2)
    const indices = stream.cues.map((_, i) => i).filter(i =>
      i <= last && i !== multi && stream.cues[i].reply)
    let p = { ...initialPlayback, pos: last }
    for (const index of [indices[0], indices[1], multi]) p = controlLive(stream, name, p, { type: 'reaction', index })
    expect(p.selected).toEqual([indices[1], multi])
    const { timeline } = reading(stream, name, p)
    const reply = timeline.filter(x => stream.cues[multi].replies!.includes(x.id))
    expect(reply.map(x => x.id)).toEqual(stream.cues[multi].replies)
    expect(reply.map(x => x.animation)).toEqual(stream.cues[multi].animation!.split('___'))
  })

  it('未读消息只处理一次，第五次触发结局，已读不扣分', () => {
    const g = { ...day(7), ignored: 4, history: [{ id: 'Day0_JINE001', day: 7, part: 0 }] }
    const end = command(g, 'InternetYoutube')
    expect(end.ending).toBe('Ending_Jine')
    expect(end.ignored).toBe(5)
    expect(end.stats.love).toBe(35)
    expect(end.feed[0].id).toBe('Tweet_Midokumushi005')
    const ok = command(transition(g, { type: 'seen' }, c), 'InternetYoutube')
    expect(ok.ignored).toBe(4)
    expect(ok.stats.love).toBe(40)
    expect(ok.ending).toBe('')
  })

  it('从新档用正常行动达成第十天目标并推进至第三十天，全程无数值注入', () => {
    const plan = Array.from({ length: 30 }, (_, i) => campaignDay(i))
    let g = newGame(1)
    for (let i = 0; i < 1000 && g.phase !== 'ending'; i++) {
      g = transition(g, { type: 'seen' }, c)
      if (g.pending.length) g = transition(g, { type: 'advance' }, c)
      else if (g.choices.length) g = transition(g, { type: 'answer', id: g.choices[0] }, c)
      else if (g.phase === 'login') g = transition(g, { type: 'login', password: c.text.Password }, c)
      else if (g.phase === 'stamp') g = transition(g, { type: 'sticker', id: 'ok' }, c)
      else if (g.phase === 'live') g = transition(g, { type: 'finishLive' }, c)
      else if (g.phase === 'result') g = transition(g, { type: 'proceed' }, c)
      else if (g.phase === 'free') {
        const id = plan[g.day].shift()!
        g = transition(g, { type: 'command', id }, c)
        expect(g.phase, 'Day' + g.day + ' ' + id).not.toBe('free')
      } else g = transition(g, { type: 'advance' }, c)
    }
    expect(g.day, g.ending || g.scene).toBe(30)
    expect(g.events).toContain('Scenario_Achieved_Aim')
    expect(g.events).toContain('Event_Day20')
    expect(g.stats.followers).toBeGreaterThanOrEqual(10000)
    expect(g.phase).toBe('ending')
    expect(c.endings[g.ending].EndingNameCn).toBeTruthy()
  })
})

