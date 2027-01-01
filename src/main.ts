import './styles/main.css'
import { Assets } from './engine/assets'
import { Audio } from './engine/audio'
import { I18n } from './engine/i18n'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SAVE_KEY, SaveStore, type PersonalCarSubmission, type SaveData } from './engine/save'
import { PersonalCarPhotoStore } from './engine/personal-car-photos'
import { getVehicleAssetUrl } from './game/assets-manifest'
import { getPersonalCarProxyId, getRegionById, getRegionsByMode, type DrivingModeId, type TransmissionMode, type WeatherId } from './game/catalog'
import { checkHunyuanHealth, chooseGenerationSlot, hunyuanApiBase, hunyuanOrigin, isExteriorSlot, runHunyuanGeneration, validateApiKey } from './engine/hunyuan-client'
import { imageBlobToBase64 } from './engine/hunyuan-image'
import type { Game } from './game/game'
import { TouchControls } from './ui/touch'
import { Ui } from './ui/ui'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const firstRun = safeGet(SAVE_KEY) === null
  const save = new SaveStore()
  const personalCarPhotos = new PersonalCarPhotoStore()

  // Single-language English build per approved blueprint
  const i18n = new I18n('en')
  const input = new Input(canvas)
  const audio = new Audio()
  const assets = new Assets()
  let game: Game | undefined

  const applySettings = (d: SaveData) => {
    input.sensitivity = d.sensitivity
    input.steeringSensitivity = d.steeringSensitivity
    input.invertY = d.invertY
    audio.setVolumes(d.masterVolume, d.engineVolume, d.environmentVolume, d.uiVolume, d.muted)
    if (game) {
      game.reducedMotion = d.reducedMotion
      game.setTransmission(d.transmission)
    }
  }

  const startDrive = async (tutorial: boolean) => {
    if (!game) return
    audio.unlock()
    audio.startDrivingSynth()
    const d = save.data
    const reg = getRegionById(d.selectedRegionId)
    const spawnId = reg.spawns.some(s => s.id === d.selectedSpawnId) ? d.selectedSpawnId : (reg.spawns[0]?.id ?? 'svg_town')
    const personal = d.personalSubmissions.find(s => s.id === d.selectedPersonalCarId)
    let personalGlb: ArrayBuffer | null = null
    if (personal) {
      if (!personal.modelReady) {
        ui.banner(`Generate a model for ${personal.nickname} before driving it. Preset cars are not personal-car substitutes.`)
        return
      }
      try {
        personalGlb = await personalCarPhotos.getModel(personal.id)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown storage error'
        console.error('Could not read the local car model', message)
        ui.banner(`Could not load ${personal.nickname}'s generated model: ${message}`)
        return
      }
      if (!personalGlb) {
        save.update({
          personalSubmissions: d.personalSubmissions.map(s =>
            s.id === personal.id ? { ...s, modelReady: false, status: 'Generated model missing' } : s,
          ),
        })
        ui.banner(`The generated model for ${personal.nickname} is missing from this device. Generate it again before driving.`)
        return
      }
    }
    try {
      await game.start(reg.id, spawnId, d.selectedVehicleId, tutorial, personalGlb)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown model error'
      console.error('Could not mount the generated personal-car model', message)
      ui.banner(`Could not load ${personal?.nickname ?? 'the selected car'} model: ${message}`)
      return
    }
    if (personal) {
      ui.banner(`${personal.nickname}: generated exterior only. Physics, wheels, and the right-hand-drive cockpit still use the ${personal.category} setup.`)
    }
    ui.show('hud')
    loop.resetAccumulator()
  }

  const pause = () => {
    if (game?.mode !== 'playing') return
    game.pause()
    ui.show('pause')
  }

  const resume = () => {
    if (game?.mode !== 'paused') return
    game.resume()
    ui.show('hud')
    loop.resetAccumulator()
  }

  const ui = new Ui(i18n, save, audio, input, {
    play: () => startDrive(!save.data.tutorialDone),
    restart: () => startDrive(false),
    resume,
    finishSession: () => {
      if (!game) return
      game.pause()
      ui.showResults(game.run)
    },
    quit: () => {
      game?.toTitle()
      ui.show('title')
    },
    enterGarage: () => {
      game?.enterGarage()
    },
    exitGarage: () => {
      if (game && game.mode === 'garage') game.toTitle()
    },
    selectMode: (mode: DrivingModeId) => {
      const playable = getRegionsByMode(mode).find(r => r.status === 'playable')
      if (playable) {
        const firstSpawn = playable.spawns[0]?.id ?? 'svg_town'
        save.update({ selectedMode: mode, selectedRegionId: playable.id, selectedSpawnId: firstSpawn })
        game?.setRegion(playable.id, firstSpawn)
      } else {
        save.update({ selectedMode: mode })
      }
    },
    selectRegion: (regionId: string) => {
      const reg = getRegionById(regionId)
      const firstSpawn = reg.spawns[0]?.id ?? 'svg_town'
      save.update({ selectedMode: reg.mode, selectedRegionId: reg.id, selectedSpawnId: firstSpawn })
      game?.setRegion(reg.id, firstSpawn)
    },
    selectSpawn: (spawnId: string) => {
      save.update({ selectedSpawnId: spawnId })
      game?.setRegion(save.data.selectedRegionId, spawnId)
    },
    selectVehicle: (vehicleId: string) => {
      save.update({ selectedVehicleId: vehicleId as SaveData['selectedVehicleId'], selectedPersonalCarId: null })
      if (game && game.vehicle.spec.id === vehicleId) game.vehicle.dropPersonalExterior()
      else game?.setVehicle(vehicleId)
    },
    setWeather: (weather: WeatherId) => {
      save.update({ weather })
      game?.setWeather(weather)
    },
    setTransmission: (transmission: TransmissionMode) => {
      save.update({ transmission })
      game?.setTransmission(transmission)
    },
    cycleCamera: () => game?.cycleCamera(),
    toggleHeadlights: () => game?.toggleHeadlights(),
    honkHorn: () => game?.honkHorn(),
    recoverVehicle: () => game?.recoverToRoad(),
    toggleInstallRegion: (regionId: string) => {
      const current = new Set(save.data.installedRegions)
      if (current.has(regionId) && regionId !== 'sivaganga_pilot') current.delete(regionId)
      else current.add(regionId)
      save.update({ installedRegions: [...current] })
    },
    submitPersonalCar: async (draft, photos) => {
      const sub: PersonalCarSubmission = {
        ...draft,
        generationSlot: draft.generationSlot && isExteriorSlot(draft.generationSlot) ? draft.generationSlot : chooseGenerationSlot(Object.keys(photos)),
        modelReady: false,
        id: `car_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        status: 'Saved on this device',
        createdAt: Date.now(),
      }
      try {
        await personalCarPhotos.save(sub.id, photos)
      } catch (error) {
        console.error('Personal-car photo storage failed', error)
        return false
      }
      save.update({ personalSubmissions: [sub, ...save.data.personalSubmissions].slice(0, 12) })
      return true
    },
    drivePersonalCar: id => {
      const personal = save.data.personalSubmissions.find(s => s.id === id)
      if (!personal) return
      if (!personal.modelReady) {
        ui.banner(`Generate a model for ${personal.nickname} before driving it. Preset cars are not personal-car substitutes.`)
        return
      }
      const proxyId = getPersonalCarProxyId(personal.category)
      save.update({ selectedPersonalCarId: id, selectedVehicleId: proxyId, transmission: personal.transmission })
      game?.setVehicle(proxyId)
      game?.setTransmission(personal.transmission)
      startDrive(false)
    },
    checkLocalModelService: async () => {
      const ok = await checkHunyuanHealth(hunyuanApiBase())
      return ok
        ? `Connected to Hunyuan3D-2.1 at ${hunyuanOrigin()}.`
        : `Cannot reach Hunyuan3D-2.1 at ${hunyuanOrigin()}. Start api_server.py on this computer. The dev server proxies /hunyuan-api, so local play does not need a CORS flag. A built page served from another origin needs --cors-origin set to that exact origin.`
    },
    generatePersonalModel: async (id, apiKey, useEnvKey, onStatus) => {
      const personal = save.data.personalSubmissions.find(s => s.id === id)
      if (!personal) return 'That saved car is no longer on this device.'
      if (!personal.consentConfirmed) return 'Save the car with the ownership confirmation before sending a photo.'
      const keyError = useEnvKey ? null : validateApiKey(apiKey)
      if (keyError) return keyError
      const slot = personal.generationSlot && isExteriorSlot(personal.generationSlot)
        ? personal.generationSlot
        : chooseGenerationSlot(personal.photosAttached)
      if (!slot) return 'Choose an exterior photo. Dashboard, steering, and interior shots stay on this device and are not sent.'
      let photos: Awaited<ReturnType<PersonalCarPhotoStore['get']>>
      try {
        photos = await personalCarPhotos.get(id)
      } catch (error) {
        return error instanceof Error ? error.message : 'Could not read the saved photo.'
      }
      const photo = photos?.[slot]
      if (!photo) return 'The selected exterior photo is not in local storage. Save the checklist again.'
      const mark = (status: PersonalCarSubmission['status'], modelReady = personal.modelReady) => {
        save.update({
          personalSubmissions: save.data.personalSubmissions.map(s => s.id === id ? { ...s, status, modelReady, generationSlot: slot } : s),
        })
      }
      mark('Generating on this device', personal.modelReady)
      try {
        onStatus(`Encoding the ${slot.replaceAll('_', ' ')} photo. The other saved photos stay on this device and are not sent.`)
        const imageBase64 = await imageBlobToBase64(photo.blob)
        const glb = await runHunyuanGeneration({
          base: hunyuanApiBase(),
          apiKey: useEnvKey ? undefined : apiKey,
          useEnvKey,
          imageBase64,
          onStatus,
        })
        await personalCarPhotos.saveModel(id, glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer)
        mark('Generated on this device', true)
        return ''
      } catch (error) {
        mark('Generation failed', personal.modelReady)
        return error instanceof Error ? error.message : 'Generation failed. Your photos are still on this device.'
      }
    },
    deletePersonalCar: id => {
      void personalCarPhotos.delete(id).catch(error => console.warn('Could not remove local car photos', error))
      save.update({
        personalSubmissions: save.data.personalSubmissions.filter(s => s.id !== id),
        selectedPersonalCarId: save.data.selectedPersonalCarId === id ? null : save.data.selectedPersonalCarId,
      })
    },
    resetAllData: () => {
      save.resetAll()
      applySettings(save.data)
      game?.setRegion(save.data.selectedRegionId, save.data.selectedSpawnId)
      game?.setVehicle(save.data.selectedVehicleId)
      game?.setWeather(save.data.weather)
    },
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applySettings(save.data)
      if (qualityChanged) game?.setQuality(save.data.quality)
    },
  })

  ui.show('boot')
  applySettings(save.data)

  let loaded = 0
  const track = <T>(p: Promise<T>): Promise<T> => p.then(v => (ui.setBootProgress(0.15 + (++loaded / 4) * 0.85), v))
  ui.setBootProgress(0.12)

  // Load 3D game chunk, renderer, fonts and default vehicle GLB in parallel
  const defaultVehicleUrl = getVehicleAssetUrl(save.data.selectedVehicleId)
  const defaultVehicleLoad = defaultVehicleUrl ? assets.gltf(defaultVehicleUrl).catch(() => null) : Promise.resolve(null)
  const [{ Game }, { Renderer, suggestQuality }] = await Promise.all([
    track(import('./game/game')),
    track(import('./engine/renderer')),
    track(document.fonts.ready),
    track(defaultVehicleLoad),
  ])

  if (firstRun) {
    save.update({ quality: suggestQuality() })
    ui.refreshSettings()
  }

  const renderer = new Renderer(canvas, save.data.quality)
  game = new Game(
    renderer,
    assets,
    input,
    audio,
    {
      popup: (text, at, kind) => ui.popup(text, at, kind),
      banner: text => ui.banner(text),
      hurt: () => ui.hurt(),
      hint: hint => ui.hint(hint),
      tutorialDone: () => save.update({ tutorialDone: true }),
      cameraChanged: cameraMode => save.update({ cameraMode }),
      distanceTick: deltaKm => save.update({ totalDistanceKm: Number((save.data.totalDistanceKm + deltaKm).toFixed(2)) }),
    },
    {
      regionId: save.data.selectedRegionId,
      spawnId: save.data.selectedSpawnId,
      vehicleId: save.data.selectedVehicleId,
      weather: save.data.weather,
      transmission: save.data.transmission,
      cameraMode: save.data.cameraMode,
    },
  )
  game.reducedMotion = save.data.reducedMotion

  if (import.meta.env.DEV) {
    const [{ registerGameTuning }, { tuning }] = await Promise.all([
      import('../scripts/manus-tuning/adapter.js'),
      import('./game/tuning'),
    ])
    await registerGameTuning(tuning)
  }
  const g = game

  const loop = new GameLoop({
    beforeFrame: frameSeconds => input.update(frameSeconds),
    step: dt => g.step(dt),
    render: (alpha, frameSeconds) => {
      if (input.consume('pause')) {
        if (g.mode === 'playing') pause()
        else if (g.mode === 'paused' && ui.screen === 'pause') resume()
      }
      ui.frame(frameSeconds)
      loop.paused = g.mode === 'paused'
      g.render(alpha, frameSeconds)
      if (g.mode === 'playing' || g.mode === 'paused') ui.updateHud(g.getHudSnapshot())
    },
  })
  loop.start()

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('game:pause', pause)
  new TouchControls(document.getElementById('ui')!, input, () => g.mode === 'playing')

  window.setTimeout(() => ui.show('title'), 180)
  ;(window as unknown as { __game: unknown }).__game = { game: g, ui, input, save }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

boot().catch(err => {
  console.error(err)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">Failed to start: ${String((err as Error)?.message ?? err).replace(/[<>&]/g, '')}</div>`
})
