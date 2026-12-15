import { useEffect, useState } from 'react'
import { useEnv } from './context'
import { loadEndings } from './engine/save'
import { astraEnding } from './engine/astra'
import { shiftEnding } from './engine/shift'
import { PixelText } from './PixelText'
import { effect, music, stopEffect } from './sound'

const extras = [
  { entry: astraEnding, badge: 'EX', css: 'end-extra', hint: 'P酱也想下班吗？去「因特网」自我搜索，留意那条招人代班的广告。' },
  { entry: shiftEnding, badge: 'EX2', css: 'end-shift', hint: '第 2 天起，在「睡觉 → 睡到明天」给 P 酱设个 08:00 的打卡闹钟。' },
]

export function EndingBlocks({ current }: { current?: string }) {
  const { content, options } = useEnv()
  const [seen] = useState(loadEndings)
  const [hovered, show] = useState('')
  const extra = extras.find(item => item.entry.Id === hovered)
  const focus = extra && !options.astraEnabled ? undefined : content.endings[hovered]
  const hidden = extra && !seen.has(hovered) && current !== hovered
  return <div className="end-blocks" role="list" aria-label="结局记录">
    {content.endingOrder.map(id => {
      const entry = content.endings[id]
      const done = current === id || seen.has(id)
      return <div key={id} className={'end-block' + (done ? ' achieved' : '') + (current === id ? ' current' : '')}
        role="listitem" aria-label={entry.EndingNameCn + (done ? ' 已达成' : ' 未达成')}
        tabIndex={current ? -1 : 0} onMouseEnter={() => show(id)} onMouseLeave={() => show('')}
        onFocus={() => show(id)} onBlur={() => show('')} />
    })}
    {options.astraEnabled && extras.map(({ entry, badge, css }) => {
      const done = current === entry.Id || seen.has(entry.Id)
      return <div key={entry.Id} role="listitem" tabIndex={current ? -1 : 0}
        className={css + (done ? ' achieved' : '') + (current === entry.Id ? ' current' : '')}
        aria-label={done ? entry.EndingNameCn + ' 已达成' : badge + ' 隐藏结局 未达成'}
        onMouseEnter={() => show(entry.Id)} onMouseLeave={() => show('')}
        onFocus={() => show(entry.Id)} onBlur={() => show('')}>{badge}</div>
    })}
    {!current && focus && <div className="end-tip" role="tooltip">
      <strong>{hidden ? extra.badge + '　？？？' : focus.EndingNameCn}</strong>
      <span>{hidden ? extra.hint : focus.JissekiCn}</span>
    </div>}
  </div>
}

export function EndingScreen({ id, close }: { id: string; close: () => void }) {
  const { content } = useEnv()
  const screen = content.tables.EndScreen
  useEffect(() => {
    music('')
    effect('bluescreen')
    return () => stopEffect('bluescreen')
  }, [])
  useEffect(() => {
    const leave = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey || event.key === 'Tab') return
      event.preventDefault()
      event.stopImmediatePropagation()
      close()
    }
    window.addEventListener('keydown', leave, true)
    return () => {
      window.removeEventListener('keydown', leave, true)
    }
  }, [close])
  return <section className="ending" role="dialog" aria-label="结局" onClick={close}>
    <div className="end-label">{screen.label}</div>
    <EndingBlocks current={id} />
    <PixelText className="end-heading" label={screen.title} rows={screen.bitmap} />
    <h2>{content.endings[id].EndingNameCn}</h2>
    <div className="end-credits">{screen.credits}</div>
    <button className="retro" aria-label="回到标题">{screen.thanks}</button>
  </section>
}
