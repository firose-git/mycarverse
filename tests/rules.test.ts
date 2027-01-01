import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { clearWaypoint, createRun, formatClock, recordCollision, stars, tickDrive } from '../src/game/rules'

describe('driving session rules', () => {
  it('accumulates elapsed time, distance and top speed', () => {
    let s = createRun('sivaganga_pilot', 'kaveri_hatch', 10)
    s = tickDrive(s, 2.0, 15) // 15 m/s = 54 km/h
    expect(s.elapsed).toBeCloseTo(2.0)
    expect(s.distanceM).toBeCloseTo(30)
    expect(s.topSpeedKmh).toBeCloseTo(54)
    s = tickDrive(s, 1.0, 10)
    expect(s.topSpeedKmh).toBeCloseTo(54)
  })

  it('scores waypoints and awards loop bonus on full lap', () => {
    let s = createRun('sivaganga_pilot', 'kaveri_hatch', 3)
    let r = clearWaypoint(s)
    expect(r.loopFinished).toBe(false)
    expect(r.points).toBe(CONFIG.run.waypointPoints)
    s = clearWaypoint(r.state).state
    expect(s.waypointsCleared).toBe(2)
    r = clearWaypoint(s)
    expect(r.loopFinished).toBe(true)
    expect(r.state.laps).toBe(1)
    expect(r.state.waypointsCleared).toBe(0)
    expect(r.state.score).toBe(CONFIG.run.waypointPoints * 3 + CONFIG.run.loopBonus)
  })

  it('rates clean driving stars based on laps, collisions and pace', () => {
    let s = createRun('western_ghats_hill', 'vaigai_suv', 1)
    expect(stars(s)).toBe(0)
    s = clearWaypoint(tickDrive(s, 90, 12)).state
    expect(stars(s)).toBe(3)
    s = recordCollision(s)
    expect(stars(s)).toBe(2)
    s = recordCollision(recordCollision(s))
    expect(stars(s)).toBe(1)
  })

  it('formats elapsed clock cleanly', () => {
    expect(formatClock(150)).toBe('2:30')
    expect(formatClock(59.9)).toBe('0:59')
    expect(formatClock(0)).toBe('0:00')
  })
})
