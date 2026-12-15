import { astraComments, astraEnding, astraLines, astraOpener, astraPost } from './engine/astra'
import { shiftEnding } from './engine/shift'

export interface Command {
  Id: string
  ParentAct: string
  LabelCn: string
  DescCn: string
  TweetID: string
  PassingTime: number
  FollowerDelta: number
  StressDelta: number
  FavorDelta: number
  YamiDelta: number
  SNS: number
  GameCount: number
  CinePhillCount: number
  ShabekuriCount: number
  OkusuriCount: number
  OirokeCount: number
  Harumagedo: number
}

interface TextEntry { Id: string; BodyCn: string }
interface Line extends TextEntry { Speaker: string; ImageId: string; ParentId: string }
export interface Tweet {
  Id: string
  CommandID: string
  Result: string
  OmoteBodyCn: string
  UraBodyCn: string
  OmoteImageId: string
  UraImageId: string
  isDay: number
  isNight: number
  BuzzPowerFav: number
  BuzzPowerRT: number
}
export interface Ending { Id: string; EndingNameCn: string; JissekiCn: string; ReasonCn: string }
export interface Cue {
  type: 'speak' | 'comment' | 'read' | 'crowd' | 'silent' | 'sound'
  id: string
  reply?: string
  replies?: string[]
  choices?: string[]
  animation?: string
  once?: boolean
  anti?: boolean
  bad?: boolean
}
export interface Broadcast { title: string; cues: Cue[]; music?: string }
export interface Scene {
  input?: boolean
  repeat?: number
  camera?: string
  music?: string
  lines: string[]
  posts: string[]
  next?: string
  changes?: Partial<Record<'stress' | 'followers' | 'dark' | 'love', number>>
  choices?: Record<string, Scene>
}
export type Curve = [number, number, number, number, number][]
export interface TrainLayer {
  parent: number; left: number; top: number; width: number; height: number; x: number; y: number
  color: string; image: string; visible: boolean
  tracks: { x?: Curve; y?: Curve; visible?: Curve; image?: [number, string][] }
}

export interface Place {
  id: string
  active: boolean
  x: number
  y: number
  width: number
  height: number
  icon?: string
  align: 'left' | 'center' | 'right'
  pin: [number, number]
  text: [number, number]
  symbol: [number, number]
  hint: [number, number]
}
export interface ScriptData {
  threads: Record<'Grand' | 'NetShut', { post: string; replies: string[] }[]>
  forumArt: string
  replies: Record<'small' | 'middle' | 'large' | 'Angel', string[]>
  endingOrder: string[]
  completed: Record<number, Scene & { actions: string[]; stream?: string; nextDay?: number; followers?: number }>
  streams: Record<string, Broadcast>
  unlocks: Record<string, string>
  events: Record<string, Scene>
  pools: Record<string, string[]>
  places: Place[]
}
export interface Clip { duration: number; loop: boolean; frames: [number, string][] }
export interface AlbumEntry { file: string; title: string }
type Pictures = Record<string, [number, number, 'ui'?]>

interface Tables {
  Album: AlbumEntry[]
  Journeys: TrainLayer[][]
  Numbers: Record<string, string[]>
  EndScreen: { label: string; title: string; credits: string; thanks: string; bitmap: string[] }
  SystemText: TextEntry[]
  Line: Line[]
  Tooltip: TextEntry[]
  TenComment: TextEntry[]
  KusoComment: TextEntry[]
  MobComment: { Id: string; BodyCh: string; timing: string; Rank: number }[]
  Tweet: Tweet[]
  Ending: Ending[]
  Cmd: Command[]
  Act: { Id: string; TitleCn: string }[]
  KRep: (TextEntry & { ParentID: string; IconId: string; ImageId: string; UserId: string })[]
  Kitune: (TextEntry & { FollowerRank: string; ResNumber: number })[]
  Egosa: (TextEntry & { Type: string; Jouken: string })[]
  yakujo: TextEntry[]
  Apps: { appType: number; FirstWidth: number; FirstHeight: number; FirstPosX: number; FirstPosY: number }[]
}

function byId<T extends { Id: string }>(rows: T[]): Record<string, T> {
  return Object.fromEntries(rows.map(row => [row.Id, row]))
}

const textMap = (rows: TextEntry[]): Record<string, string> =>
  Object.fromEntries(rows.map(row => [row.Id, row.BodyCn?.replaceAll('\r', '')]))

export function indexContent(tables: Tables, story: ScriptData, animations: Record<string, Clip>, pictures: Pictures = {}) {
  return {
    ...story, tables, animations, pictures,
    text: textMap(tables.SystemText), tips: textMap(tables.Tooltip),
    lines: byId([...tables.Line, ...astraLines]), tweets: byId([...tables.Tweet, astraPost]),
    commentsByPost: byId(tables.KRep), commands: byId(tables.Cmd),
    endings: byId([...tables.Ending, astraEnding, shiftEnding]), acts: byId(tables.Act),
    talks: Object.assign(textMap(tables.TenComment), { Astra_open: astraOpener }),
    comments: Object.assign(textMap(tables.KusoComment), Object.fromEntries(tables.MobComment.map(r => [r.Id, r.BodyCh])), astraComments),
  }
}
export type Content = ReturnType<typeof indexContent>

async function load<T>(file: string): Promise<T> {
  const response = await fetch('/local/' + file + '.json')
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('找不到本地资源 ' + file)
  }
  return response.json()
}

export async function loadContent(): Promise<Content> {
  const [tables, story, animations, pictures] = await Promise.all([
    load<Tables>('tables'), load<ScriptData>('story'), load<Record<string, Clip>>('animations'),
    load<Pictures>('pictures'),
  ])
  if (!story.threads?.Grand.length || !story.threads?.NetShut.length || !tables.Album?.length ||
    !pictures.auto_ending || !pictures.Ngocredits_1 || !tables.Numbers?.['▶'] || tables.Journeys?.length !== 4 ||
    !tables.EndScreen?.bitmap?.length || !story.endingOrder?.length || !story.streams.Haishin_Day0 ||
    !story.streams.Hnahaisin_5 || !story.streams.Ending_Ginga_haishin?.music || !tables.MobComment?.length ||
    !story.streams.Gamejikkyou_1?.cues.some(cue => cue.type === 'crowd') ||
    !story.streams.Ending_Meta_haishin?.cues.some(x => x.choices?.length) || story.forumArt === undefined || !story.replies?.Angel?.length ||
    !story.events?.Scenario_Yachin || !story.events.Event_Dialog || !story.events.Event_Instead?.input || !story.completed?.[30] ||
    !story.places?.[0]?.pin || story.places[0].active === undefined || !animations.stream_ame_idle ||
    [...'abcdg'].some(id => !animations['stream_ame_drag_' + id]))
    throw new Error('本地资源不完整或版本过旧')
  return indexContent(tables, story, animations, pictures)
}

export const ui = (name: string) => '/local/ui/' + name + '.png'
export const frame = (name: string) => '/local/frames/' + name + '.png'
export const validText = (s?: string): s is string => !!s && s !== 'N/A' && s !== 'None'

