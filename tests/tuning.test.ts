import { afterEach, describe, expect, it } from 'vitest'
import { CONFIG, DEFAULT_CONFIG } from '../src/game/config'
import { tuning } from '../src/game/tuning'

const defaults = Object.fromEntries(tuning.controls.map(control => [control.id, control.default]))

afterEach(() => {
  tuning.apply(defaults)
  tuning.activate('run')
})

describe('driving preview tuning', () => {
  it('validates patches atomically and preserves immutable defaults', () => {
    const before = tuning.read()
    for (const patch of [
      { 'vehicle.engineScale': 1.2, 'camera.fov': 999 },
      { 'vehicle.engineScale': 1.01 },
      { 'camera.fov': Infinity },
      { unknown: 4 },
    ]) {
      expect(() => tuning.apply(patch)).toThrow()
      expect(tuning.read()).toEqual(before)
    }
    tuning.apply({ 'vehicle.engineScale': 1.4, 'camera.fov': 75 })
    expect(CONFIG.vehicle.engineScale).toBe(1.4)
    expect(CONFIG.camera.fov).toBe(75)
    expect(DEFAULT_CONFIG.vehicle.engineScale).toBe(1.0)
  })

  it('keeps next-run waypoint count pending until activate(run)', () => {
    tuning.apply({ 'run.waypoints': 14 })
    expect(CONFIG.run.waypoints).toBe(DEFAULT_CONFIG.run.waypoints)
    expect(tuning.read().requested['run.waypoints']).toBe(14)
    tuning.activate('run')
    expect(CONFIG.run.waypoints).toBe(14)
  })

  it('ignores cosmetic camera changes and latches unranked on gameplay changes until a clean run', () => {
    tuning.activate('run')
    tuning.apply({ 'camera.fov': 80, 'camera.distance': 9.0 })
    expect(tuning.unranked).toBe(false)
    tuning.apply({ 'vehicle.gripScale': 1.2 })
    expect(tuning.unranked).toBe(true)
    tuning.apply(defaults)
    expect(tuning.unranked).toBe(true)
    tuning.activate('run')
    expect(tuning.unranked).toBe(false)
  })
})
