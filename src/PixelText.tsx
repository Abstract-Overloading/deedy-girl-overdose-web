import { useEnv } from './context'

export function PixelText({ rows, label, className }: { rows: string[]; label?: string; className?: string }) {
  return <svg className={className} aria-label={label} aria-hidden={!label}
    viewBox={'0 0 ' + rows[0].length + ' ' + rows.length} shapeRendering="crispEdges">
    <path fill="currentColor" d={rows.map((row, y) => Array.from(row.matchAll(/1+/g),
      run => 'M' + run.index + ',' + y + 'h' + run[0].length + 'v1h-' + run[0].length + 'Z').join('')).join('')} />
  </svg>
}

export function PixelRun({ value }: { value: number | string }) {
  const { content } = useEnv()
  const font = content.tables.Numbers
  const chars = Array.from(String(value))
  const rows = font['0'].map((_, y) => chars.map(ch => font[ch][y]).join(''))
  return <PixelText rows={rows} />
}

// Keep a real text value for screen readers and browser automation.
export function Digits({ value }: { value: number | string }) {
  return <span className="digits">{value}<PixelRun value={value} /></span>
}

