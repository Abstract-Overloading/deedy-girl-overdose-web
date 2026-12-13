import { useEffect, useState } from 'react'
import { useEnv } from './context'
import { loadEndings } from './engine/save'
import { PixelText } from './PixelText'
import { effect, music, stopEffect } from './sound'

export function EndingBlocks({ current }: { current?: string }) {
  const { content } = useEnv()
  const [seen] = useState(loadEndings)
  const [hovered, show] = useState('')
  const focus = content.endings[hovered]
  return <div className="end-blocks" role="list" aria-label="结局记录">
    {content.endingOrder.map(id => {
      const entry = content.endings[id]
      const done = current === id || seen.has(id)
      return <div key={id} className={'end-block' + (done ? ' achieved' : '') + (current === id ? ' current' : '')}
        role="listitem" aria-label={entry.EndingNameCn + (done ? ' 已达成' : ' 未达成')}
        tabIndex={current ? -1 : 0} onMouseEnter={() => show(id)} onMouseLeave={() => show('')}
        onFocus={() => show(id)} onBlur={() => show('')} />
    })}
    {!current && focus && <div className="end-tip" role="tooltip">
      <strong>{focus.EndingNameCn}</strong><span>{focus.JissekiCn}</span>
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
