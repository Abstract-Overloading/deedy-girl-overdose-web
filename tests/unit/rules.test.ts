import { describe, it, expect } from 'vitest'
import { newGame, type Game } from '../../src/engine/game'
import { checkpoint } from '../../src/engine/save'
import { compactCount } from '../../src/engine/social'
import { medicines, medicineTiming } from '../../src/engine/medicine'
import { calendarEnding, canUse, endingAtNight, finalEnding, morningTopic, predict } from '../../src/engine/rules'
import type { Command } from '../../src/content'

function free(): Game {
  return { ...newGame(1), phase: 'free', day: 4, pending: [] }
}
const cmd: Command = {
  Id: 'Game_test', LabelCn: '', DescCn: '', ParentAct: 'Haishin', TweetID: '', PassingTime: 1,
  FollowerDelta: 3, StressDelta: 12, FavorDelta: -3, YamiDelta: 6, SNS: 0, GameCount: 1,
  CinePhillCount: 0, ShabekuriCount: 0, OkusuriCount: 0, OirokeCount: 0, Harumagedo: 0,
}

describe('可移植规则', () => {
  it('推博热度跨过万、百万和十亿时保留正确的量级', () => {
    expect([0, 9999, 10000, 13999, 999999, 1000000, 1350000, 1e9, 1.98e9].map(compactCount))
      .toEqual(['0', '9999', '10K', '13.9K', '999.9K', '1M', '1.3M', '1G', '1.9G'])
  })

  it('吃药的动作、效果峰值和结算分开计时，影片在结算前淡出', () => {
    const ordinary = medicines.OkusuriDaypassModerate!
    const effect = medicines.OkusuriDaypassOverdose!
    const film = medicines.OkusuriPsyche!
    expect(medicineTiming(ordinary, 0).position).toBe(0)
    expect(medicineTiming(ordinary, 2200)).toMatchObject({ settled: true, weight: 0 })
    expect(medicineTiming(effect, 2199).position).toBeLessThan(0)
    expect(medicineTiming(effect, 2200).position).toBe(0)
    expect(medicineTiming(effect, 6600).weight).toBe(0)
    expect(medicineTiming(effect, 7200).weight).toBeCloseTo(1 / 32)
    expect(medicineTiming(effect, 7800)).toMatchObject({ weight: 1, movie: false, settled: false })
    expect(medicineTiming(effect, 10000)).toMatchObject({ weight: 1, settled: true })
    expect(medicineTiming(effect, 18000).weight).toBe(.5)
    expect(medicineTiming(effect, 26000).weight).toBe(0)
    expect(medicineTiming(film, 7799).movie).toBe(false)
    expect(medicineTiming(film, 7800).movie).toBe(true)
    expect(medicineTiming(film, 10800)).toMatchObject({ weight: 1, movie: true, settled: false })
    expect(medicineTiming(film, 26800)).toMatchObject({ weight: 0, movie: true, settled: false })
    expect(medicineTiming(film, 27800)).toMatchObject({ weight: 0, movie: false, settled: true })
  })

  it('开局状态独立，日初存档不会被当日后续进度覆盖', () => {
    const a = newGame(1)
    const b = newGame(2)
    expect(a.stats).toEqual({ followers: 1, stress: 5, love: 40, dark: 15 })
    expect(a.stats).not.toBe(b.stats)
    const day1 = checkpoint(undefined, a)
    const mid = checkpoint(day1, { ...a, phase: 'intro' })
    const day2 = checkpoint(mid, { ...a, day: 2, part: 0, phase: 'morning' })
    expect(mid.days[1].phase).toBe('login')
    expect(day2.days[2].phase).toBe('morning')
    expect(day1.days[2]).toBeUndefined()
  })

  it('直播只可在夜晚选择一次，锁定期间无法操作', () => {
    const g = free()
    expect(canUse(g, cmd)).toBe(false)
    g.topics.push(cmd.Id)
    expect(canUse(g, cmd)).toBe(true)
    expect(canUse({ ...g, part: 1 }, cmd)).toBe(false)
    expect(canUse({ ...g, used: [cmd.Id] }, cmd)).toBe(false)
    expect(canUse({ ...g, pending: ['x'] }, cmd)).toBe(false)
    expect(canUse({ ...g, phase: 'result' }, cmd)).toBe(false)
  })

  it('状态预估保留原始对象并处理增益和上下限', () => {
    const g = free()
    g.stats = { followers: 1001, stress: 95, love: 1, dark: 98 }
    g.streak = 1
    g.bonus.game = 1
    g.bonus.sns = 1
    expect(predict(g, cmd)).toEqual({ followers: 1109, stress: 100, love: 0, dark: 100 })
    expect(g.stats.stress).toBe(95)
    expect(predict({ ...g, stressMax: 120 }, cmd).stress).toBe(107)
    expect(predict({ ...g, used: ['Angel_5'] }, cmd).stress).toBe(95)
  })

  it('早晨一次仅解锁一个特殊直播素材，按粉丝数和压力上限区分路线', () => {
    const g = free()
    g.stats.followers = 9999
    expect(morningTopic(g)).toBeUndefined()
    g.stats.followers = 29999
    expect(morningTopic(g)).toBe('Angel_1')
    g.topics.push('Angel_1')
    expect(morningTopic(g)).toBeUndefined()
    g.stats.followers = 30000
    expect(morningTopic(g)).toBe('PR_1')
    g.stats.followers = 1000000
    g.topics.push('PR_1', 'Angel_2', 'Angel_3', 'Angel_4')
    expect(morningTopic(g)).toBe('Angel_5')
    expect(morningTopic({ ...g, stressMax: 120 })).toBe('Angel_6')
  })

  it('第十天粉丝目标和特殊结局优先顺序', () => {
    const g = free()
    g.day = 10
    g.stats.followers = 9999
    expect(endingAtNight(g)).toBe('')
    expect(calendarEnding(g)).toBe('Ending_Jikka')
    g.stats.followers = 10000
    expect(calendarEnding(g)).toBe('')
    g.stats = { followers: 10000, love: 100, stress: 120, dark: 0 }
    expect(endingAtNight(g)).toBe('Ending_Stressful')
    g.stats.stress = 0
    expect(endingAtNight(g)).toBe('Ending_Healthy')
    g.stats.dark = 1
    expect(endingAtNight(g)).toBe('Ending_Sukisuki')
    expect(endingAtNight({ ...g, loveMax: 120 })).toBe('')
  })

  it.each([
    [1000000, 80, 80, ['Angel_5'], 'Grand'], [1000000, 80, 80, [], 'Happy'],
    [500000, 80, 59, [], 'Normal'], [500000, 79, 60, [], 'Yarisute'],
    [499999, 60, 60, [], 'Needy'], [499999, 59, 60, [], 'Sucide'],
    [499999, 60, 59, [], 'Work'], [499999, 59, 59, [], 'Bad'],
  ] as const)('第 30 天分支 %i / %i / %i / %j → %s', (followers, love, dark, used, id) => {
    expect(finalEnding({ ...free(), day: 30, used: [...used], stats: { followers, love, dark, stress: 20 } }))
      .toBe('Ending_' + id)
  })
})

