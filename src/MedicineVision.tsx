import { useMemo } from 'react'
import type { MedicineEffect } from './engine/medicine'

// A small displacement texture drives the browser's filter on the entire
// desktop, including live text and moving windows. No screen capture is needed.
function displacement(kind: MedicineEffect, time: number) {
  const canvas = document.createElement('canvas')
  const w = canvas.width = 192, h = canvas.height = 108
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(w, h)
  const phase = time / 1000
  const glitch = kind === 'od' || kind === 'od2'
  for (let j = 0; j < h; j++) {
    const y = 2 * j / (h - 1) - 1
    const line = (Math.random() - .5) * .173
    const jump = kind === 'od' && Math.random() < .12 ? (Math.random() - .5) * .95 : 0
    const band = kind === 'od2' ? Math.sin(Math.floor(j / 6) * 13.7 + phase * 30) ** 9 : 0
    let block = 0
    for (let i = 0; i < w; i++) {
      const x = 2 * i / (w - 1) - 1
      let u = 0, v = 0
      if (glitch) {
        if (i % (kind === 'od' ? 2 : 5) === 0)
          block = Math.random() < (kind === 'od' ? .059 : .14) ? Math.random() * 2 - 1 : 0
        u = line + jump + block + band
      } else if (kind === 'weed') {
        const lens = 1 - .5 * (x * x + y * y)
        u = x * lens + .1 * Math.cos(phase + y * 6)
        v = y * lens * .56 + .12 * Math.sin(phase + x * 4)
      } else {
        const wave = Math.sin(y * 8 + phase * 2) * Math.cos(x * 6 - phase)
        u = kind === 'psyche' ? .7 * Math.sin(phase + y * 12) + .3 * wave : .3 * wave
        v = .22 * Math.cos(phase * 2 - y * 5 + x * 3)
      }
      const n = 4 * (j * w + i)
      // Roll displacement off near the frame to keep sampling inside the desktop.
      pixels.data[n] = (x > 0 ? 127 : 128) + u * 127 * Math.min(1, (1 - Math.abs(x)) * 6)
      pixels.data[n + 1] = (y > 0 ? 127 : 128) + v * 127 * Math.min(1, (1 - Math.abs(y)) * 6)
      pixels.data[n + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}

const shifts: Record<MedicineEffect, number> = { od: 155, od2: 58, od3: 84, weed: 180, psyche: 210 }

export function MedicineVision({ kind, time, weight: w }: { kind: MedicineEffect; time: number; weight: number }) {
  const step = Math.floor(time / 100)
  const map = useMemo(() => displacement(kind, step * 100), [kind, step])
  const glitch = kind === 'od' || kind === 'od2'
  const edge = kind === 'psyche'
  const offset = (kind === 'od' ? 5 : 11) * w
  // Bend midtones while the negative wears off. A linear crossfade with
  // the exact inverse would turn every pixel the same gray halfway through.
  const curve = w * (1 - w)
  return <div className={'medicine-vision ' + kind} style={{ opacity: w }} aria-hidden="true">
    <svg width="0" height="0">
      <filter id="medicine-vision" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={map} preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale={shifts[kind] * w}
          xChannelSelector="R" yChannelSelector="G" />
        <feComposite in2="SourceGraphic" operator="over" result="shift" />
        {glitch ? <>
          <feOffset in="shift" dx={offset} result="red" />
          <feColorMatrix in="red" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
          <feColorMatrix in="shift" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" />
          <feBlend in2="r" mode="screen" />
          <feColorMatrix type="saturate" values={String(1 - w * .14)} />
          <feGaussianBlur stdDeviation={w * (kind === 'od' ? .45 : 1.6) + ' 0'} />
        </> : edge ? <>
          <feConvolveMatrix in="shift" order="3" kernelMatrix="0 -1 0 -1 4 -1 0 -1 0" preserveAlpha="true" result="edges" />
          <feComponentTransfer in="shift" result="inverse">
            <feFuncR type="table" tableValues={`${w} ${.5 + 1.7 * curve} ${1 - w}`} />
            <feFuncG type="table" tableValues={`${w} ${.5 - 1.3 * curve} ${1 - w}`} />
            <feFuncB type="table" tableValues={`${w} ${.5 + 1.4 * curve} ${1 - w}`} />
          </feComponentTransfer>
          <feComposite in="inverse" in2="edges" operator="arithmetic" k2={1} k3={w} />
        </> : <>
          <feGaussianBlur in="shift" stdDeviation={8 * w} />
          <feOffset dx={Math.sin(time / 360) * 28 * w} dy={Math.cos(time / 490) * 16 * w} />
          <feComponentTransfer>
            <feFuncA type="linear" slope={w * (kind === 'od3' ? .75 : .3)} />
          </feComponentTransfer>
          <feBlend in2="shift" mode="screen" />
        </>}
      </filter>
    </svg>
    {kind === 'weed' && Array.from({ length: 28 }, (_, i) => <i key={i} style={{
      left: (i * 47 % 101) + '%', top: 112 - ((time / (65 + i % 6 * 10) + i * 37) % 132) + '%',
      transform: `rotate(${time / 55 + i * 64}deg) scale(${.45 + i % 7 / 9})`,
      maskPosition: `${(i % 4) * 100 / 3}% ${(Math.floor(i / 4) % 4) * 100 / 3}%`,
      backgroundColor: `hsl(${i * 79 + time / 45} 96% 69%)`,
    }} />)}
  </div>
}
