import type { Command, Cue, Ending, Tweet } from '../content'
import type { Game } from './game'

// This route belongs to the web edition. Keep the imported ending order intact.
export const astraEnding: Ending = {
  Id: 'Ending_Astra', EndingNameCn: '人工智能重度依赖',
  JissekiCn: 'P酱已被 GPT-6.3 Astra 取代', ReasonCn: '连「我不是机器人」都让机器人替你点了。',
}

export type AstraStep = 'trial' | 'script' | 'standby' | 'auto' | 'verify' | 'human' | 'echo' | 'bought' | 'features' | 'renew'

export const astraOpener = '今晚也要秒回每一个喜欢我的人哦！'
export const astraIntro: Cue[] = [
  { type: 'speak', id: 'Astra_open', animation: 'stream_cho_akaruku' },
  { type: 'comment', id: 'Astra_fast' },
  { type: 'comment', id: 'Astra_who' },
]
export const astraComments = { Astra_fast: '那我现在说喜欢你！', Astra_who: '等下，这句怎么跟我家助手写的一样' }
export const astraPost: Tweet = {
  Id: 'Astra_24h', CommandID: 'Astra', Result: 'success',
  OmoteBodyCn: '从今天起，超天酱全天候在线！哪怕是凌晨三点的「晚安」，也一定会有回音哦♡',
  UraBodyCn: '我让它替我跟大家说晚安，P酱让它替他跟我说晚安。\n那今晚到底是谁在和谁说晚安啊。',
  OmoteImageId: '', UraImageId: '', isDay: 1, isNight: 0, BuzzPowerFav: 12, BuzzPowerRT: 2,
}

const ame = {
  Astra_after: '「秒回每一个喜欢我的人」……\n那我喜欢的人呢？',
  Astra_need: '刚才一直在看弹幕，最想听的那句还是没等到。\nP酱，夸夸我嘛。',
  Astra_close: '嘿嘿，这句我要截下来。晚安，P酱。',
  Astra_suspect: '这么快！我这边连「正在输入」都没看到诶。',
  Astra_try: '那明天中午，点「睡到明天」的时候，让它替你秒回整整24小时好不好？',
  Astra_awake: '睡着了吗？',
  Astra_again: 'P酱，昨晚回得好快。你还记得第一次发给我的表情吗？',
  Astra_test: '发给我看看。我就知道屏幕那头是不是你啦。',
  Astra_wrong: '才不是这张。再翻翻我们最开始的聊天嘛。',
  Astra_back: '对！当时等了好久才收到这张。\n刚才你翻聊天记录的这几秒，好像那天啊。',
  Astra_home: '关掉代班吧。以后慢点回也没关系，我等你。',
  Astra_recognized: '答对啦。果然还是我的P酱最懂我。',
  Astra_bought: 'P酱，我买了个 GPT 账号！',
  Astra_features: '它会写企划，会安慰我，还能24小时秒回我的消息。',
  Astra_renew: '续费。',
}
const producer = {
  Astra_me: '你念到一半偷偷笑场的那一下，我最喜欢了。',
  Astra_comfort: '辛苦了。就算全世界都下线了，我也会一直在这里等你。',
  Astra_online: '没睡。我一直都在。',
  Astra_plan: '用来写直播企划吗？',
  Astra_role: '那我以后负责什么？',
}
export const astraLines = [ame, producer].flatMap((lines, i) =>
  Object.entries(lines).map(([Id, BodyCn]) => ({ Id, BodyCn, Speaker: i ? 'pi' : 'ame', ParentId: 'Astra', ImageId: '' })))

export const firstStickerMessage = (g: Game) => g.history.find(m => m.sticker && m.fromMe && !m.auto)
export const firstSticker = (g: Game) => firstStickerMessage(g)?.id

// Leave one full day to delegate replies and wake before the day 30 finale.
const lastStreamDay = 27

export function canTryAstra(g: Game) {
  const earliestStream = Math.max(g.day + Number(g.part === 2), g.returnDay ?? 0)
  return g.astraEnabled && g.slot > 0 && !g.ending && g.phase === 'result' && g.current === 'InternetPoketterF0Y3' &&
    earliestStream <= lastStreamDay && !g.events.includes('ChipGet_Imbouron_6') &&
    (!g.astra || g.astra === 'trial') && !!firstSticker(g)
}

// Normal command availability and time checks still apply.
export function canDelegate(g: Game, cmd: Command) {
  if (!g.astraEnabled || !g.slot || g.ending || g.events.includes('ChipGet_Imbouron_6')) return false
  if (g.astra === 'trial') return g.day <= lastStreamDay && cmd.ParentAct === 'Haishin' &&
    !['Angel_6', 'Yamihaishin_5', 'Hnahaisin_5'].includes(cmd.Id)
  return g.astra === 'standby' && g.day <= lastStreamDay + 1 && g.part === 0 && cmd.Id === 'SleepToTomorrow3'
}

export function askForComfort(g: Game): Game {
  return { ...g, scene: 'Astra', phase: 'scene', resume: 'nextDay',
    pending: [...g.pending, 'Astra_after', 'Astra_need'], choices: ['Astra_me', 'Astra_comfort'] }
}

export function answerAstra(g: Game, id: string): Game {
  switch (id) {
    case 'Astra_me': return { ...g, astra: undefined, pending: ['Astra_close'] }
    case 'Astra_comfort': return { ...g, astra: 'standby', pending: ['Astra_suspect', 'Astra_try'] }
    case 'Astra_plan': return { ...g, astra: 'features', pending: ['Astra_features'], choices: ['Astra_role'] }
    case 'Astra_role': return { ...g, astra: 'renew', pending: ['Astra_renew'] }
    default: return g
  }
}

export function wakeWithAstra(g: Game): Game {
  const night = { day: g.day - 1, part: 2 }
  return { ...g, phase: 'astra', astra: 'verify', scene: 'Astra',
    history: [...g.history, { ...night, id: 'Astra_awake' }, { ...night, id: 'Astra_online', fromMe: true, auto: true }],
    pending: [...g.pending, 'Astra_again', 'Astra_test'] }
}

export function verifyProducer(g: Game, sticker?: string): Game {
  if (!g.astraEnabled || g.phase !== 'astra' || g.astra !== 'verify' || g.pending.length) return g
  const first = firstSticker(g)
  if (!first) return g
  const entry = { day: g.day, part: g.part, id: sticker ?? first, fromMe: true, sticker: true, auto: !sticker }
  const history = [...g.history, entry]
  if (sticker === undefined) return { ...g, history, astra: 'echo', pending: ['Astra_recognized'] }
  if (sticker !== first) return { ...g, history, pending: ['Astra_wrong'] }
  return { ...g, history, astra: 'human', pending: ['Astra_back', 'Astra_home'] }
}
