import { CONFIG } from './config'

export type RunPhase = 'playing' | 'completed'

export type RunState = {
  phase: RunPhase
  regionId: string
  vehicleId: string
  waypointsCleared: number
  waypointsTotal: number
  laps: number
  elapsed: number
  distanceM: number
  topSpeedKmh: number
  collisions: number
  score: number
  unranked: boolean
}

export function createRun(regionId: string, vehicleId: string, waypointsTotal = CONFIG.run.waypoints): RunState {
  return {
    phase: 'playing',
    regionId,
    vehicleId,
    waypointsCleared: 0,
    waypointsTotal: Math.max(1, waypointsTotal),
    laps: 0,
    elapsed: 0,
    distanceM: 0,
    topSpeedKmh: 0,
    collisions: 0,
    score: 0,
    unranked: false,
  }
}

export function tickDrive(state: RunState, dt: number, speedMps: number): RunState {
  if (state.phase !== 'playing') return state
  const kmh = Math.abs(speedMps) * 3.6
  return {
    ...state,
    elapsed: state.elapsed + dt,
    distanceM: state.distanceM + Math.abs(speedMps) * dt,
    topSpeedKmh: Math.max(state.topSpeedKmh, kmh),
  }
}

export function clearWaypoint(state: RunState): { state: RunState; loopFinished: boolean; points: number } {
  if (state.phase !== 'playing') return { state, loopFinished: false, points: 0 }
  const nextCount = state.waypointsCleared + 1
  const loopFinished = nextCount >= state.waypointsTotal
  const points = CONFIG.run.waypointPoints + (loopFinished ? CONFIG.run.loopBonus : 0)
  return {
    loopFinished,
    points,
    state: {
      ...state,
      waypointsCleared: loopFinished ? 0 : nextCount,
      laps: state.laps + (loopFinished ? 1 : 0),
      score: state.score + points,
    },
  }
}

export function recordCollision(state: RunState): RunState {
  if (state.phase !== 'playing') return state
  return { ...state, collisions: state.collisions + 1 }
}

/** 1 star for completing a loop, 2 for clean driving (<= 2 bumps), 3 for brisk clean run. */
export function stars(run: RunState): 0 | 1 | 2 | 3 {
  if (run.laps < 1) return 0
  let s = 1
  if (run.collisions <= 2) s += 1
  if (run.collisions === 0 && run.elapsed <= 180) s += 1
  return s as 1 | 2 | 3
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
