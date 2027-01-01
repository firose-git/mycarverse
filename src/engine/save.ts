import type { CameraModeId, DrivingModeId, TransmissionMode, WeatherId } from '../game/catalog'
import type { VehicleAssetId } from '../game/assets-manifest'

/**
 * Versioned offline-first local save. Everything the player keeps between sessions lives in one
 * JSON record in localStorage so settings, installed regions, garage picks and personal vehicle
 * request drafts persist reliably without network access.
 */
export type Locale = 'en' | 'zh-CN'
export type Quality = 'low' | 'medium' | 'high'

export type ScoreEntry = {
  name: string
  score: number
  seconds: number
  regionId: string
  vehicleId: string
  at: number
}

export type PersonalCarStatus =
  | 'Saved on this device'
  | 'Generating on this device'
  | 'Generated on this device'
  | 'Generation failed'
  | 'Generated model missing'
  | 'Queued for Local Review'
  | 'Reference Verified (Modelling Pending)'

export type PersonalCarSubmission = {
  id: string
  nickname: string
  category: string
  transmission: TransmissionMode
  color: string
  photosAttached: string[]
  /** Exterior slot sent to the local model. Interior photos are never generation inputs. */
  generationSlot: string | null
  /** True only after a GLB from the local service is stored in IndexedDB. */
  modelReady: boolean
  consentConfirmed: boolean
  status: PersonalCarStatus
  createdAt: number
}

export type SaveData = {
  version: 2
  /** Pinned default 'en' for this single-language build; retained in schema for test compatibility. */
  locale: Locale | ''
  masterVolume: number
  engineVolume: number
  environmentVolume: number
  uiVolume: number
  muted: boolean
  sensitivity: number
  steeringSensitivity: number
  touchScale: number
  invertY: boolean
  quality: Quality
  reducedMotion: boolean
  weather: WeatherId
  transmission: TransmissionMode
  cameraMode: CameraModeId
  selectedMode: DrivingModeId
  selectedRegionId: string
  selectedSpawnId: string
  selectedVehicleId: VehicleAssetId
  selectedPersonalCarId: string | null
  installedRegions: string[]
  tutorialDone: boolean
  totalDistanceKm: number
  playerName: string
  leaderboard: ScoreEntry[]
  personalSubmissions: PersonalCarSubmission[]
}

export const SAVE_KEY = 'mycarsim.save'
export const LEADERBOARD_SIZE = 10

export function defaultSave(): SaveData {
  return {
    version: 2,
    locale: 'en',
    masterVolume: 0.85,
    engineVolume: 0.8,
    environmentVolume: 0.65,
    uiVolume: 0.75,
    muted: false,
    sensitivity: 1.0,
    steeringSensitivity: 1.0,
    touchScale: 1.0,
    invertY: false,
    quality: 'medium',
    reducedMotion: false,
    weather: 'morning',
    transmission: 'auto',
    cameraMode: 'chase',
    selectedMode: 'location',
    selectedRegionId: 'sivaganga_pilot',
    selectedSpawnId: 'svg_town',
    selectedVehicleId: 'vaigai_suv',
    selectedPersonalCarId: null,
    installedRegions: ['sivaganga_pilot', 'western_ghats_hill', 'pachamalai_offroad'],
    tutorialDone: false,
    totalDistanceKm: 0,
    playerName: 'DRIVER',
    leaderboard: [],
    personalSubmissions: [],
  }
}

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

