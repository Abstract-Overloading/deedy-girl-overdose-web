import { useEffect, type ReactNode } from 'react'
import { Camera, roomBackground, Sprite } from './Character'
import { ui } from './content'
import { useEnv, useGame } from './context'
import { shiftEnding, shiftResult, type Shift, type ShiftAction } from './engine/shift'
import { effect } from './sound'
import { Panel } from './windows'
import './styles/shift.css'

const cards = {
  full: { title: '下班打卡成功', seal: '全勤', hours: '8 小时', note: '下个班次，时薪加 1 元！', stamp: 'saikouka' },
  early: { title: '下班打卡成功', seal: '早退', hours: '7 小时 55 分', note: '离全勤还差 5 分钟。', stamp: 'pien' },
  onTime: { title: '上班打卡成功', seal: '准点', hours: '刚刚上班', note: '早班已开始，请准时下班。', stamp: 'ok' },
  late: { title: '上班打卡成功', seal: '迟到', hours: '刚刚上班', note: '迟到 5 分钟，早餐还热着。', stamp: 'aseru' },
}
const nightRequest = '今晚谁帮我守一下直播后台呀？'
const breakfast = '谁来陪我吃早饭呀？'
const titleRequest = '今天的直播标题谁来想一下？'

function Say({ children, mine = false }: { children: ReactNode; mine?: boolean }) {
  return <div className={'shift-say' + (mine ? ' mine' : '')}>
    {!mine && <img alt="糖糖" src={ui('icon_ame')} />}
    <span>{children}</span>
  </div>
}

function Choice({ id, children, primary, label }: {
  id: ShiftAction; children: ReactNode; primary?: boolean; label?: string
}) {
  const { send } = useGame()
  return <button type="button" data-shift={id} aria-label={label}
    className={'shift-choice' + (primary ? ' primary' : '')}
    onClick={() => {
      effect(['take', 'decline', 'private', 'work'].includes(id) ? 'jine_send_stamp' : 'pop_tooltip')
      send({ type: 'shift', action: id })
    }}>{children}</button>
}

function ShiftStory({ shift, time }: { shift: Shift; time: string }) {
  const { step, night } = shift
  const result = shiftResult(shift)
  const card = cards[result]
  const full = result === 'full'
  const replay = <div className="shift-replay">
    <Choice id="undoNight">重回 00:05</Choice>
    <Choice id="undoTime">重试 08:00</Choice>
    <Choice id="resume">继续今天</Choice>
  </div>

  switch (step) {
    case 'armed': return null
    case 'offer':
    case 'ready':
      return <>
        <span className="shift-channel">直播工作群（2）　00:05</span>
        <Say>{nightRequest}</Say>
        <Say>有提醒再起来看就好。</Say>
        {step === 'offer' ? <>
          <Say>明早八点记得打卡哦！</Say>
          <div className="shift-controls">
            <Choice id="take" primary>我来</Choice><Choice id="decline">明早接班</Choice>
          </div>
        </> : <>
          <Say mine>{night ? '我来' : '明早接班'}</Say>
          <Say>{night ? '好！那我就放心去睡啦。' : '好，那今晚我自己来。'}</Say>
          <div className="shift-controls"><Choice id="wake" primary>睡到 08:00 ▶</Choice></div>
        </>}
      </>
    case 'alarm':
    case 'snooze':
      return <>
        <span className="shift-channel">糖糖　08:00</span>
        <Say>P酱，你怎么还没打卡啊？</Say>
        {step === 'snooze' && <><Say mine>再睡五分钟……</Say><Say>五分钟到啦！</Say></>}
        <div className="shift-alarm">
          <img alt="" src={ui(step === 'alarm' ? 'icon_watch_noon' : 'stamp_cn_zzz')} />
          <strong>{step === 'alarm' ? '打卡闹钟响了' : '贪睡 5 分钟'}</strong>
          {step === 'alarm' && <small>只提醒一次，请手动打卡。</small>}
        </div>
        <div className="shift-controls">
          <Choice id="punch" primary>{step === 'alarm' ? '现在打卡' : '打卡'}</Choice>
          {step === 'alarm' && <Choice id="snooze">再睡五分钟</Choice>}
        </div>
      </>
    case 'warning':
      return <>
        <span className="shift-channel">考勤系统　08:00</span>
        <div className="shift-warning">
          <b>!</b><strong>早退 5 分钟</strong>
          <span>还没到下班时间。<br />现在打卡将失去全勤奖励。</span>
        </div>
        <Say>你真的要现在打吗？</Say>
        <div className="shift-controls">
          <Choice id="leaveEarly">确认早退</Choice><Choice id="snooze" primary>再睡五分钟</Choice>
        </div>
      </>
    case 'report':
      return <>
        <span className="shift-channel">打卡回执　{time}</span>
        <div className="shift-ticket">
          <small>DEEDY　/　制作人 P酱</small>
          <strong>{card.title}</strong>
          <p>{card.note}</p>
          <img src={ui('stamp_cn_' + card.stamp)} alt="" />
          <b className={'shift-seal ' + result}>{card.seal}</b>
        </div>
        <div className="shift-controls"><Choice id="receipt" primary>查看工资条 ▶</Choice></div>
        {replay}
      </>
    case 'slip':
      return <>
        <span className="shift-channel">电子工资条　/　P酱</span>
        <div className="shift-slip">
          <header>{night ? '夜班' : '早班'}<b>{card.seal}</b></header>
          <div>排班时间<span>{night ? '00:05 — 08:05' : '08:00 — 16:00'}</span></div>
          <div>上班卡<span>{night ? '00:05' : time}</span></div>
          <div>下班卡<span>{night ? time : '未打卡'}</span></div>
          <div>本班时长<span>{card.hours}</span></div>
          <div>下个班次时薪<span>{full ? '20 → 21 元' : '20 元'}</span></div>
        </div>
        <div className="shift-controls">
          <Choice id="lookup">查看上班卡来源</Choice>
          {full && <Choice id="inbox" primary>JINE（2）</Choice>}
        </div>
        {replay}
      </>
    case 'origin':
      return <>
        <span className="shift-channel">上班卡来源　/　只读</span>
        <Say>{nightRequest}</Say>
        <Say mine>{night ? '我来' : '明早接班'}</Say>
        <div className="shift-source">
          <strong>{night ? '00:05　上班打卡成功' : time + '　上班打卡成功'}</strong>
          <p>{night ? '来源　直播工作群 · 接班回复' : '来源　打卡闹钟 · 手动打卡'}</p>
          {night ? '你回复「我来」的那一刻，夜班就开始了。' : '昨晚没有接班。今天的早班从 08:00 开始。'}
        </div>
        <div className="shift-controls"><Choice id="receipt" primary>返回工资条</Choice></div>
        {replay}
      </>
    case 'inbox':
      return <>
        <span className="shift-channel">JINE　/　2 条未读消息</span>
        <div className="shift-thread"><small>私聊　/　糖糖　　　　　　08:06</small>
          <Say>{breakfast}</Say><Choice id="private" label="私聊回复我来">我来</Choice>
        </div>
        <div className="shift-thread"><small>直播工作群（2）　　　　　08:06</small>
          <Say>{titleRequest}</Say><Choice id="work" label="工作群回复我来">我来</Choice>
        </div>
        <p className="shift-prompt">只能先回一条。你要回在哪里？</p>
      </>
    case 'breakfast':
      return <>
        <span className="shift-channel">私聊　/　糖糖　08:06</span>
        <Say>{breakfast}</Say><Say mine>我来</Say>
        <Say>你来就好。电脑别带。</Say>
        <div className="shift-rest"><img src={ui('stamp_cn_love')} alt="" />休息中　·　已关闭工作提醒</div>
        <div className="shift-controls">
          <Choice id="inbox">重选消息</Choice><Choice id="resume" primary>去吃早饭 ▶</Choice>
        </div>
      </>
    case 'overtime':
      return <>
        <span className="shift-channel">直播工作群（2）　08:06</span>
        <Say>{titleRequest}</Say><Say mine>我来</Say>
        <div className="shift-badge">
          <small>DEEDY　/　制作人工作证　#002</small>
          <strong>上班打卡成功</strong>
          <div>08:05 下班　→　08:06 上班</div>
          <div>本次时薪　21 元</div>
          <b>{shiftEnding.JissekiCn}</b>
        </div>
        <div className="shift-controls"><Choice id="finish" primary>收下工牌 ▶</Choice></div>
      </>
  }
}

