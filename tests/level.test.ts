import { describe, expect, it } from 'vitest'
import { PERSONAL_CAR_PHOTO_SLOTS, REGIONS, SURFACES, VEHICLES, WEATHER_PRESETS } from '../src/game/catalog'
import { effectiveFov } from '../src/game/camera'

describe('blueprint catalog & camera integrity', () => {
  it('provides 3 distinctly tuned starter vehicles covering all 3 modes', () => {
    expect(VEHICLES).toHaveLength(3)
    const hatch = VEHICLES.find(v => v.id === 'kaveri_hatch')!
    const suv = VEHICLES.find(v => v.id === 'vaigai_suv')!
    const off4x4 = VEHICLES.find(v => v.id === 'nilgiri_4x4')!
    expect(off4x4.offroadFactor).toBeGreaterThan(suv.offroadFactor)
    expect(suv.offroadFactor).toBeGreaterThan(hatch.offroadFactor)
    expect(off4x4.groundClearance).toBeGreaterThan(hatch.groundClearance)
  })

  it('provides playable pilot regions for Location, Hill and Off-Road modes with 3 spawns each', () => {
    for (const mode of ['location', 'hill', 'offroad'] as const) {
      const playable = REGIONS.filter(r => r.mode === mode && r.status === 'playable')
      expect(playable.length).toBeGreaterThanOrEqual(1)
      expect(playable[0].spawns.length).toBe(3)
    }
  })

  it('defines physical surface traction hierarchy from asphalt down to mud', () => {
    expect(SURFACES.asphalt.grip).toBeGreaterThan(SURFACES.dirt.grip)
    expect(SURFACES.dirt.grip).toBeGreaterThan(SURFACES.gravel.grip)
    expect(SURFACES.gravel.grip).toBeGreaterThan(SURFACES.water.grip)
    expect(SURFACES.water.grip).toBeGreaterThan(SURFACES.mud.grip)
    expect(WEATHER_PRESETS.rain.wetGripFactor).toBeLessThan(1.0)
  })

  it('requires 7 guided photos plus 1 optional slot for Personal Car workflow', () => {
    expect(PERSONAL_CAR_PHOTO_SLOTS.filter(s => s.required)).toHaveLength(7)
    expect(PERSONAL_CAR_PHOTO_SLOTS).toHaveLength(8)
  })

  it('widens portrait FOV without altering landscape FOV', () => {
    expect(effectiveFov(62, 16 / 9)).toBe(62)
    expect(effectiveFov(62, 390 / 844)).toBeGreaterThan(75)
  })
})
