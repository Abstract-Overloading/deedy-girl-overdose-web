import type { Command, Ending } from '../content'
import type { Game } from './game'
import { canUse } from './rules'

export const shiftEnding: Ending = {
  Id: 'Ending_Deedy', EndingNameCn: '主播女孩重度自律',
  JissekiCn: 'P酱的下班时间只有一分钟。', ReasonCn: '同一句「我来」，这次又回到了工作群。',
}

type Step = 'armed' | 'offer' | 'ready' | 'alarm' | 'snooze' | 'warning' | 'report' | 'slip' | 'origin' |
  'inbox' | 'breakfast' | 'overtime'
export interface Shift { step: Step; night: boolean; minute: 0 | 5 }
export type ShiftAction = 'take' | 'decline' | 'wake' | 'snooze' | 'punch' | 'leaveEarly' | 'receipt' | 'lookup' |
  'undoTime' | 'undoNight' | 'inbox' | 'private' | 'work' | 'finish' | 'resume'

export function canSetAlarm(g: Game, cmd: Command) {
  return g.astraEnabled && g.slot > 0 && g.day >= 2 && g.day < 29 && !g.astra && !g.ending &&
    !g.events.includes('ChipGet_Imbouron_6') && !g.events.includes('Scenario_horror_day1_day') &&
    cmd.Id === 'SleepToTomorrow' + (3 - g.part) && canUse(g, cmd)
}

// These are story minutes, independent of system time and text playback speed.
export function shiftResult(s: Shift) {
  if (!s.night) return s.minute === 5 ? 'late' : 'onTime'
  return s.minute === 5 ? 'full' : 'early'
}

export function changeShift(g: Game, action: ShiftAction): Game {
  const s = g.shift
  if (!g.astraEnabled || g.phase !== 'shift' || !s || !g.slot || g.ending) return g
  const go = (step: Step, change?: Partial<Pick<Shift, 'night' | 'minute'>>): Game =>
    ({ ...g, shift: { ...s, ...change, step } })
  const full = shiftResult(s) === 'full'
  switch (s.step) {
    case 'offer':
      if (action === 'take' || action === 'decline') return go('ready', { night: action === 'take' })
      break
    case 'ready':
      if (action === 'wake') return go('alarm')
      break
    case 'alarm':
    case 'warning':
      if (action === 'snooze') return go('snooze', { minute: 5 })
      if (s.step === 'warning') return action === 'leaveEarly' ? go('report') : g
      if (action === 'punch') return go(s.night ? 'warning' : 'report')
      break
    case 'snooze':
      if (action === 'punch') return go('report')
      break
    case 'report':
      if (action === 'receipt') return go('slip')
      break
    case 'slip':
      if (action === 'lookup') return go('origin')
      if (full && action === 'inbox') return go('inbox')
      break
    case 'origin':
      if (action === 'receipt') return go('slip')
      break
    case 'inbox':
      if (full && action === 'private') return go('breakfast')
      if (full && action === 'work') return go('overtime')
      break
    case 'breakfast':
      if (full && action === 'inbox') return go('inbox')
      break
    case 'overtime':
      if (full && action === 'finish') return { ...g, phase: 'ending', ending: shiftEnding.Id }
      break
  }
  // Rereading the same night never applies another sleep, changes stats or advances a day.
  if (['report', 'slip', 'origin', 'breakfast'].includes(s.step)) {
    if (action === 'undoTime') return go('alarm', { minute: 0 })
    if (action === 'undoNight') return go('offer', { night: false, minute: 0 })
    if (action === 'resume') return { ...g, phase: 'free', shift: undefined }
  }
  return g
}
