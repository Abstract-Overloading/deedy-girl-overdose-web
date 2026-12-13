import { ui } from './content'
import { useEnv } from './context'
import type { Saves } from './engine/save'

export interface LoadProps {
  saves: Saves
  onLoad: (slot: number, day?: number) => void
}

export function LoadData({ saves, onLoad }: LoadProps) {
  const { content: c } = useEnv()
  return <div className="calendar">
    {[1, 2, 3].map(slot => {
      const save = saves[slot]
      return <section key={slot} aria-label={'Data' + slot}>
        <div>
          <img src={ui(save ? 'icon_cho' : 'icon_ame')} alt="" />
          Data{slot}
          <button className="retro" onClick={() => onLoad(slot)}>
            {save ? c.text.Start_Menu_Newgame01 : c.text.Start_Menu_Newgame00}
          </button>
        </div>
        <div className="save-days">
          {Array.from({ length: 30 }, (_, i) => i + 1).map(day => <button key={day}
            className={save?.latest.day === day ? 'today' : ''} disabled={!save?.days[day]}
            aria-label={'Data' + slot + ' 第' + day + '天'} onClick={() => onLoad(slot, day)}>
            <small>DAY</small>{day}
          </button>)}
        </div>
      </section>
    })}
  </div>
}
