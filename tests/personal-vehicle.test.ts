import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { fitGeneratedModelScale } from '../src/game/vehicle'
import { getPersonalCarProxyId } from '../src/game/catalog'

describe('personal car drive proxy mapping', () => {
  it('maps SUV and 4x4 personal submissions to their matching playable archetypes', () => {
    expect(getPersonalCarProxyId('SUV / Crossover')).toBe('vaigai_suv')
    expect(getPersonalCarProxyId('4x4 Off-Roader')).toBe('nilgiri_4x4')
  })

  it('maps hatchbacks, sedans, and unknown categories to the compact playable archetype', () => {
    expect(getPersonalCarProxyId('Hatchback')).toBe('kaveri_hatch')
    expect(getPersonalCarProxyId('Sedan')).toBe('kaveri_hatch')
    expect(getPersonalCarProxyId('Unknown')).toBe('kaveri_hatch')
  })
})

describe('generated personal-car model fitting', () => {
  it('fits the category envelope without distorting the generated proportions', () => {
    const source = new THREE.Vector3(2, 1, 4)
    const scale = fitGeneratedModelScale(source, { width: 1.8, height: 1.5, length: 4.2 })

    expect(source.clone().multiplyScalar(scale).toArray()).toEqual([1.8, 0.9, 3.6])
  })
})