export function parseSave(raw: string | null): SaveData {
  const base = defaultSave()
  if (!raw) return base
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
    data = parsed as Record<string, unknown>
  } catch {
    return base
  }
  if (data.version !== 2) return base

  const board = Array.isArray(data.leaderboard) ? data.leaderboard : []
  const subs = Array.isArray(data.personalSubmissions) ? data.personalSubmissions : []
  const installed = Array.isArray(data.installedRegions)
    ? data.installedRegions.filter((x): x is string => typeof x === 'string')
    : base.installedRegions
  if (!installed.includes('sivaganga_pilot')) installed.unshift('sivaganga_pilot')

  const validMode = data.selectedMode === 'location' || data.selectedMode === 'hill' || data.selectedMode === 'offroad'
    ? data.selectedMode
    : base.selectedMode
  const validWeather = data.weather === 'morning' || data.weather === 'afternoon' || data.weather === 'dusk' || data.weather === 'rain'
    ? data.weather
    : base.weather
  const validVehicle = data.selectedVehicleId === 'kaveri_hatch' || data.selectedVehicleId === 'vaigai_suv' || data.selectedVehicleId === 'nilgiri_4x4'
    ? data.selectedVehicleId
    : base.selectedVehicleId
  const personalStatuses: PersonalCarStatus[] = [
    'Saved on this device',
    'Generating on this device',
    'Generated on this device',
    'Generation failed',
    'Generated model missing',
    'Queued for Local Review',
    'Reference Verified (Modelling Pending)',
  ]
  const personalSubmissions = subs
    .filter((s): s is PersonalCarSubmission => !!s && typeof s === 'object' && typeof (s as PersonalCarSubmission).id === 'string')
    .map(s => ({
      id: String(s.id).slice(0, 32),
      nickname: typeof s.nickname === 'string' ? s.nickname.slice(0, 32) : 'Personal Car',
      category: typeof s.category === 'string' ? s.category.slice(0, 32) : 'Hatchback',
      transmission: (s.transmission === 'manual' ? 'manual' : 'auto') as TransmissionMode,
      color: typeof s.color === 'string' ? s.color.slice(0, 24) : 'Silver',
      photosAttached: Array.isArray(s.photosAttached) ? s.photosAttached.filter((p): p is string => typeof p === 'string').slice(0, 12) : [],
      generationSlot: typeof s.generationSlot === 'string' ? s.generationSlot.slice(0, 24) : null,
      modelReady: s.modelReady === true,
      consentConfirmed: s.consentConfirmed === true,
      status: (personalStatuses.includes(s.status) ? s.status : 'Saved on this device') as PersonalCarStatus,
      createdAt: Number.isFinite(s.createdAt) ? s.createdAt : Date.now(),
    }))
    .slice(0, 12)
  const validCam = data.cameraMode === 'chase' || data.cameraMode === 'cockpit' || data.cameraMode === 'bonnet'
    ? data.cameraMode
    : base.cameraMode

  return {
    version: 2,
    locale: 'en',
    masterVolume: clamp(data.masterVolume, 0, 1, base.masterVolume),
    engineVolume: clamp(data.engineVolume, 0, 1, base.engineVolume),
    environmentVolume: clamp(data.environmentVolume, 0, 1, base.environmentVolume),
    uiVolume: clamp(data.uiVolume, 0, 1, base.uiVolume),
    muted: data.muted === true,
    sensitivity: clamp(data.sensitivity, 0.2, 3, base.sensitivity),
    steeringSensitivity: clamp(data.steeringSensitivity, 0.4, 2, base.steeringSensitivity),
    touchScale: clamp(data.touchScale, 0.75, 1.35, base.touchScale),
    invertY: data.invertY === true,
    quality: data.quality === 'low' || data.quality === 'medium' || data.quality === 'high' ? data.quality : base.quality,
    reducedMotion: data.reducedMotion === true,
    weather: validWeather,
    transmission: data.transmission === 'manual' ? 'manual' : 'auto',
    cameraMode: validCam,
    selectedMode: validMode,
    selectedRegionId: typeof data.selectedRegionId === 'string' && data.selectedRegionId ? data.selectedRegionId : base.selectedRegionId,
    selectedSpawnId: typeof data.selectedSpawnId === 'string' && data.selectedSpawnId ? data.selectedSpawnId : base.selectedSpawnId,
    selectedVehicleId: validVehicle,
    selectedPersonalCarId: typeof data.selectedPersonalCarId === 'string' && personalSubmissions.some(s => s.id === data.selectedPersonalCarId)
      ? data.selectedPersonalCarId
      : null,
    installedRegions: [...new Set(installed)],
    tutorialDone: data.tutorialDone === true,
    totalDistanceKm: clamp(data.totalDistanceKm, 0, 999999, 0),
    playerName: typeof data.playerName === 'string' && data.playerName.trim() ? data.playerName.trim().slice(0, 16) : base.playerName,
    leaderboard: board
      .filter((e): e is ScoreEntry => !!e && typeof e === 'object' && typeof (e as ScoreEntry).name === 'string' && Number.isFinite((e as ScoreEntry).score))
      .map(e => ({
        name: e.name.slice(0, 16),
        score: Math.max(0, Math.floor(e.score)),
        seconds: Number.isFinite(e.seconds) ? e.seconds : 0,
        regionId: typeof e.regionId === 'string' ? e.regionId : 'sivaganga_pilot',
        vehicleId: typeof e.vehicleId === 'string' ? e.vehicleId : 'kaveri_hatch',
        at: Number.isFinite(e.at) ? e.at : 0,
      }))
      .slice(0, LEADERBOARD_SIZE),
    personalSubmissions,
  }
}

export function insertScore(board: ScoreEntry[], entry: ScoreEntry): { board: ScoreEntry[]; rank: number } {
  const next = [...board, entry].sort((a, b) => b.score - a.score || a.seconds - b.seconds || a.at - b.at).slice(0, LEADERBOARD_SIZE)
  return { board: next, rank: next.indexOf(entry) }
}

export class SaveStore {
  data: SaveData

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined = globalThis.localStorage) {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? null
    } catch {
      raw = null
    }
    this.data = parseSave(raw)
  }

  update(patch: Partial<SaveData>): void {
    this.data = { ...this.data, ...patch }
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // Private browsing or quota: continue with in-memory settings.
    }
  }

  resetAll(): void {
    this.data = defaultSave()
    try {
      this.storage?.removeItem(SAVE_KEY)
    } catch {
      // Ignore storage errors
    }
  }
}
