import { useEffect, useRef, useState } from 'react'
import { ui, type Curve, type TrainLayer } from './content'
import { useEnv, useGame, useTimer } from './context'
import { Panel } from './windows'
import { music } from './sound'

function sample(track: Curve | undefined, time: number, fallback: number) {
  const key = track?.findLast(([at]) => at <= time)
  if (!key) return fallback
  const [at, a, b, c, d] = key
  const t = time - at
  return ((a * t + b) * t + c) * t + d
}

async function texture(name: string, color: string) {
  const image = new Image()
  image.src = ui(name)
  await image.decode()
  if (color === '#ffffffff') return image
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, image.width, image.height)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(image, 0, 0)
  return canvas
}

function draw(ctx: CanvasRenderingContext2D, layers: TrainLayer[], images: Map<string, CanvasImageSource>, time: number) {
  const positions: { x: number; y: number; visible: boolean }[] = []
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  for (const layer of layers) {
    const { tracks, width, height } = layer
    const parent = positions[layer.parent]
    const x = (parent?.x ?? 0) + layer.left + sample(tracks.x, time, layer.x)
    const y = (parent?.y ?? 0) + layer.top - sample(tracks.y, time, layer.y)
    const visible = (parent?.visible ?? true) && sample(tracks.visible, time, Number(layer.visible)) > .5
    positions.push({ x, y, visible })
    if (!visible) continue
    const name = tracks.image?.findLast(([at]) => at <= time)?.[1] ?? layer.image
    const image = images.get(name)
    if (image) ctx.drawImage(image, Math.round(x), Math.round(y), width, height)
    else if (!name) {
      ctx.fillStyle = layer.color
      ctx.fillRect(Math.round(x), Math.round(y), width, height)
    }
  }
}

export function Journey() {
  const { content: c, options: { speed, reduced } } = useEnv()
  const { g, send } = useGame()
  const galaxy = g.current === 'OdekakeGinga'
  const variant = galaxy ? 3 : g.part
  const layers = c.tables.Journeys[variant]
  const app = c.tables.Apps.find(a => a.appType === [44, 73, 74, 80][variant])!
  const [departed, depart] = useState(reduced)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading')
  const canvas = useRef<HTMLCanvasElement>(null)
  const advance = () => send({ type: 'advance' })
  useTimer(departed ? null : 2000 / speed, () => depart(true))
  useTimer(departed && status === 'loading' ? 6000 : null, () => setStatus('missing'))
  useTimer(!departed || status === 'loading' ? null : (reduced || status === 'missing' ? 2100 : 13000) / speed, advance)

  useEffect(() => {
    if (!departed || status === 'missing') return
    const ctx = canvas.current!.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    let stopped = false
    let frame = 0
    const images = new Map<string, CanvasImageSource>()
    const colors = new Map<string, string>()
    for (const layer of layers) {
      if (layer.image) colors.set(layer.image, layer.color)
      for (const [, key] of layer.tracks.image ?? []) if (key) colors.set(key, layer.color)
    }
    let elapsed = 0
    let prev = 0
    function sync() {
      cancelAnimationFrame(frame)
      prev = 0
      if (!document.hidden) tick(performance.now())
    }
    function tick(now: number) {
      if (stopped) return
      if (prev) elapsed += (now - prev) * speed / 1000
      prev = now
      draw(ctx!, layers, images, reduced ? 5.25 : elapsed)
      if (!reduced) frame = requestAnimationFrame(tick)
    }
    Promise.all([...colors].map(async ([key, color]) => {
      images.set(key, await texture(key, color))
    })).then(() => {
      if (stopped) return
      music('Train')
      document.addEventListener('visibilitychange', sync)
      sync()
      setStatus('ready')
    }).catch(() => { if (!stopped) setStatus('missing') })
    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [layers, reduced, speed, departed, status === 'missing'])

  return <div className="modal travel" onClick={() => {
    if (!departed) depart(true)
    else if (!galaxy) advance()
  }}>
    <Panel title={c.text.Window_Train} width={app.FirstWidth} height={app.FirstHeight}
      x={app.FirstPosX} y={1080 - app.FirstPosY} hidden={!departed}>
      <canvas ref={canvas} className="journey" data-variant={variant} width={524} height={356} />
      {status !== 'ready' && <div className="train-status" role="status">
        {status === 'missing' ? '列车画面未加载，正在前往目的地…' : '正在进站…'}
      </div>}
    </Panel>
    {(!departed || !galaxy) && <button autoFocus className="skip-travel" aria-label={departed ? '跳过出行' : '出发'} />}
  </div>
}

