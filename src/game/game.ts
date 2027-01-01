import * as THREE from 'three'
import type { Assets } from '../engine/assets'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import { DrivingCamera } from './camera'
import { WEATHER_PRESETS, type CameraModeId, type RegionSpec, type TransmissionMode, type WeatherId } from './catalog'
import { CONFIG } from './config'
import { Effects } from './fx'
import { RouteWorld } from './route'
import { clearWaypoint, createRun, recordCollision, tickDrive, type RunState } from './rules'
import { tuning } from './tuning'
import { Vehicle, type VehicleEvent, type VehicleTelemetry } from './vehicle'

export type Mode = 'attract' | 'garage' | 'playing' | 'paused'
export type Hint = 'drive' | 'camera'

export type HudSnapshot = {
  telemetry: VehicleTelemetry
  run: RunState
  region: RegionSpec
  weather: WeatherId
  minimap: ReturnType<RouteWorld['getMinimapData']>
  nextWaypointDist: number
}

export type GameHooks = {
  popup(text: string, screen: { x: number; y: number }, kind: 'score' | 'hurt'): void
  banner(text: string): void
  hurt(): void
  hint(hint: Hint | null): void
  tutorialDone(): void
  cameraChanged(mode: CameraModeId): void
  distanceTick(deltaKm: number): void
}

const CAMERA_CYCLE: CameraModeId[] = ['chase', 'cockpit', 'bonnet']

/**
 * Main driving simulator scene orchestrator:
 * Owns RouteWorld, Vehicle, DrivingCamera, Effects, and RunState, connecting 60 Hz physics
 * with procedural automotive audio, surface particles, and HUD snapshots.
 */
export class Game {
  mode: Mode = 'attract'
  run: RunState
  reducedMotion = false
  weather: WeatherId = 'morning'

  readonly world: RouteWorld
  readonly vehicle: Vehicle
  readonly cam: DrivingCamera
  private readonly fx = new Effects()
  private time = 0
  private tutorial: Hint | null = null
  private tutorialDist = 0
  private lastOdometerM = 0
  private loadedWaypoints = CONFIG.run.waypoints
  private currentSpawnId = 'svg_town'

  constructor(
    private readonly renderer: Renderer,
    assets: Assets,
    private readonly input: Input,
    private readonly audio: Audio,
    private readonly hooks: GameHooks,
    initial: {
      regionId: string
      spawnId: string
      vehicleId: string
      weather: WeatherId
      transmission: TransmissionMode
      cameraMode: CameraModeId
    },
  ) {
    this.world = new RouteWorld(assets, renderer.shadowMapSize, initial.regionId)
    this.vehicle = new Vehicle(assets, initial.vehicleId)
    this.cam = new DrivingCamera()

    this.world.scene.add(this.vehicle.root, this.fx.mesh)

    this.currentSpawnId = initial.spawnId
    this.vehicle.transmission = initial.transmission
    this.cam.mode = initial.cameraMode
    this.setWeather(initial.weather)

    const sp = this.world.getSpawnTransform(initial.spawnId)
    this.vehicle.teleport(sp.position, sp.yaw)
    this.cam.reset(this.vehicle)
    this.run = createRun(this.world.region.id, this.vehicle.spec.id, this.world.waypoints.length)
  }

  get camera(): THREE.PerspectiveCamera {
    return this.cam.camera
  }

  setVehicle(vehicleId: string): void {
    if (this.vehicle.spec.id === vehicleId) return
    this.vehicle.selectVehicle(vehicleId)
    this.run.vehicleId = this.vehicle.spec.id
  }

  setRegion(regionId: string, spawnId?: string): void {
    const nextSpawn = spawnId ?? this.currentSpawnId
    if (this.world.region.id !== regionId || this.loadedWaypoints !== CONFIG.run.waypoints) {
      this.loadedWaypoints = CONFIG.run.waypoints
      this.world.loadRegion(regionId, CONFIG.run.waypoints)
      this.world.setWeather(this.weather)
    }
    this.currentSpawnId = nextSpawn
    const sp = this.world.getSpawnTransform(nextSpawn)
    this.vehicle.teleport(sp.position, sp.yaw)
    this.cam.reset(this.vehicle)
  }

  setWeather(weather: WeatherId): void {
    this.weather = weather
    this.world.setWeather(weather)
    this.vehicle.setHeadlights(WEATHER_PRESETS[weather].headlightsRecommended)
  }

  setTransmission(mode: TransmissionMode): void {
    this.vehicle.transmission = mode
  }