export function ShiftDesktop({ shift }: { shift: Shift }) {
  const { g } = useGame()
  const { options } = useEnv()
  const { step, night, minute } = shift
  const midnight = step === 'offer' || step === 'ready'
  const after = ['inbox', 'breakfast', 'overtime'].includes(step)
  const clock = midnight ? '00:05' : after ? '08:06' : '08:0' + minute
  const working = step === 'overtime' || (night && ['ready', 'alarm', 'warning', 'snooze'].includes(step)) ||
    (!night && ['report', 'slip', 'origin'].includes(step))
  const clip = step === 'snooze' ? 'sleep' : step === 'warning' ? 'idle_anxiety_a' :
    midnight || step === 'inbox' ? 'egosearching' : step === 'breakfast' || step === 'overtime' ? 'smile' :
    step === 'origin' ? 'idle_normal_c' : step === 'alarm' ? 'idle_iraira_b' : 'idle_happy_a'
  useEffect(() => {
    if (step === 'alarm' || step === 'inbox') effect('Mail')
    else if (step === 'warning') effect('Error')
    else if (step === 'report' || step === 'overtime') effect('Log_In')
    else if (step === 'breakfast') effect('kirarin')
    else if (step === 'offer') effect('jine_recieve')
  }, [step])
  return <div className={'workspace shift-desk' + (midnight ? ' midnight' : '') + (options.reduced ? ' still' : '')}
    data-step={step}>
    <div className="shift-strip"><span>DEEDY　/　制作人考勤</span><span>DAY {String(g.day).padStart(2, '0')}　·　P酱</span></div>
    <Panel title="webcam　/　糖糖" width={608} height={440} x={40} y={98}>
      <Camera bg={roomBackground(g)}>
        <Sprite name={'stream_ame_' + clip} />
        <span className="shift-camera-tag">●　{midnight ? 'NIGHT' : 'MORNING'}</span>
      </Camera>
    </Panel>
    <Panel title="打卡闹钟　/　08:00" width={608} height={432} x={40} y={566}>
      <div className="shift-clock">
        <div><img src={ui(midnight ? 'icon_watch_night' : 'icon_watch_noon')} alt="" />{midnight ? '凌晨' : '早上'}
          <span>制作人　P酱</span>
        </div>
        <time dateTime={clock}>{clock.slice(0, 2)}<i>:</i>{clock.slice(3)}</time>
        <footer><b className={working ? 'on' : ''} />直播后台　{working ? '值班中' : '休息中'}<em>● ● ●</em></footer>
      </div>
    </Panel>
    <Panel title={['slip','report','warning'].includes(step) ? 'Windose　/　考勤中心' : 'JINE　/　P酱'} width={714} height={900} x={684} y={98}>
      <section className="shift-story" key={step} aria-live="polite"><ShiftStory shift={shift} time={clock} /></section>
    </Panel>
    <div className="shift-foot">✦　D E E D Y　　G I R L　　O V E R T I M E　✦</div>
  </div>
}
