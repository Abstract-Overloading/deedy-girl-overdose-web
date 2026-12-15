import { Panel } from './windows'
import { useEffect, useState } from 'react'
import { useEnv, useGame, useTimer } from './context'
import { ui, validText, type Place } from './content'
import { actionIds, canUse, format, keys, medicineSheets, streamSlots, type Group, type Stats } from './engine/rules'
import { astraOpener, canDelegate } from './engine/astra'
import { canSetAlarm } from './engine/shift'
import { SearchResults } from './Network'
import { ActionButton, icons, labels } from './ActionButton'
import { Digits } from './PixelText'
import { Social } from './Social'
import './styles/actions.css'

export const shortcuts: Record<Group, [string, string, number]> = {
  stream: ['直播', 'youtube', 103], play: ['陪玩', 'asobu', 235], sleep: ['睡觉', 'neru', 352],
  meds: ['吃药', 'okusuri', 475], net: ['因特网', 'internet', 592], out: ['出门', 'odekake', 715],
}
const actionIcons: Record<string, string> = {
  EntameGame: 'game', PlayIchatuku: 'ichatsuku', PlayMakeLove: 'hnakoto', InternetPoketterEgosa: 'egosearch',
  InternetYoutube: 'movie', InternetPoketter: 'twitter', Internet2ch: '2ch', InternetDeai: 'tinder',
  SleepToNight: 'neru_night', SleepToTomorrow: 'neru_noon', SleepToTwilight: 'neru_evening',
}
const statusNames = { stress: 'Stress', love: 'Affection', dark: 'Mental' }

// Each 2-second sample occupies one of the 30 columns shown in Task Manager.
function HistoryBar({ percent }: { percent: number }) {
  const [samples, update] = useState<number[]>(() => Array(29).fill(percent))
  useEffect(() => {
    if (samples.every(n => n === percent)) return
    const timer = window.setTimeout(() => update([...samples.slice(1), percent]), 2000)
    return () => clearTimeout(timer)
  }, [percent, samples])
  return <div className="meter" aria-hidden>
    <svg viewBox="0 0 29 100" preserveAspectRatio="none" shapeRendering="crispEdges">
      {samples.map((h, x) => <rect key={x} x={x} y={100 - h} width="1" height={h} />)}
    </svg>
    <i style={{ height: percent + '%' }} />
  </div>
}

export function Status({ previous }: { previous?: Stats }) {
  const { g } = useGame()
  const { content: c } = useEnv()
  const followers = g.stats.followers
  const [showChange, show] = useState(!!previous)
  useTimer(showChange ? 1800 : null, () => show(false))
  const [change, track] = useState({ followers, diff: followers })
  useEffect(() => {
    track(last => last.followers === followers ? last : { followers, diff: followers - last.followers })
  }, [followers])
  return <div className="status">
    {keys.map((k, index) => {
      const val = g.stats[k]
      const diff = val - (previous?.[k] ?? val)
      const max = k === 'stress' ? g.stressMax : k === 'love' ? g.loveMax : 100
      const tip = c.tips[['ToolTip_Follower', 'ToolTip_Stress', 'ToolTip_Love', 'ToolTip_Yamido'][index]]
      const alert = (k === 'stress' && val >= 80) || (k === 'dark' && val === 0) || (k === 'love' && (!val || val === max))
      const topic = k === 'followers' ? change.diff :
        c.text['Status_' + statusNames[k] + String(Math.min(Math.floor(val / 20), 4) * 20).padStart(2, '0')]
      const value = previous && diff ? diff : topic
      return <div key={k} className={'stat ' + k + (alert ? ' danger' : '')} title={tip} data-stat={k}>
        <img src={ui('icon_status_' + icons[k])} alt="" />
        <div className="stat-value"><span>{labels[k]}</span>
          <strong><Digits value={previous ? format(val) : val} /></strong>{k !== 'followers' && <small><Digits value={'/' + max} /></small>}</div>
        {k !== 'followers' && <HistoryBar percent={val / max * 100} />}
        <span className={'stat-tip' + (showChange && diff ? ' diff' : '')}>
          {typeof value === 'number' ? <Digits value={(value > 0 ? '+' : '') + value} /> : value}
        </span>
      </div>
    })}
  </div>
}

function position([x, y]: [number, number]) {
  return { left: 'calc(50% + ' + x + 'px)', top: 'calc(50% + ' + y + 'px)' }
}

function Landmark({ place }: { place: Place }) {
  const { content: c } = useEnv()
  const cmd = c.commands[place.id]
  return <ActionButton className="place" cmd={cmd} label={cmd.LabelCn} badgeStyle={position(place.hint)}
    style={{ ...position([place.x, place.y]), width: place.width, height: place.height }}>
    {place.icon && <img className="symbol" style={position(place.symbol)} src={ui(place.icon)} alt="" />}
    <img className="pin" style={position(place.pin)} src={ui('odekake_map_pin')} alt="" />
    <span className={place.align} style={position(place.text)}>{cmd.LabelCn}</span>
  </ActionButton>
}

