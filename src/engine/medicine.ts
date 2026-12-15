export type MedicineEffect = 'od' | 'od2' | 'od3' | 'weed' | 'psyche'
export interface Medicine {
  clip: string
  effect?: MedicineEffect
  sound?: string
}

// The Windows animation keys resolve to five distinct one-shot clips.
export const medicines: Partial<Record<string, Medicine>> = {
  OkusuriDaypassModerate: { clip: 'stream_ame_drag_b' },
  OkusuriPuronModerate: { clip: 'stream_ame_drag_a' },
  OkusuriHipuronModerate: { clip: 'stream_ame_drag_c' },
  OkusuriDaypassOverdose: { clip: 'stream_ame_drag_b', effect: 'od', sound: 'takepill_lv1' },
  OkusuriPuronOverdose: { clip: 'stream_ame_drag_a', effect: 'od2', sound: 'takepill_lv2' },
  OkusuriHiPuronOverdose: { clip: 'stream_ame_drag_c', effect: 'od3', sound: 'takepill_lv3' },
  OkusuriHappa: { clip: 'stream_ame_drag_d', effect: 'weed', sound: 'takepill_lv4' },
  OkusuriPsyche: { clip: 'stream_ame_drag_g', effect: 'psyche' },
}

const warnings = new Set(['OkusuriDaypassOverdoseY1', 'OkusuriPuronOverdoseY2', 'OkusuriHiPuronOverdoseY3'])
export const medicineWarning = (id: string, stress: number) => stress > 80 && warnings.has(id)

export const medicineStart = 2200
const rise = medicineStart + 4400
export const medicinePeak = rise + 1200
const fade = 16000

// All times are on the action clock. The screen and music can linger after
// the result appears. The last sequence instead fades during its video.
export function medicineTiming(plan: Medicine, elapsed: number) {
  const movie = plan.effect === 'psyche'
  const release = medicinePeak + (movie ? 3000 : 2200)
  const settle = !plan.effect ? medicineStart : movie ? medicinePeak + 20000 : release
  const position = elapsed - (plan.effect ? medicineStart : 0)
  const weight = !plan.effect || elapsed <= rise ? 0 :
    elapsed < medicinePeak ? 2 ** (10 * (elapsed - medicinePeak) / 1200) :
    Math.max(0, 1 - Math.max(0, elapsed - release) / fade)
  return { position, weight, movie: movie && elapsed >= medicinePeak && elapsed < settle, settled: elapsed >= settle }
}