  setCameraMode(mode: CameraModeId): void {
    this.cam.mode = mode
    this.vehicle.setCameraView(mode)
    this.hooks.cameraChanged(mode)
  }

  cycleCamera(): void {
    const idx = CAMERA_CYCLE.indexOf(this.cam.mode)
    const next = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length]
    this.setCameraMode(next)
    this.audio.play('ui')
    const label = next === 'chase' ? 'Chase Exterior' : next === 'cockpit' ? 'RHD Cockpit' : 'Bonnet View'
    this.hooks.banner(`Camera: ${label}`)
    if (this.tutorial === 'camera') {
      this.tutorial = null
      this.hooks.hint(null)
      this.hooks.tutorialDone()
    }
  }

  toggleHeadlights(): void {
    this.vehicle.setHeadlights(!this.vehicle.headlightsOn)
    this.audio.play('ui')
  }

  honkHorn(): void {
    this.audio.play('horn')
  }

  recoverToRoad(): void {
    const safe = this.world.getNearestSafeRecovery(this.vehicle.position)
    this.vehicle.teleport(safe.position, safe.yaw)
    this.cam.reset(this.vehicle)
    this.audio.play('reset')
    this.hooks.banner('Vehicle Recovered to Road')
  }

  /** Begin (or restart) a driving session on the selected region & spawn. */
  async start(regionId: string, spawnId: string, vehicleId: string, tutorial: boolean, personalGlb: ArrayBuffer | null = null): Promise<void> {
    tuning.activate('run')
    this.fx.clear()
    const changedVehicle = this.vehicle.spec.id !== vehicleId
    this.setVehicle(vehicleId)
    if (personalGlb) await this.vehicle.mountPersonalGlb(personalGlb)
    else if (!changedVehicle) this.vehicle.dropPersonalExterior()
    this.setRegion(regionId, spawnId)
    this.world.setActiveWaypoint(0)
    this.run = {
      ...createRun(this.world.region.id, this.vehicle.spec.id, this.world.waypoints.length),
      unranked: tuning.unranked,
    }
    this.lastOdometerM = 0
    this.mode = 'playing'
    this.input.endFrame()
    this.input.takeLook()
    this.tutorial = tutorial ? 'drive' : null
    this.tutorialDist = 0
    this.hooks.hint(this.tutorial)
  }

  enterGarage(): void {
    this.mode = 'garage'
    this.vehicle.setCameraView('chase')
    this.hooks.hint(null)
    this.input.takeLook()
  }

  toTitle(): void {
    this.mode = 'attract'
    this.vehicle.setCameraView('chase')
    this.hooks.hint(null)
    this.audio.updateDriving({
      active: false,
      rpm: 850,
      throttle: 0,
      speedKmh: 0,
      slip: 0,
      surface: 'asphalt',
      baseHz: this.vehicle.spec.engineToneHz,
      rainIntensity: 0,
    })
  }

  pause(): void {
    if (this.mode !== 'playing') return
    this.mode = 'paused'
    this.audio.updateDriving({
      active: false,
      rpm: 850,
      throttle: 0,
      speedKmh: 0,
      slip: 0,
      surface: this.vehicle.surface,
      baseHz: this.vehicle.spec.engineToneHz,
      rainIntensity: 0,
    })
  }

  resume(): void {
    if (this.mode !== 'paused') return
    this.mode = 'playing'
    this.input.endFrame()
    this.input.takeLook()
  }

  setQuality(quality: Quality): void {
    this.renderer.applyQuality(quality)
    const size = this.renderer.shadowMapSize
    const shadow = this.world.sun.shadow
    shadow.map?.dispose()
    shadow.map = null
    shadow.mapSize.set(size, size)
    this.world.scene.traverse(obj => {
      const material = (obj as THREE.Mesh).material
      for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true
    })
  }

  step(dt: number): void {
    // Always consume edge actions so menu inputs never leak into driving
    const cameraPressed = this.input.consume('camera')
    const resetPressed = this.input.consume('reset')
    const lightsPressed = this.input.consume('lights')
    const hornPressed = this.input.consume('horn')
    const shiftUpPressed = this.input.consume('shiftUp')
    const shiftDownPressed = this.input.consume('shiftDown')
    const handbrakeEdge = this.input.consume('handbrake')

    if (this.mode !== 'playing') return

    if (cameraPressed) this.cycleCamera()
    if (resetPressed) this.recoverToRoad()
    if (lightsPressed) this.toggleHeadlights()
    if (hornPressed) this.honkHorn()
    if (handbrakeEdge && Math.abs(this.vehicle.forwardSpeed) > 1.5) this.audio.play('handbrake')

    this.run.unranked ||= tuning.unranked

    const events: VehicleEvent[] = []
    this.vehicle.step(
      dt,
      {
        steer: this.input.move.x,
        pedals: this.input.move.y,
        handbrake: this.input.held('handbrake'),
        shiftUpPressed,
        shiftDownPressed,
        steeringSensitivity: this.input.steeringSensitivity,
      },
      this.world,
      this.weather,
      events,
    )

    for (const ev of events) {
      if (ev.type === 'shift') {
        this.audio.play('shift')
      } else if (ev.type === 'collision') {
        this.run = recordCollision(this.run)
        this.audio.play('collision')
        this.cam.addShake(Math.max(0.25, ev.impact * 0.7))
        this.hooks.hurt()
        this.fx.burst(ev.at.clone().setY(ev.at.y + 0.8), '#f59e0b', 14, 5)
      } else if (ev.type === 'spray') {
        this.fx.spray(ev.at, ev.color, ev.backDir, ev.intensity, ev.isWater)
      }
    }

    // Route waypoint detection
    if (this.world.checkWaypoint(this.vehicle.position)) {
      const res = clearWaypoint(this.run)
      this.run = res.state
      const burstAt = this.vehicle.position.clone().setY(this.vehicle.position.y + 1.4)
      this.fx.burst(burstAt, res.loopFinished ? '#38bdf8' : '#14b8a6', res.loopFinished ? 38 : 22, 7.5)
      this.audio.play(res.loopFinished ? 'loop' : 'waypoint')
      this.hooks.popup(`+${res.points}`, this.project(burstAt), 'score')
      if (res.loopFinished) {
        this.hooks.banner(`Loop ${this.run.laps} Complete! +${CONFIG.run.loopBonus}`)
      }
    }

    // Session telemetry & odometer accumulation
    this.run = tickDrive(this.run, dt, this.vehicle.forwardSpeed)
    if (this.run.distanceM - this.lastOdometerM >= 100) {
      const deltaKm = (this.run.distanceM - this.lastOdometerM) / 1000
      this.lastOdometerM = this.run.distanceM
      this.hooks.distanceTick(deltaKm)
    }

    // Lightweight progressive tutorial
    if (this.tutorial === 'drive') {
      this.tutorialDist += Math.abs(this.vehicle.forwardSpeed) * dt
      if (this.tutorialDist > 14) {
        this.tutorial = 'camera'
        this.hooks.hint('camera')
      }
    }

    // Live procedural RPM & surface sound
    const tel = this.vehicle.getTelemetry()
    this.audio.updateDriving({
      active: true,
      rpm: tel.rpm,
      throttle: tel.throttle,
      speedKmh: tel.speedKmh,
      slip: tel.slip,
      surface: tel.surface,
      baseHz: this.vehicle.spec.engineToneHz,
      rainIntensity: WEATHER_PRESETS[this.weather].rainIntensity,
    })
  }

  render(_alpha: number, frameSeconds: number): void {
    this.time += frameSeconds
    const look = this.mode === 'playing' || this.mode === 'garage' ? this.input.takeLook() : { x: 0, y: 0 }

    if (this.mode === 'attract') {
      this.cam.updateOrbit(this.vehicle, { x: 0, y: 0 }, frameSeconds, true, true)
    } else if (this.mode === 'garage') {
      this.cam.updateOrbit(this.vehicle, look, frameSeconds, true, true)
    } else {
      this.cam.updateDriving(this.vehicle, this.world, look, frameSeconds, this.reducedMotion)
    }

    this.fx.update(frameSeconds)
    this.world.update(frameSeconds, this.vehicle.position, this.time)
    this.renderer.render(this.world.scene, this.cam.camera)
  }

  getHudSnapshot(): HudSnapshot {
    const wp = this.world.getActiveWaypoint()
    const nextWaypointDist = wp ? Math.round(this.vehicle.position.distanceTo(wp.position)) : 0
    return {
      telemetry: this.vehicle.getTelemetry(),
      run: this.run,
      region: this.world.region,
      weather: this.weather,
      minimap: this.world.getMinimapData(this.vehicle.position, this.vehicle.yaw),
      nextWaypointDist,
    }
  }

  project(world: THREE.Vector3): { x: number; y: number } {
    const v = world.clone().project(this.cam.camera)
    const canvas = this.renderer.canvas
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight }
  }
}
