import { describe, expect, it } from 'vitest'
import { defaultSave, insertScore, LEADERBOARD_SIZE, parseSave, SAVE_KEY, SaveStore } from '../src/engine/save'

describe('offline save store', () => {
  it('falls back to defaults for missing, corrupt or outdated data', () => {
    expect(parseSave(null)).toEqual(defaultSave())
    expect(parseSave('{nope')).toEqual(defaultSave())
    expect(parseSave('[]')).toEqual(defaultSave())
    expect(parseSave(JSON.stringify({ version: 1, masterVolume: 0.1 }))).toEqual(defaultSave())
  })

  it('clamps and validates v2 automotive fields', () => {
    const s = parseSave(
      JSON.stringify({
        version: 2,
        masterVolume: 5,
        engineVolume: -1,
        quality: 'ultra',
        weather: 'blizzard',
        transmission: 'manual',
        selectedVehicleId: 'nilgiri_4x4',
        playerName: '  a very long driver name here ',
      }),
    )
    expect(s.masterVolume).toBe(1)
    expect(s.engineVolume).toBe(0)
    expect(s.quality).toBe('medium')
    expect(s.weather).toBe('morning')
    expect(s.transmission).toBe('manual')
    expect(s.selectedVehicleId).toBe('nilgiri_4x4')
    expect(s.playerName).toBe('a very long driv')
    expect(s.installedRegions).toContain('sivaganga_pilot')
  })

  it('keeps a bounded, ordered local drive records board', () => {
    let board = [] as ReturnType<typeof defaultSave>['leaderboard']
    for (let i = 0; i < LEADERBOARD_SIZE + 3; i += 1) {
      board = insertScore(board, {
        name: `d${i}`,
        score: i * 100,
        seconds: 90,
        regionId: 'sivaganga_pilot',
        vehicleId: 'kaveri_hatch',
        at: i,
      }).board
    }
    expect(board).toHaveLength(LEADERBOARD_SIZE)
    expect(board[0].score).toBe((LEADERBOARD_SIZE + 2) * 100)
    const tie = insertScore(board, {
      name: 'fast',
      score: board[0].score,
      seconds: 40,
      regionId: 'sivaganga_pilot',
      vehicleId: 'kaveri_hatch',
      at: 999,
    })
    expect(tie.rank).toBe(0)
  })

  it('persists personal car submissions and survives storage errors', () => {
    const mem = new Map<string, string>()
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    }
    new SaveStore(storage).update({
      masterVolume: 0.4,
      personalSubmissions: [
        {
          id: 'car_1',
          nickname: 'Family Swift',
          category: 'Hatchback',
          transmission: 'manual',
          color: 'Silver',
          photosAttached: ['front', 'rear'],
          generationSlot: 'front',
          modelReady: false,
          consentConfirmed: true,
          status: 'Queued for Local Review',
          createdAt: 100,
        },
      ],
      selectedPersonalCarId: 'car_1',
    })
    const reloaded = new SaveStore(storage).data
    expect(reloaded.masterVolume).toBe(0.4)
    expect(reloaded.personalSubmissions[0].nickname).toBe('Family Swift')
    expect(reloaded.selectedPersonalCarId).toBe('car_1')

    const broken = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('quota') },
      removeItem: () => { throw new Error('denied') },
    }
    const store = new SaveStore(broken)
    expect(() => store.update({ muted: true })).not.toThrow()
    expect(store.data.muted).toBe(true)
    expect(JSON.parse(mem.get(SAVE_KEY)!).version).toBe(2)
  })
})