export type NetworkApp = 'forum' | 'dating'
export function Actions({ group, open }: { group: Group; open: (id: NetworkApp) => void }) {
  const { content: c } = useEnv()
  const { g } = useGame()
  const ids = actionIds(group, g, c)
  if (group === 'out') return <div className="map">
    {c.places.filter(p => ids.includes(p.id)).map(p => <Landmark key={p.id} place={p} />)}
  </div>
  if (group === 'stream') return <StreamChooser ids={ids} />
  const web = group === 'net'
  const options = group === 'sleep' ? ['SleepToTwilight1', 'SleepToNight' + Math.max(1, 2 - g.part), ids.at(-1)!] : ids
  return <div className={'actions ' + group}>
    {web ? <div className="internet-heading">
      <img src={ui('icon_desktop_yapoo')} alt="Internet!" />
      <i /><i />
    </div> : <div className="group-heading">
      <img src={ui('icon_desktop_' + shortcuts[group][1])} alt="" />{shortcuts[group][0]}
      {group === 'sleep' && canDelegate(g, c.commands[ids.at(-1)!]) &&
        <small className="astra-reminder">睡到明天可开启 24 小时秒回</small>}
      {group === 'sleep' && canSetAlarm(g, c.commands[ids.at(-1)!]) &&
        <small className="astra-reminder">睡到明天可设打卡闹钟</small>}
    </div>}
    <div className="action-list">
      {options.map(id => {
        const cmd = c.commands[id]
        const sub = cmd.ParentAct === 'Internet2ch' ? 'forum' : cmd.ParentAct === 'InternetDeai' ? 'dating' : null
        const label = sub === 'forum' ? c.text.Shortcut_Keijiban : c.acts[cmd.ParentAct].TitleCn
        return <ActionButton key={id} cmd={cmd} disabled={!ids.includes(id)} onSelect={sub ? () => open(sub) : undefined}>
          <img className="action-icon" src={ui('icon_desktop_' + actionIcons[cmd.ParentAct])} alt="" />
          <span>{label}</span>
        </ActionButton>
      })}
    </div>
  </div>
}

function TopicCard({ id }: { id: string }) {
  const { content: c } = useEnv()
  const level = id.startsWith('Angel_') ? 5 : Number(id.split('_')[1])
  const background = id ? 'netachip_00' + level : 'netachip_alpha_unknown'
  const title = id && c.talks[c.streams[id].title]
  return <span className="topic" style={{ backgroundImage: 'url(' + ui(background) + ')' }}>
    {id && <small>{c.commands[id].LabelCn}</small>}
    <span>{title || '???'}</span>
  </span>
}

function StreamChooser({ ids }: { ids: string[] }) {
  const { content: c } = useEnv()
  const { g } = useGame()
  const [selection, select] = useState('')
  const [draft, write] = useState(false)
  const [page, turn] = useState(0)
  const slots = streamSlots(g, c)
  const pages = Math.ceil(slots.length / 12)
  const current = ids.includes(selection) && c.commands[selection]
  return <div className="actions stream">
    {current ? <div className="detail">
      <img src={ui('icon_desktop_youtube2')} alt="" />
      <TopicCard id={selection} />
      {draft ? <p>开场白「{astraOpener}」</p> : <p>{validText(current.DescCn) && current.DescCn}</p>}
      {canDelegate(g, current) && <button className="astra-option" aria-pressed={draft} onClick={() => write(!draft)}>
        <i aria-hidden />{draft ? '已采用 Astra 的企划 · 撤销' : '让 Astra 写企划'}
      </button>}
      <div className="buttons">
        <button className="reselect" onClick={() => { select(''); write(false) }}>{c.text.Reselect}</button>
        <ActionButton className="retro" cmd={current} delegate={draft}>{canUse(g, current) ? c.text.haisin_start_button : '晚上才能直播'}</ActionButton>
      </div>
    </div> : <>
      <div className="action-list">
        {slots.slice(page * 12, (page + 1) * 12).map((id, i) => id ?
          <ActionButton key={id} cmd={c.commands[id]} disabled={!ids.includes(id)} onSelect={() => select(id)}>
            <TopicCard id={id} />
          </ActionButton> :
          <div key={i} className="unknown" title={c.tips.tutorial_neta}><TopicCard id="" /></div>)}
      </div>
      <nav aria-label="素材翻页">
        <button aria-label="上一页" onClick={() => turn((page + pages - 1) % pages)}><img src={ui('peger_prev')} alt="" /></button>
        {Array.from({ length: pages }, (_, i) => <button key={i} aria-label={'第' + (i + 1) + '页'}
          aria-current={i === page ? 'page' : undefined} onClick={() => turn(i)}>
          <img src={ui(i === page ? 'page_now' : 'page_blank')} alt="" />
        </button>)}
        <button aria-label="下一页" onClick={() => turn((page + 1) % pages)}><img src={ui('pager_next')} alt="" /></button>
      </nav>
    </>}
  </div>
}

