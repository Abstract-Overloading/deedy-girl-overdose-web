import type { Content } from '../content'
import type { Game } from './game'

export const letter = (g: Game) => g.history.find(m => /^Event_LongLINE00[1-5]$/.test(m.id))?.id
const question = (n: number) => 'Ending_Kyouizon_JINE' + String(n).padStart(3, '0')
const count = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const firstDate = (g: Game) => g.log.find(id => id.startsWith('Odekake'))

export function startNeedy(g: Game): Game {
  return { ...g, choices: count(3).map(i => 'Jine_BeforeEnding_Needy004_Option00' + i) }
}

function ask(g: Game, n: number, choices: string[] = []): Game {
  return { ...g, phase: 'scene', scene: 'Ending_Needy/' + n, pending: [...g.pending, question(n)],
    choices, resume: n === 6 ? 'letter' : n === 7 ? 'promise' : 'ending' }
}

function fail(g: Game, zero = false): Game {
  const lines = zero ? [9, 13] : [...Array<number>(19).fill(8), 9]
  return { ...g, phase: 'scene', scene: 'Ending_Needy/fail', resume: 'ending', choices: [],
    pending: [...g.pending, ...lines.map(question), ...[10, 11, 12].map(question)] }
}

// Pick three distinct alternatives from the same save so that reloading a question
// cannot change its choices or expose the right answer.
function dates(g: Game, c: Content, answer: string) {
  const rest = c.places.map(p => p.id).filter(id => id !== answer)
  const seed = g.log.length + g.slot + g.stats.dark
  const choices = [0, 1, 2].map(i => rest[(seed + i * 5) % rest.length])
  choices.splice(seed % 4, 0, answer)
  return choices
}

export function answerNeedy(g: Game, c: Content, id: string): Game {
  const first = firstDate(g)
  if (g.scene === 'Ending_Needy') {
    g = { ...g, pending: [question(2)] }
    if (first) return ask(g, 3, dates(g, c, first))
  } else if (g.scene === 'Ending_Needy/3') {
    if (id !== first) return fail(first === 'OdekakeZikka' ? { ...g, pending: [question(14)] } : g)
  } else if (g.scene === 'Ending_Needy/4') {
    const visits = g.log.filter(k => c.commands[k]?.ParentAct === 'PlayMakeLove').length
    if (Number(id.slice(-1)) !== visits) return fail(g, visits === 0)
    return letter(g) ? ask(g, 5, count(5).map(i => question(5) + '_Option' + i)) : ask(g, 6)
  } else if (g.scene === 'Ending_Needy/5') {
    return id.slice(-1) === letter(g)?.slice(-1) ? ask(g, 6) : fail(g)
  }
  return ask(g, 4, count(5).map(i => question(4) + '_Option' + i))
}

export function sendLetter(g: Game, text: string): Game {
  if (g.phase !== 'letter' || !text.trim()) return g
  const sent = { ...g, history: [...g.history, { id: 'letter', text, fromMe: true, day: g.day, part: g.part }] }
  return text.length >= 100 && /糖糖|Ame|あめ|아메/.test(text) ? ask(sent, 7) : fail(sent)
}

export function needyWaiting(g: Game) {
  return g.ending === 'Ending_Needy' && !g.pending.length && (g.phase === 'letter' || g.choices.length > 0)
}

export function remindNeedy(g: Game, lostFocus: boolean): Game {
  if (!needyWaiting(g)) return g
  const id = lostFocus ? 'Ending_Kyouizon_OiJINE1' : 'Ending_Kyouizon_OiJINE2'
  const next = { ...g, history: [...g.history, { id, day: g.day, part: g.part }] }
  return lostFocus ? fail(next) : next
}
