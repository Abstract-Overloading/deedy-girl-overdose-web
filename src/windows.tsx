import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useEnv } from './context'
import { ui } from './content'
import { clamp } from './engine/rules'
import { effect, previewVolume } from './sound'

interface Props {
  title: string
  icon?: string
  className?: string
  children: ReactNode
  width: number
  height: number
  x?: number
  y?: number
  z?: number
  active?: boolean
  hidden?: boolean
  moveTo?: { left: number; top: number }
  onFocus?: () => void
  onClose?: () => void
  onMinimize?: () => void
}

export function Panel({ title, icon, className = '', children, width, height,
  x = (1436 - width) / 2, y = (1032 - height) / 2, z = 1, active = true, hidden,
  moveTo, onFocus, onClose, onMinimize }: Props) {
  const { scale } = useEnv()
  const [position, move] = useState({ left: x, top: y })
  const { left, top } = position
  const [restore, setRestore] = useState<{ left: number; top: number }>()
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  useLayoutEffect(() => {
    if (!moveTo) return
    setRestore(undefined)
    move(moveTo)
  }, [moveTo])

  function start(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    setRestore(undefined)
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { dx: e.clientX / scale - left, dy: e.clientY / scale - top }
  }
  function slide(e: PointerEvent<HTMLElement>) {
    if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    move({
      left: clamp(Math.round(e.clientX / scale - drag.current.dx), 46 - width, 1390),
      top: clamp(Math.round(e.clientY / scale - drag.current.dy), 0, 992),
    })
  }
  return <section role="dialog" aria-label={title} hidden={hidden}
    className={'panel ' + (active ? 'active ' : '') + (position === moveTo ? 'relocating ' : '') + className}
    style={{ left, top, width, height, zIndex: z }} onPointerDown={onFocus}>
    <header className="bar" onPointerDown={start} onPointerMove={slide}
      onLostPointerCapture={() => { drag.current = null }}
      onDoubleClick={e => {
        if (!(e.target as HTMLElement).closest('button')) { setRestore(undefined); move({ left: x, top: y }) }
      }}>
      {icon && <img src={ui(icon)} alt="" />}<span>{title}</span>
      {onMinimize && <button aria-label="最小化" onClick={onMinimize}><img src={ui('button_minimize')} alt="" /></button>}
      {onMinimize && <button aria-label={restore ? '还原位置' : '居中'} onClick={() => {
        setRestore(restore ? undefined : { left, top })
        move(restore ?? { left: Math.round((1436 - width) / 2), top: Math.round((1032 - height) / 2) })
      }}><img src={ui('button_maximize')} alt="" /></button>}
      {onClose && <button aria-label="关闭" onClick={() => { effect('window_close'); onClose() }}>
        <img src={ui('button_close')} alt="" />
      </button>}
    </header>
    <div className="pane">{children}</div>
  </section>
}

export function Modal({ children, layer = 200 }: { children: ReactNode; layer?: number }) {
  return <div className="modal" style={{ zIndex: layer }}>{children}</div>
}

export function Confirm({ message, yes, no }: { message: string; yes: () => void; no: () => void }) {
  return <Modal layer={500}>
    <Panel title="确认" icon="icon_game" width={610} height={290} onClose={no}>
      <div className="confirmation">
        <div>{message}</div>
        <div className="buttons">
          <button className="retro" onClick={yes}>确定</button>
          <button className="retro" onClick={no}>取消</button>
        </div>
      </div>
    </Panel>
  </Modal>
}

export function Settings({ close }: { close: () => void }) {
  const { options, configure, fullscreen, content: c } = useEnv()
  const [draft, edit] = useState(options)
  const [mode, choose] = useState(document.fullscreenElement ? 'full' : options.resolution)
  const applied = useRef(false)
  const app = c.tables.Apps.find(row => row.appType === 18)!
  useEffect(() => () => {
    // Escape, the title bar and Cancel all discard the mix being auditioned.
    if (!applied.current) previewVolume(options)
  }, [options])
  function apply() {
    applied.current = true
    configure({ ...draft, resolution: mode === 'equal' ? 'equal' : 'window' })
    if ((mode === 'full') !== !!document.fullscreenElement) fullscreen()
    close()
  }
  return <Modal layer={400}>
    <Panel title={c.text.Start_Menu_Config} icon="icon_gear" width={app.FirstWidth} height={app.FirstHeight}
      x={app.FirstPosX} y={1080 - app.FirstPosY} onClose={close}>
      <div className="settings">
        {(['music', 'effects'] as const).map(k => <div className="volume" key={k}>
          <label htmlFor={k}>{k === 'music' ? c.text.Config_BGM : c.text.Config_SE}</label>
          <output htmlFor={k}>{draft[k]}</output>
          <input id={k} type="range" min="0" max="100" value={draft[k]} onChange={e => {
            const next = { ...draft, [k]: Number(e.target.value) }
            edit(next)
            previewVolume(next)
          }} />
        </div>)}
        <div className="language">{c.text.Config_Language}<span>简体中文</span></div>
        <label>消息速度
          <select value={draft.speed} onChange={e => edit({ ...draft, speed: Number(e.target.value) })}>
            <option value="1">普通</option><option value="2">较快</option><option value="5">很快</option>
          </select>
        </label>
        <label>减少闪烁与动效
          <input type="checkbox" checked={draft.reduced} onChange={e => edit({ ...draft, reduced: e.target.checked })} />
        </label>
        <fieldset>
          <legend>{c.text.System_ScreenSize}</legend>
          {['full', 'equal', 'window'].map((size, index) => <label key={size}
            title={['全屏', '960 × 540', '1920 × 1080'][index]}>
            <input type="radio" name="resolution" checked={mode === size}
              disabled={size === 'full' && !document.fullscreenEnabled} onChange={() => choose(size)} />
            {c.text['System_ScreenSize' + (index + 1)]}
          </label>)}
        </fieldset>
        <div className="buttons"><button onClick={close} className="retro">{c.text.Dialog_Cancell}</button>
          <button onClick={apply} className="retro">{c.text.Dialog_OK}</button>
        </div>
      </div>
    </Panel>
  </Modal>
}