const packs = ['icon_window_daypass_none', 'bron_base', 'icon_window_hiporon_none', 'icon_window_happa', 'icon_window_psyche']
export function Medicine({ index }: { index: number }) {
  const { content: c } = useEnv()
  const { g } = useGame()
  const [count, setCount] = useState(0)
  const options = medicineSheets(g)[index]
  if (!options) return null
  const table = c.tables.yakujo
  const start = 5 * (index + 1)
  const name = table[start].BodyCn
  const pack = index < 3
  const threshold = index === 1 ? 1 : 2
  const selected = pack && count < threshold ? undefined : c.commands[options[Number(pack && count > threshold)]]
  const artwork = <>
    <img src={ui(packs[index])} alt={name} />
    {index === 1 && count < 4 && <img className="bottle" src={ui('bron_tablet_00' + (count + 1))} alt="" />}
    {(index === 0 || index === 2) && Array.from({ length: 6 }, (_, n) => {
      const file = index === 0 ? 'icon_window_daypass_tablet' : 'icon_window_hiporon_capsule' + ([3, 4].includes(n) ? 2 : 1)
      const y = (index === 0 ? [-43, 7, 55] : [-51, -1, 49])[Math.floor(n / 2)]
      return n >= count && <img key={n} className="tablet" src={ui(file)} alt="" style={position([n % 2 ? 30 : -29, y])} />
    })}
  </>
  return <div className="medicine">
    <div className="medicine-box">
      {pack ? <ActionButton className="pack" label={name} cmd={c.commands[options[1]]}
        onSelect={() => setCount(n => (n + 1) % (index === 1 ? 5 : 7))}>{artwork}</ActionButton> :
        <ActionButton className="pack" label={name} cmd={c.commands[options[0]]}>{artwork}</ActionButton>}
      {selected && <ActionButton className="retro" cmd={selected}>{c.acts[selected.ParentAct].TitleCn}</ActionButton>}
    </div>
    <dl>{[0, 2, 3, 4].map(n => <div key={n}><dt>{table[n].BodyCn}</dt><dd>{table[start + n].BodyCn}</dd></div>)}</dl>
  </div>
}

export function Result() {
  const { g, send } = useGame()
  const { content: c } = useEnv()
  const posts = g.actionPosts ?? g.feed.filter(t => t.day === g.day && t.part === g.part).map(t => t.id)
  const search = g.current === 'InternetPoketterF0Y3'
  const title = g.current === 'Haishin_Day0' ? c.talks[c.streams.Haishin_Day0.title] : c.commands[g.current].LabelCn
  const box = (id: number) => c.tables.Apps.find(a => a.appType === id)!
  const status = box(24)
  const feed = box(20)
  const results = box(45)
  const [front, raise] = useState(search ? 'search' : 'status')
  return <div className="modal result result-view">
    {!!posts.length && <Panel title="Poketter" className="result-posts"
      width={feed.FirstWidth} height={feed.FirstHeight} x={718 + feed.FirstPosX - feed.FirstWidth / 2}
      y={520 - feed.FirstPosY - feed.FirstHeight / 2} onFocus={() => raise('posts')} z={front === 'posts' ? 2 : 1}>
      <Social publishing />
    </Panel>}
    {search && <Panel title={c.text.Window_Egosa} width={results.FirstWidth} height={results.FirstHeight}
      x={718 + results.FirstPosX - results.FirstWidth / 2} y={520 - results.FirstPosY - results.FirstHeight / 2}
      onFocus={() => raise('search')} z={front === 'search' ? 2 : 1}>
      <SearchResults />
    </Panel>}
    <Panel title="任务管理器" width={status.FirstWidth} height={status.FirstHeight}
      x={status.FirstPosX} y={1080 - status.FirstPosY} onFocus={() => raise('status')} z={front === 'status' ? 2 : 1}>
      <Status previous={g.before} />
    </Panel>
    <div className="result-summary">
      <h2>{title}</h2>
      {g.unlocked.length > 0 && <div className="new-topic">
        <img src={ui('Badge')} alt="" />获得直播素材
        {g.unlocked.map(id => <div key={id}>★ {c.commands[id].LabelCn}</div>)}
      </div>}
      <button className="retro" onClick={() => send({ type: 'proceed' })}>继续</button>
    </div>
  </div>
}

