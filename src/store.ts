import { defaults, type Match } from './game'
import { soft } from './geometry'
import type { Calibration } from './calibration'
export type Mode = 'Assistiert' | 'Manuell' | 'Automatik'
export type Settings = {
  voice: boolean
  sound: boolean
  soft: boolean
  profile: typeof soft
  mode: Mode
  device: string
  diagnostics: boolean
  performance: string
  sensitivity: number
  delay: number
  threshold: number
  wake: boolean
}
export const initial = {
  voice: true,
  sound: true,
  soft: false,
  profile: soft,
  mode: 'Assistiert',
  device: '',
  diagnostics: false,
  performance: 'Automatisch',
  sensitivity: 1,
  delay: 480,
  threshold: 87,
  wake: true,
} satisfies Settings
export type Data = {
  game?: Match
  history: Match[]
  settings: Settings
  config: typeof defaults
  cal?: Calibration
  profiles?: Record<string, Calibration>
}
export const fresh: Data = { settings: initial, history: [], config: defaults }
export const key = 'dartvision.v1'
export function read(): Data {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fresh
  } catch {
    return fresh
  }
}
export function changeData(data: Data, patch: Partial<Data>): Data {
  const result = { ...data, ...patch }
  if (patch.cal) result.profiles = { ...data.profiles, [patch.cal.key]: patch.cal }
  return result
}
export function save(d: Data) {
  try {
    localStorage.setItem(key, JSON.stringify(d))
    return true
  } catch {
    return false
  }
}
