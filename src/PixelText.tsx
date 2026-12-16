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
  // The extracted signs start at the top of their cell. Centre them on the digit ink.
  const sign = chars[0]
  const bottom = (ch: string) => font[ch].findLastIndex(row => row.includes('1'))
  const offset = sign === '+' || sign === '-' ? Math.floor((bottom('0') - bottom(sign)) / 2) : 0
  const rows = font['0'].map((_, y) => chars.map((ch, i) =>
    font[ch][i ? y : y - offset] ?? '0'.repeat(font[ch][0].length)).join(''))
  return <PixelText rows={rows} />
}

// Keep a real text value for screen readers and browser automation.
export function Digits({ value }: { value: number | string }) {
  return <span className="digits" style={{ width: String(value).length + 'em' }}>{value}<PixelRun value={value} /></span>
}

