import { useEffect, useState } from 'react'
import { Camera, roomBackground, Sprite } from './Character'
import { ui } from './content'
import { useGame } from './context'
import { astraEnding, firstStickerMessage } from './engine/astra'
import { Jine } from './Jine'
import { effect } from './sound'
import { Panel } from './windows'
import './styles/astra.css'

// The little desktop assistant changes from an empty shell to a smiling P.
function Assistant({ active }: { active: boolean }) {
  return <svg className="astra-bot" aria-hidden viewBox="0 0 32 30" shapeRendering="crispEdges">
    <path fill="currentColor" d="M14 0h4v4h-1v3h9v2h2v4h3v9h-3v3h-3v2h-6v3h-6v-3H7v-2H4v-3H1v-9h3V9h2V7h9V4h-1z" />
    <path fill="#fbecff" d="M6 11h2V9h16v2h2v12h-2v2H8v-2H6z" />
    <path fill="#9ef6f2" d="M3 15h2v5H3zm24 0h2v5h-2zM7 21h18v2H7z" />
    <path fill="currentColor" d="M8 12h16v9H8z" />
    <path fill="#ff86da" d="M15 1h2v2h-2zM9 18h3v2H9zm11 0h3v2h-3z" />
    <path fill="#fff" d={active ? 'M10 16h1v-2h2v2h1v1h-4zm8 0h1v-2h2v2h1v1h-4zm-4 2h4v1h-1v1h-2v-1h-1z' :
      'M11 14h2v3h-2zm8 0h2v3h-2zm-5 5h4v1h-4z'} />
  </svg>
}

export function AstraDesktop() {
  const { g, send } = useGame()
  const verifying = g.astra === 'verify'
  const human = g.astra === 'human'
  const copied = !human && !verifying
  const stamp = firstStickerMessage(g)
  const final = g.astra === 'renew' && !g.pending.length
  const clip = verifying ? 'idle_anxiety_a' : human ? 'smile' : final ? 'selfie' : 'idle_happy_a'
  useEffect(() => {
    if (g.astra === 'echo') effect('Log_In')
    if (g.astra === 'human') effect('kirarin')
    if (final) effect('Mail')
  }, [g.astra, final])
  return <div className={'workspace astra-desk' + (copied ? ' copied' : '')}>
    <Panel title="webcam" width={650} height={472} x={48} y={76}>
      <Camera bg={roomBackground(g)}>
        <Sprite name={'stream_ame_' + clip} />
        <span className="astra-time">DAY {g.day}　12:00</span>
      </Camera>
    </Panel>
    <Panel title="Windose 安全中心　/　人机验证" width={650} height={408} x={48} y={576}>
      <div className="astra-identity" aria-live="polite">
        <div><Assistant active={copied} /><span>GPT-6.3 Astra<small>24 小时代班已结束</small></span></div>
        {verifying ? <>
          <p>请在 JINE 里发出你第一次给糖糖的表情。<br />通过验证的一方将保留制作人权限。</p>
          <button disabled={!!g.pending.length} onClick={() => send({ type: 'astra', action: 'verify' })}
            className="astra-option"><i aria-hidden />让 Astra 替我验证</button>
        </> : <>
          {stamp && <div className="astra-match">
            <span>第 {stamp.day} 天　P酱</span>
            <img src={ui('stamp_cn_' + stamp.id)} alt="最初的表情" />
            <i aria-hidden>▶▶▶</i>
            <img src={ui('stamp_cn_' + stamp.id)} alt="验证的表情" />
            <span>刚刚　{human ? 'P酱' : 'Astra'}</span>
          </div>}
          <p>人机验证通过。欢迎回来，P酱！</p>
          <div className="astra-owner">当前制作人<b>{human ? 'P酱' : 'GPT-6.3 Astra'}</b></div>
          <small>{human ? '已停止自动回复。' : final ? 'P酱的剩余权限　/　续费' : '已同步P酱的聊天记录和表情。'}</small>
        </>}
      </div>
    </Panel>
    <Panel title={'JINE　/　' + (copied ? 'Astra 已登录' : 'P酱')} className="astra-chat" width={650} height={908} x={738} y={76}>
      <Jine visible />
    </Panel>
  </div>
}

export function AstraReceipt({ finish }: { finish: () => void }) {
  const { g } = useGame()
  const stamp = firstStickerMessage(g)
  const [origin, recall] = useState(false)
  useEffect(() => { effect('kirarin') }, [])
  return <div className="workspace astra-desk copied final-story">
    <div className="astra-receipt">
      <header><Assistant active /><span>ASTRA　/　DAY {String(g.day).padStart(2, '0')}<small>糖糖买了 GPT 账号</small></span></header>
      <h2>自动续费凭证</h2>
      <div>直播企划<b>GPT-6.3 Astra</b></div>
      <div>情绪安慰<b>GPT-6.3 Astra</b></div>
      <div>24 小时秒回<b>GPT-6.3 Astra</b></div>
      <div className="astra-payer">续费人<b>P酱</b></div>
      <div className="astra-seal">已续费</div>
      <div className="astra-sign"><span>电子签名</span>{stamp &&
        <button onClick={() => { effect('pop_tooltip'); recall(!origin) }} aria-pressed={origin}>
          <img src={ui('stamp_cn_' + stamp.id)} alt="P酱第一次发的表情" />
          <span>{origin ? '回到续费对话' : '查看签名出处'}</span>
        </button>}
      </div>
      <footer>{astraEnding.JissekiCn}<strong>【结局解锁：{astraEnding.EndingNameCn}】</strong></footer>
      <button className="retro" onClick={finish}>收下账单 ▶</button>
    </div>
    <Panel title={origin && stamp ? 'JINE　/　第 ' + stamp.day + ' 天（只读）' : 'JINE　/　P酱（只读）'}
      className="astra-chat receipt-chat" width={650} height={908} x={738} y={76}>
      <Jine visible receipt origin={origin} />
    </Panel>
  </div>
}
