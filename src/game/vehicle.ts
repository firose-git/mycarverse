import * as THREE from 'three'
import type { Assets } from '../engine/assets'
import { getVehicleAssetUrl } from './assets-manifest'
import {
  getVehicleById,
  SURFACES,
  WEATHER_PRESETS,
  type CameraModeId,
  type SurfaceId,
  type TransmissionMode,
  type VehicleSetup,
  type WeatherId,
} from './catalog'
import { CONFIG } from './config'
import type { RouteSample, RouteWorld } from './route'

export type VehicleControlInput = {
  /** Steer input in [-1, 1] (+1 = steer right). */
  steer: number
  /** Throttle (+) / Brake-Reverse (-) in [-1, 1]. */
  pedals: number
  handbrake: boolean
  shiftUpPressed: boolean
  shiftDownPressed: boolean
  steeringSensitivity: number
}

export type VehicleTelemetry = {
  speedKmh: number
  speedMps: number
  rpm: number
  gear: number // -1 = R, 0 = N, 1..5 = forward gears
  gearLabel: string
  transmission: TransmissionMode
  handbrake: boolean
  headlights: boolean
  surface: SurfaceId
  gripPercent: number
  elevationM: number
  slip: number
  throttle: number
  braking: boolean
  steeringAngle: number
}

export type VehicleEvent =
  | { type: 'shift'; gear: number }
  | { type: 'collision'; impact: number; at: THREE.Vector3 }
  | { type: 'spray'; at: THREE.Vector3; color: string; backDir: THREE.Vector3; intensity: number; isWater: boolean }

export function fitGeneratedModelScale(
  size: THREE.Vector3,
  target: Pick<VehicleSetup, 'width' | 'height' | 'length'>,
): number {
  return Math.min(
    target.width / Math.max(0.01, size.x),
    target.height / Math.max(0.01, size.y),
    target.length / Math.max(0.01, size.z),
  )
}

/**
 * Client-side 60 Hz vehicle simulation (M03) + GLB exterior mesh + right-hand-drive 3D cockpit.
 */
export class Vehicle {
  readonly root = new THREE.Group()
  readonly chassis = new THREE.Group()
  readonly exteriorGroup = new THREE.Group()
  readonly cockpitGroup = new THREE.Group()

  spec: VehicleSetup
  transmission: TransmissionMode = 'auto'
  headlightsOn = false

  // Physics state
  readonly position = new THREE.Vector3()
  readonly velocity = new THREE.Vector3()
  yaw = 0
  steerAngle = 0
  forwardSpeed = 0
  lateralSpeed = 0
  rpm = 900
  gear = 1 // -1=R, 0=N, 1..5
  handbrakeActive = false
  surface: SurfaceId = 'asphalt'
  effectiveGrip = 1.0
  elevationM = 104
  slip = 0
  throttle = 0
  braking = false

  // Smooth suspension attitude
  private pitch = 0
  private roll = 0
  private bounce = 0
  private bumpPhase = 0
  private sprayCooldown = 0
  private collisionCooldown = 0
  private wheelSpin = 0

  // Visuals
  private glbCache = new Map<string, THREE.Object3D>()
  private fallbackWheels: THREE.Mesh[] = []
  private personalWheels: THREE.Mesh[] = []
  private exteriorEpoch = 0
  private steeringWheelMesh!: THREE.Group
  private dashSpeedNeedle!: THREE.Mesh
  private dashRpmBar!: THREE.Mesh
  private headlightLeft!: THREE.SpotLight
  private headlightRight!: THREE.SpotLight
  private headlightTargetLeft = new THREE.Object3D()
  private headlightTargetRight = new THREE.Object3D()
  private brakeLightMat!: THREE.MeshStandardMaterial
  private reverseLightMat!: THREE.MeshStandardMaterial
  private headLensMat!: THREE.MeshStandardMaterial
  private contactShadow!: THREE.Mesh

  constructor(private readonly assets: Assets, initialVehicleId = 'kaveri_hatch') {
    this.spec = getVehicleById(initialVehicleId)
    this.root.add(this.chassis)
    this.chassis.add(this.exteriorGroup, this.cockpitGroup)

    this.buildContactShadow()
    this.buildLights()
    this.buildCockpitInterior()
    this.selectVehicle(this.spec.id)
  }

  private buildContactShadow(): void {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60)
    g.addColorStop(0, 'rgba(6, 10, 18, 0.72)')
    g.addColorStop(0.65, 'rgba(6, 10, 18, 0.35)')
    g.addColorStop(1, 'rgba(6, 10, 18, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    const tex = new THREE.CanvasTexture(c)
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 5.1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    )
    this.contactShadow.rotation.x = -Math.PI / 2
    this.contactShadow.position.y = 0.06
    this.root.add(this.contactShadow)
  }

  private buildLights(): void {
    this.headLensMat = new THREE.MeshStandardMaterial({ color: '#e0f2fe', emissive: '#e0f2fe', emissiveIntensity: 0.2, roughness: 0.25 })
    this.brakeLightMat = new THREE.MeshStandardMaterial({ color: '#991b1b', emissive: '#ef4444', emissiveIntensity: 0.25, roughness: 0.3 })
    this.reverseLightMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', emissive: '#f8fafc', emissiveIntensity: 0.0, roughness: 0.3 })

    this.headlightLeft = new THREE.SpotLight('#e0f2fe', 0, 52, Math.PI * 0.24, 0.55, 1.4)
    this.headlightRight = new THREE.SpotLight('#e0f2fe', 0, 52, Math.PI * 0.24, 0.55, 1.4)
    this.headlightLeft.position.set(-0.62, 0.75, -1.9)
    this.headlightRight.position.set(0.62, 0.75, -1.9)
    this.headlightTargetLeft.position.set(-0.8, 0.2, -20)
    this.headlightTargetRight.position.set(0.8, 0.2, -20)
    this.headlightLeft.target = this.headlightTargetLeft
    this.headlightRight.target = this.headlightTargetRight
    this.chassis.add(this.headlightLeft, this.headlightRight, this.headlightTargetLeft, this.headlightTargetRight)
  }

  /** Build a clean, zero-clipping Right-Hand-Drive (Tamil Nadu authentic!) 3D automotive cockpit. */
  private buildCockpitInterior(): void {
    this.cockpitGroup.visible = false
    const dashMat = new THREE.MeshStandardMaterial({ color: '#141c2b', roughness: 0.85, metalness: 0.08 })
    const trimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65, metalness: 0.2 })
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1b2434', roughness: 0.85 })
    const accentMat = new THREE.MeshStandardMaterial({ color: '#14b8a6', emissive: '#14b8a6', emissiveIntensity: 0.55, roughness: 0.4 })

    // Main dashboard cowl
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.64), dashMat)
    dash.position.set(0, 0.86, -0.78)
    this.cockpitGroup.add(dash)

    // Hooded driver instrument binnacle (Right-Hand Drive: +X side)
    const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.22), trimMat)
    binnacle.position.set(0.36, 1.07, -0.72)
    this.cockpitGroup.add(binnacle)

    // Glowing dark instrument face + RPM bar + speed needle
    const dialBack = new THREE.Mesh(
      new THREE.PlaneGeometry(0.40, 0.13),
      new THREE.MeshBasicMaterial({ color: '#09111f' }),
    )
    dialBack.position.set(0.36, 1.06, -0.605)
    this.cockpitGroup.add(dialBack)

    this.dashRpmBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.01), accentMat)
    this.dashRpmBar.position.set(0.36, 1.09, -0.60)
    this.cockpitGroup.add(this.dashRpmBar)

    this.dashSpeedNeedle = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.055, 0.01),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
    )
    this.dashSpeedNeedle.position.set(0.36, 1.03, -0.598)
    this.cockpitGroup.add(this.dashSpeedNeedle)

    // Center infotainment screen
    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.17, 0.04), trimMat)
    screenFrame.position.set(0, 1.02, -0.66)
    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.13),
      new THREE.MeshBasicMaterial({ color: '#0f293a' }),
    )
    screenGlow.position.set(0, 1.02, -0.638)
    this.cockpitGroup.add(screenFrame, screenGlow)

    // Rotating 3D Steering Wheel (Right-Hand Drive at x = +0.36)
    this.steeringWheelMesh = new THREE.Group()
    this.steeringWheelMesh.position.set(0.36, 0.99, -0.44)
    this.steeringWheelMesh.rotation.x = -0.32
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.019, 10, 28), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.72 }))
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.035, 16), trimMat)
    hub.rotation.x = Math.PI / 2
    const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.028, 0.02), trimMat)
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.15, 0.02), trimMat)
    spokeV.position.y = -0.075
    const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.026), accentMat)
    topMarker.position.y = 0.165
    this.steeringWheelMesh.add(rim, hub, spokeH, spokeV, topMarker)
    this.cockpitGroup.add(this.steeringWheelMesh)

    // Windshield A-pillars, roof header & rear-view mirror
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.09), pillarMat)
    leftPillar.position.set(-0.74, 1.32, -0.62)
    leftPillar.rotation.set(0.42, 0, -0.14)
    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.09), pillarMat)
    rightPillar.position.set(0.74, 1.32, -0.62)
    rightPillar.rotation.set(0.42, 0, 0.14)
    const header = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 0.14), pillarMat)
    header.position.set(0, 1.62, -0.44)
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.03), trimMat)
    mirror.position.set(0, 1.48, -0.50)
    this.cockpitGroup.add(leftPillar, rightPillar, header, mirror)

    // Subtle front hood visible outside the windshield
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.08, 1.15),
      new THREE.MeshStandardMaterial({ color: this.spec.bodyFallbackColor, roughness: 0.45, metalness: 0.2 }),
    )
    hood.name = 'cockpit_hood'
    hood.position.set(0, 0.90, -1.52)
    hood.rotation.x = 0.06
    this.cockpitGroup.add(hood)
  }

  /** Switch to a different garage vehicle, loading its GLB exterior and updating physics dimensions. */
  selectVehicle(vehicleId: string): void {
    this.exteriorEpoch += 1
    this.personalWheels = []
    this.spec = getVehicleById(vehicleId)
    this.contactShadow.scale.set(this.spec.width / 1.85, this.spec.length / 4.2, 1)

    const hood = this.cockpitGroup.getObjectByName('cockpit_hood') as THREE.Mesh | undefined
    if (hood) (hood.material as THREE.MeshStandardMaterial).color.set(this.spec.bodyFallbackColor)

    this.buildFallbackExterior()
    this.applyCachedOrLoadGlb(this.spec)
  }

  private buildFallbackExterior(): void {
    while (this.exteriorGroup.children.length > 0) {
      this.exteriorGroup.remove(this.exteriorGroup.children[0])
    }
    this.fallbackWheels = []

    const { width: w, height: h, length: l, groundClearance: gc } = this.spec
    if (this.spec.id === 'vaigai_suv') {
      this.buildGenericSuvExterior(w, h, l, gc)
      return
    }

    const bodyMat = new THREE.MeshStandardMaterial({ color: this.spec.bodyFallbackColor, roughness: 0.42, metalness: 0.25 })
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.25, metalness: 0.35 })
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 })

    const fallback = new THREE.Group()
    fallback.name = 'fallback_body'

    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.46, l), bodyMat)
    lower.position.y = gc + h * 0.28
    lower.castShadow = true
    lower.receiveShadow = true

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.42, l * 0.52), glassMat)
    cabin.position.set(0, gc + h * 0.68, l * 0.04)
    cabin.castShadow = true

    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14)
    wheelGeo.rotateZ(Math.PI / 2)
    const wheelCoords: [number, number][] = [
      [-w * 0.46, -l * 0.32],
      [w * 0.46, -l * 0.32],
      [-w * 0.46, l * 0.32],
      [w * 0.46, l * 0.32],
    ]
    for (const [wx, wz] of wheelCoords) {
      const wm = new THREE.Mesh(wheelGeo, wheelMat)
      wm.position.set(wx, 0.34, wz)
      wm.castShadow = true
      fallback.add(wm)
      this.fallbackWheels.push(wm)
    }

    fallback.add(lower, cabin)
    this.exteriorGroup.add(fallback)
    this.attachLightLenses(fallback)
  }

  private buildGenericSuvExterior(w: number, h: number, l: number, gc: number): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#34383b', roughness: 0.48, metalness: 0.28 })
    const trimMat = new THREE.MeshStandardMaterial({ color: '#171b1e', roughness: 0.72, metalness: 0.12 })
    const glassMat = new THREE.MeshStandardMaterial({ color: '#182833', roughness: 0.24, metalness: 0.28 })
    const metalMat = new THREE.MeshStandardMaterial({ color: '#879096', roughness: 0.38, metalness: 0.68 })
    const headlampMat = new THREE.MeshStandardMaterial({ color: '#fff1c2', emissive: '#fbbf24', emissiveIntensity: 0.45 })
    const tailLampMat = new THREE.MeshStandardMaterial({ color: '#991b1b', emissive: '#ef4444', emissiveIntensity: 0.35 })
    const suv = new THREE.Group()
    suv.name = 'fallback_body'

    const addBox = (
      name: string,
      size: [number, number, number],
      position: [number, number, number],
      material: THREE.Material,
      rotationX = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
      mesh.name = name
      mesh.position.set(...position)
      mesh.rotation.x = rotationX
      mesh.castShadow = true
      mesh.receiveShadow = true
      suv.add(mesh)
      return mesh
    }

    addBox('suv_body', [w * 0.94, h * 0.34, l * 0.80], [0, gc + h * 0.39, l * 0.04], bodyMat)
    addBox('suv_hood', [w * 0.91, h * 0.11, l * 0.27], [0, gc + h * 0.59, -l * 0.29], bodyMat)
    addBox('suv_cabin', [w * 0.87, h * 0.42, l * 0.51], [0, gc + h * 0.76, l * 0.095], bodyMat)
    addBox('suv_roof', [w * 0.84, h * 0.055, l * 0.49], [0, gc + h * 0.985, l * 0.095], bodyMat)
    addBox('suv_front_glass', [w * 0.73, h * 0.23, 0.035], [0, gc + h * 0.80, -l * 0.155], glassMat, 0.28)
    addBox('suv_rear_glass', [w * 0.72, h * 0.22, 0.035], [0, gc + h * 0.80, l * 0.352], glassMat, -0.12)

    for (const side of [-1, 1]) {
      for (const z of [-l * 0.025, l * 0.22]) {
        addBox('suv_side_window', [0.035, h * 0.22, l * 0.19], [side * w * 0.438, gc + h * 0.79, z], glassMat)
      }
      addBox('suv_roof_rail', [0.045, 0.045, l * 0.43], [side * w * 0.32, gc + h * 1.03, l * 0.095], trimMat)
      addBox('suv_side_step', [0.09, 0.075, l * 0.56], [side * w * 0.50, gc + h * 0.20, l * 0.07], metalMat)
      addBox('suv_mirror_arm', [w * 0.10, 0.045, 0.045], [side * w * 0.54, gc + h * 0.70, -l * 0.18], trimMat)
      addBox('suv_mirror', [0.085, h * 0.085, 0.16], [side * w * 0.60, gc + h * 0.73, -l * 0.18], metalMat)
      for (const z of [-l * 0.13, l * 0.11, l * 0.34]) {
        addBox('suv_pillar', [0.055, h * 0.30, 0.055], [side * w * 0.43, gc + h * 0.79, z], trimMat)
      }
      addBox('suv_door_trim', [0.025, 0.035, l * 0.35], [side * w * 0.475, gc + h * 0.43, l * 0.08], trimMat)
      for (const z of [-l * 0.035, l * 0.19]) {
        addBox('suv_door_handle', [0.035, 0.035, 0.12], [side * w * 0.48, gc + h * 0.59, z], metalMat)
      }
    }

    addBox('suv_front_bumper', [w * 1.02, h * 0.105, 0.16], [0, gc + h * 0.22, -l * 0.435], trimMat)
    addBox('suv_rear_bumper', [w * 1.02, h * 0.11, 0.16], [0, gc + h * 0.22, l * 0.445], trimMat)
    addBox('suv_grille', [w * 0.34, h * 0.18, 0.035], [0, gc + h * 0.55, -l * 0.414], trimMat)
    for (let i = -2; i <= 2; i += 1) {
      addBox('suv_grille_slat', [0.018, h * 0.15, 0.02], [i * w * 0.052, gc + h * 0.55, -l * 0.438], metalMat)
    }
    for (const side of [-1, 1]) {
      addBox('suv_headlamp', [w * 0.20, h * 0.105, 0.045], [side * w * 0.32, gc + h * 0.57, -l * 0.414], headlampMat)
      addBox('suv_tail_lamp', [w * 0.085, h * 0.23, 0.055], [side * w * 0.39, gc + h * 0.58, l * 0.445], tailLampMat)
    }

    const tireGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.24, 20)
    tireGeo.rotateZ(Math.PI / 2)
    const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.26, 20)
    rimGeo.rotateZ(Math.PI / 2)
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111315', roughness: 0.9 })
    const rimMat = new THREE.MeshStandardMaterial({ color: '#aeb5b9', roughness: 0.32, metalness: 0.78 })
    const wheelPositions: [number, number][] = [
      [-this.spec.trackWidth / 2, -this.spec.wheelbase / 2],
      [this.spec.trackWidth / 2, -this.spec.wheelbase / 2],
      [-this.spec.trackWidth / 2, this.spec.wheelbase / 2],
      [this.spec.trackWidth / 2, this.spec.wheelbase / 2],
    ]
    for (const [x, z] of wheelPositions) {
      const wheel = new THREE.Mesh(tireGeo, tireMat)
      wheel.name = 'suv_wheel'
      wheel.position.set(x, 0.37, z)
      wheel.castShadow = true
      const rim = new THREE.Mesh(rimGeo, rimMat)
      rim.name = 'suv_wheel_rim'
      wheel.add(rim)
      suv.add(wheel)
      this.fallbackWheels.push(wheel)

      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.045, 8, 24, Math.PI), trimMat)
      arch.name = 'suv_wheel_arch'
      arch.rotation.y = Math.PI / 2
      arch.position.set(Math.sign(x) * w * 0.465, 0.37, z)
      suv.add(arch)
    }

    const spare = new THREE.Group()
    spare.name = 'suv_spare_tire'
    const spareTire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.085, 12, 24), tireMat)
    const spareRim = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), rimMat)
    spareRim.position.z = 0.06
    spare.add(spareTire, spareRim)
    spare.position.set(0, gc + h * 0.63, l * 0.47)
    suv.add(spare)

    this.exteriorGroup.add(suv)
  }

  private attachLightLenses(target: THREE.Group): void {
    const { width: w, height: h, length: l } = this.spec
    const g = new THREE.Group()
    g.name = 'light_lenses'
    const lensGeo = new THREE.BoxGeometry(0.28, 0.11, 0.06)
    const tailGeo = new THREE.BoxGeometry(0.32, 0.10, 0.06)

    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(lensGeo, this.headLensMat)
      hl.position.set(sx * (w * 0.34), h * 0.46, -l * 0.502)
      const tl = new THREE.Mesh(tailGeo, this.brakeLightMat)
      tl.position.set(sx * (w * 0.34), h * 0.50, l * 0.502)
      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), this.reverseLightMat)
      rl.position.set(sx * (w * 0.18), h * 0.48, l * 0.503)
      g.add(hl, tl, rl)
    }
    this.headlightLeft.position.set(-w * 0.34, h * 0.48, -l * 0.48)
    this.headlightRight.position.set(w * 0.34, h * 0.48, -l * 0.48)
    target.add(g)
  }

  private applyCachedOrLoadGlb(spec: VehicleSetup): void {
    const url = getVehicleAssetUrl(spec.id)
    if (!url) return
    const epoch = this.exteriorEpoch
    const cached = this.glbCache.get(spec.id)
    if (cached) {
      this.mountGlb(cached, spec.id)
      return
    }
    this.assets
      .gltf(url)
      .then(gltf => {
        if (epoch !== this.exteriorEpoch || this.spec.id !== spec.id) return
        const prepared = this.prepareVehicleGlb(gltf.scene, spec)
        this.glbCache.set(spec.id, prepared)
        this.mountGlb(prepared, spec.id)
      })
      .catch(() => {
        // Keep clean fallback vehicle visible if offline load fails.
      })
  }

  private prepareVehicleGlb(scene: THREE.Object3D, spec: VehicleSetup, preserveProportions = false): THREE.Object3D {
    const model = scene.clone(true)
    model.traverse(obj => {
      const m = obj as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      m.receiveShadow = true
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial
        if ('roughness' in std) std.roughness = Math.max(std.roughness ?? 0.45, 0.38)
        if ('metalness' in std) std.metalness = Math.min(std.metalness ?? 0.25, 0.35)
        if ('envMapIntensity' in std) std.envMapIntensity = 0.4
      }
    })

    // Rotate so vehicle nose points along -Z (forward)
    const oriented = new THREE.Group()
    model.rotation.y = spec.modelYawOffset
    oriented.add(model)
    oriented.updateMatrixWorld(true)

    const box = new THREE.Box3().setFromObject(oriented)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const sx = spec.width / Math.max(0.01, size.x)
    const sy = spec.height / Math.max(0.01, size.y)
    const sz = spec.length / Math.max(0.01, size.z)

    const wrapper = new THREE.Group()
    wrapper.name = `glb_${spec.id}`
    const scale = preserveProportions ? fitGeneratedModelScale(size, spec) : null
    oriented.scale.set(scale ?? sx, scale ?? sy, scale ?? sz)
    oriented.position.set(
      -center.x * (scale ?? sx),
      -box.min.y * (scale ?? sy),
      -center.z * (scale ?? sz),
    )
    wrapper.add(oriented)
    return wrapper
  }

  private mountGlb(prepared: THREE.Object3D, expectedId: string): void {
    if (this.spec.id !== expectedId) return
    const fb = this.exteriorGroup.getObjectByName('fallback_body')
    if (fb) fb.visible = false
    this.personalWheels = []
    for (const c of [...this.exteriorGroup.children]) {
      if (c.name.startsWith('glb_') || c.name === 'personal_wheels') this.exteriorGroup.remove(c)
    }
    this.exteriorGroup.add(prepared.clone(true))
  }

  /**
   * Show a locally generated exterior. Physics stay on the selected archetype.
   * Four driven wheels are added because the generated mesh is one static body.
   */
  async mountPersonalGlb(bytes: ArrayBuffer): Promise<void> {
    const epoch = ++this.exteriorEpoch
    const gltf = await this.assets.parseGltf(bytes.slice(0))
    if (epoch !== this.exteriorEpoch) return
    const prepared = this.prepareVehicleGlb(gltf.scene, this.spec, true)
    prepared.name = 'glb_personal'
    const fb = this.exteriorGroup.getObjectByName('fallback_body')
    if (fb) fb.visible = false
    for (const c of [...this.exteriorGroup.children]) {
      if (c.name.startsWith('glb_') || c.name === 'personal_wheels') this.exteriorGroup.remove(c)
    }
    this.exteriorGroup.add(prepared)
    this.attachPersonalWheels()
  }

  /** Remove a generated exterior and show the category vehicle again. */
  dropPersonalExterior(): void {
    const hadPersonal = this.exteriorGroup.getObjectByName('glb_personal')
    if (!hadPersonal && this.personalWheels.length === 0) return
    this.exteriorEpoch += 1
    this.personalWheels = []
    for (const c of [...this.exteriorGroup.children]) {
      if (c.name === 'glb_personal' || c.name === 'personal_wheels') this.exteriorGroup.remove(c)
    }
    const cached = this.glbCache.get(this.spec.id)
    if (cached) this.mountGlb(cached, this.spec.id)
    else {
      const fb = this.exteriorGroup.getObjectByName('fallback_body')
      if (fb) fb.visible = true
    }
  }

  private attachPersonalWheels(): void {
    const { width: w, length: l } = this.spec
    const group = new THREE.Group()
    group.name = 'personal_wheels'
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 })
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 14)
    wheelGeo.rotateZ(Math.PI / 2)
    this.personalWheels = []
    const coords: [number, number][] = [
      [-w * 0.46, -l * 0.32],
      [w * 0.46, -l * 0.32],
      [-w * 0.46, l * 0.32],
      [w * 0.46, l * 0.32],
    ]
    for (const [wx, wz] of coords) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat)
      wheel.position.set(wx, 0.34, wz)
      wheel.castShadow = true
      group.add(wheel)
      this.personalWheels.push(wheel)
    }
    this.exteriorGroup.add(group)
  }

  setCameraView(mode: CameraModeId): void {
    const isCockpit = mode === 'cockpit'
    this.exteriorGroup.visible = !isCockpit
    this.cockpitGroup.visible = isCockpit
  }

  setHeadlights(on: boolean): void {
    this.headlightsOn = on
    this.headlightLeft.intensity = on ? 26 : 0
    this.headlightRight.intensity = on ? 26 : 0
    this.headLensMat.emissiveIntensity = on ? 2.1 : 0.2
  }

  teleport(pos: THREE.Vector3, yaw: number): void {
    this.position.copy(pos)
    this.yaw = yaw
    this.velocity.set(0, 0, 0)
    this.forwardSpeed = 0
    this.lateralSpeed = 0
    this.steerAngle = 0
    this.rpm = 900
    this.gear = 1
    this.pitch = 0
    this.roll = 0
    this.bounce = 0
    this.root.position.copy(pos)
    this.root.rotation.set(0, yaw, 0)
  }

  /** Step 60 Hz client-side automotive physics against the active RouteWorld. */
  step(dt: number, ctrl: VehicleControlInput, world: RouteWorld, weather: WeatherId, events: VehicleEvent[]): void {
    this.sprayCooldown = Math.max(0, this.sprayCooldown - dt)
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt)

    const sample = world.sample(this.position.x, this.position.z)
    this.surface = sample.surface
    this.elevationM = sample.elevationM
    const surf = SURFACES[sample.surface]
    const wPreset = WEATHER_PRESETS[weather]

    // Per-vehicle off-road traction & weather wetness
    const surfaceModifier = sample.surface === 'asphalt' ? 1.0 : this.spec.offroadFactor
    const grip = Math.max(
      0.28,
      Math.min(1.4, surf.grip * this.spec.baseGrip * surfaceModifier * wPreset.wetGripFactor * CONFIG.vehicle.gripScale),
    )
    this.effectiveGrip = grip

    // Manual gear shifting
    if (this.transmission === 'manual') {
      if (ctrl.shiftUpPressed && this.gear < 5) {
        this.gear += 1
        events.push({ type: 'shift', gear: this.gear })
      }
      if (ctrl.shiftDownPressed && this.gear > -1) {
        this.gear -= 1
        events.push({ type: 'shift', gear: this.gear })
      }
    }

    // Steering with speed-sensitive reduction and natural return-to-centre
    const speedAbs = Math.abs(this.forwardSpeed)
    const speedSteerFactor = 1 / (1 + speedAbs * 0.042)
    const maxAngle = this.spec.maxSteerAngle * speedSteerFactor
    const targetSteer = -ctrl.steer * maxAngle * Math.min(1.35, Math.max(0.55, ctrl.steeringSensitivity))
    const steerRate = (Math.abs(ctrl.steer) > 0.04 ? this.spec.steeringRate : this.spec.steeringReturn) * CONFIG.vehicle.steeringScale
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, steerRate * dt)

    // Pedals interpretation for Auto vs Manual
    let throttle = 0
    let brake = 0
    if (this.transmission === 'auto') {
      if (ctrl.pedals > 0.04) {
        if (this.forwardSpeed < -0.6) {
          brake = ctrl.pedals
        } else {
          if (this.gear <= 0) this.gear = 1
          throttle = ctrl.pedals
        }
      } else if (ctrl.pedals < -0.04) {
        if (this.forwardSpeed > 0.7) {
          brake = -ctrl.pedals
        } else {
          this.gear = -1
          throttle = -ctrl.pedals
        }
      }
    } else {
      // Manual: W = throttle in current gear (R reverses, N revs engine, 1..5 drive forward), S = foot brake
      throttle = Math.max(0, ctrl.pedals)
      brake = Math.max(0, -ctrl.pedals)
    }

    this.throttle = throttle
    this.braking = brake > 0.05 || ctrl.handbrake
    this.handbrakeActive = ctrl.handbrake

    // Automatic transmission shift schedule
    if (this.transmission === 'auto' && this.gear >= 1) {
      const kmh = Math.max(0, this.forwardSpeed * 3.6)
      const shiftUpAt = [0, 26, 48, 76, 108, 999]
      const shiftDownAt = [0, 0, 18, 38, 64, 92]
      if (this.gear < 5 && kmh > shiftUpAt[this.gear]) {
        this.gear += 1
        events.push({ type: 'shift', gear: this.gear })
      } else if (this.gear > 1 && kmh < shiftDownAt[this.gear]) {
        this.gear -= 1
        events.push({ type: 'shift', gear: this.gear })
      }
    }

    // Engine drive acceleration from per-vehicle torque curve & selected gear ratio
    const maxSpeedMps = (this.spec.maxSpeedKmh / 3.6) * Math.sqrt(CONFIG.vehicle.engineScale)
    let driveAccel = 0
    if (this.gear !== 0 && throttle > 0.01) {
      const ratio = this.gear === -1 ? this.spec.reverseRatio : this.spec.gearRatios[Math.min(4, Math.max(0, this.gear - 1))]
      const dir = this.gear === -1 ? -1 : 1
      const gearTopMps = this.gear === -1 ? 9.5 : (maxSpeedMps * (this.gear / 5) * 1.16)
      const speedInDir = this.forwardSpeed * dir
      const torqueFalloff = Math.max(0, 1 - Math.max(0, speedInDir) / Math.max(4, gearTopMps))
      const rawAccel = ((this.spec.peakTorqueNm * ratio * 0.0175) / (this.spec.mass / 1000)) * CONFIG.vehicle.engineScale
      driveAccel = dir * throttle * rawAccel * (0.35 + 0.65 * torqueFalloff) * Math.min(1.15, 0.55 + grip * 0.55)
    }

    // Slope gravity projection along car forward vector (-sin(yaw), 0, -cos(yaw))
    const fwdX = -Math.sin(this.yaw)
    const fwdZ = -Math.cos(this.yaw)
    const slopeAccel = (sample.normal.x * fwdX + sample.normal.z * fwdZ) * 13.5

    // Rolling resistance + aerodynamic drag
    const dragFactor = surf.rollingResistance * (sample.surface === 'asphalt' ? 1 : 1.35 / Math.max(0.65, this.spec.offroadFactor))
    const rollingDecel = -Math.sign(this.forwardSpeed) * Math.min(Math.abs(this.forwardSpeed) / dt, dragFactor * 14 + speedAbs * speedAbs * 0.0042)

    this.forwardSpeed += (driveAccel + slopeAccel + rollingDecel) * dt

    // Foot brake & handbrake
    const totalBrake = (brake * this.spec.brakeDecel * CONFIG.vehicle.brakeScale + (ctrl.handbrake ? 13.5 : 0)) * Math.min(1.1, 0.45 + grip * 0.65)
    if (totalBrake > 0.01) {
      const stopDelta = totalBrake * dt
      if (Math.abs(this.forwardSpeed) <= stopDelta) this.forwardSpeed = 0
      else this.forwardSpeed -= Math.sign(this.forwardSpeed) * stopDelta
    }
    this.forwardSpeed = Math.max(-10.5, Math.min(maxSpeedMps * 1.05, this.forwardSpeed))

    // Bicycle-model yaw rate + lateral slip damping (handbrake allows tighter low-speed pivots & drift)
    const effectiveTurnSpeed = this.forwardSpeed
    const yawRate = (effectiveTurnSpeed / this.spec.wheelbase) * Math.tan(this.steerAngle) * (ctrl.handbrake ? 1.38 : 1.0)
    this.yaw += yawRate * dt

    // Lateral velocity induced by cornering, damped by surface grip
    const cornerPush = -yawRate * this.forwardSpeed * 0.24
    this.lateralSpeed += cornerPush * dt
    const latGripDamp = (ctrl.handbrake ? 2.6 : 7.8) * grip
    this.lateralSpeed *= Math.exp(-latGripDamp * dt)

    // Integrate world XZ
    const newFwdX = -Math.sin(this.yaw)
    const newFwdZ = -Math.cos(this.yaw)
    const newRightX = Math.cos(this.yaw)
    const newRightZ = -Math.sin(this.yaw)
    this.velocity.set(
      newFwdX * this.forwardSpeed + newRightX * this.lateralSpeed,
      0,
      newFwdZ * this.forwardSpeed + newRightZ * this.lateralSpeed,
    )
    this.position.x += this.velocity.x * dt
    this.position.z += this.velocity.z * dt

    // Corridor boundary & obstacle collision (clean damped bounce, never stuck or exploded)
    const postSample = world.sample(this.position.x, this.position.z)
    this.resolveCollisions(postSample, world, events)

    // Re-sample ground height after collision resolution
    const finalSample = world.sample(this.position.x, this.position.z)
    this.position.y = finalSample.height

    // 4-corner terrain height sampling for authentic pitch & roll + dynamic acceleration squat/dive
    const halfL = this.spec.wheelbase * 0.5
    const halfW = this.spec.trackWidth * 0.5
    const hFront = world.sample(this.position.x + newFwdX * halfL, this.position.z + newFwdZ * halfL).height
    const hRear = world.sample(this.position.x - newFwdX * halfL, this.position.z - newFwdZ * halfL).height
    const hLeft = world.sample(this.position.x - newRightX * halfW, this.position.z - newRightZ * halfW).height
    const hRight = world.sample(this.position.x + newRightX * halfW, this.position.z + newRightZ * halfW).height

    const terrainPitch = Math.atan2(hFront - hRear, this.spec.wheelbase)
    const terrainRoll = Math.atan2(hLeft - hRight, this.spec.trackWidth)
    const suspScale = CONFIG.vehicle.suspensionScale / Math.max(0.5, this.spec.suspensionStiffness)
    const accelPitch = (driveAccel * 0.008 - (this.braking && speedAbs > 1 ? 0.055 : 0)) * suspScale
    const cornerRoll = Math.max(-0.12, Math.min(0.12, yawRate * this.forwardSpeed * 0.009 * suspScale))

    const kAtt = Math.min(1, 10 * dt)
    this.pitch += (terrainPitch + accelPitch - this.pitch) * kAtt
    this.roll += (terrainRoll + cornerRoll - this.roll) * kAtt

    // Surface roughness suspension bounce (strong on rock/mud/gravel, smooth on asphalt)
    this.bumpPhase += speedAbs * dt * 2.4
    const targetBounce =
      speedAbs > 0.4
        ? (Math.sin(this.bumpPhase * 3.1) * 0.65 + Math.cos(this.bumpPhase * 5.7) * 0.35) *
          surf.bumpAmplitude *
          Math.min(1, speedAbs / 8) *
          CONFIG.vehicle.suspensionScale
        : 0
    this.bounce += (targetBounce - this.bounce) * Math.min(1, 14 * dt)

    // Realistic engine RPM
    const ratio = this.gear === 0 ? 0 : this.gear === -1 ? this.spec.reverseRatio : this.spec.gearRatios[Math.min(4, Math.max(0, this.gear - 1))]
    const targetRpm =
      this.gear === 0
        ? 880 + throttle * 4200
        : Math.min(6800, Math.max(850, 880 + Math.abs(this.forwardSpeed) * ratio * 84 + throttle * 950))
    this.rpm += (targetRpm - this.rpm) * Math.min(1, 10 * dt)

    // Slip metric for audio & particles
    this.slip = Math.min(1, Math.abs(this.lateralSpeed) / 4.2 + (ctrl.handbrake && speedAbs > 2.5 ? 0.75 : 0))
    this.wheelSpin += (this.forwardSpeed / 0.34) * dt

    // Surface tyre spray particles (dust, gravel, mud, water splash, or handbrake smoke)
    if (this.sprayCooldown <= 0 && (speedAbs > 3.2 || this.slip > 0.35) && (sample.surface !== 'asphalt' || this.slip > 0.4)) {
      this.sprayCooldown = 0.065
      const backDir = new THREE.Vector3(-newFwdX, 0, -newFwdZ)
      for (const sx of [-1, 1]) {
        const rearTyre = this.position
          .clone()
          .addScaledVector(new THREE.Vector3(newRightX, 0, newRightZ), sx * halfW * 0.85)
          .addScaledVector(backDir, halfL * 0.95)
        events.push({
          type: 'spray',
          at: rearTyre,
          color: surf.particleColor,
          backDir,
          intensity: Math.min(1.4, speedAbs / 16 + this.slip * 0.7),
          isWater: sample.surface === 'water',
        })
      }
    }

    // Apply transforms & lighting visuals
    this.syncVisuals()
  }

  private resolveCollisions(sample: RouteSample, world: RouteWorld, events: VehicleEvent[]): void {
    const carRadius = Math.max(this.spec.width, this.spec.length) * 0.38

    // 1. Keep vehicle safely inside road corridor (cliffs on Hill route, outer bounds on Town/Offroad)
    const maxDist = world.region.id === 'western_ghats_hill' ? world.roadHalfWidth + 0.65 : world.corridorHalfWidth
    if (sample.distFromRoad > maxDist) {
      const toRoadX = sample.roadPoint.x - this.position.x
      const toRoadZ = sample.roadPoint.z - this.position.z
      const len = Math.max(0.001, Math.hypot(toRoadX, toRoadZ))
      const nx = toRoadX / len
      const nz = toRoadZ / len
      const push = sample.distFromRoad - maxDist
      this.position.x += nx * push
      this.position.z += nz * push
      const impact = Math.abs(this.forwardSpeed)
      this.forwardSpeed *= 0.45
      this.lateralSpeed *= 0.3
      if (impact > 3.5 && this.collisionCooldown <= 0) {
        this.collisionCooldown = 0.45
        events.push({ type: 'collision', impact: Math.min(1, impact / 18), at: this.position.clone() })
      }
    }

    // 2. Roadside buildings, landmarks, boulders & poles
    for (const obs of world.obstacles) {
      const dx = this.position.x - obs.x
      const dz = this.position.z - obs.z
      const minD = carRadius + obs.radius
      const distSq = dx * dx + dz * dz
      if (distSq < minD * minD && distSq > 1e-6) {
        const dist = Math.sqrt(distSq)
        const nx = dx / dist
        const nz = dz / dist
        const overlap = minD - dist
        this.position.x += nx * overlap
        this.position.z += nz * overlap
        const impact = Math.abs(this.forwardSpeed)
        this.forwardSpeed *= -0.22
        this.lateralSpeed *= 0.25
        if (impact > 2.2 && this.collisionCooldown <= 0) {
          this.collisionCooldown = 0.45
          events.push({ type: 'collision', impact: Math.min(1, impact / 16), at: this.position.clone() })
        }
      }
    }
  }

  private syncVisuals(): void {
    this.root.position.copy(this.position)
    this.root.rotation.set(0, this.yaw, 0)
    this.chassis.position.y = Math.max(-0.08, this.bounce)
    this.chassis.rotation.set(this.pitch, 0, this.roll)

    // Rotate cockpit steering wheel & dashboard gauges smoothly
    this.steeringWheelMesh.rotation.z = this.steerAngle * 4.4
    const rpmNorm = Math.max(0.05, Math.min(1, (this.rpm - 800) / 6000))
    this.dashRpmBar.scale.x = rpmNorm
    const spdNorm = Math.min(1, (Math.abs(this.forwardSpeed) * 3.6) / this.spec.maxSpeedKmh)
    this.dashSpeedNeedle.rotation.z = 1.15 - spdNorm * 2.3

    // Dynamic brake & reverse lights
    this.brakeLightMat.emissiveIntensity = this.braking ? 2.2 : this.headlightsOn ? 0.65 : 0.2
    this.reverseLightMat.emissiveIntensity = this.gear === -1 ? 1.8 : 0.0

    // Fallback wheel spin/turn if GLB hasn't finished streaming
    const wheels = this.personalWheels.length > 0 ? this.personalWheels : this.fallbackWheels
    for (let i = 0; i < wheels.length; i += 1) {
      const w = wheels[i]
      w.rotation.x = -this.wheelSpin
      if (i < 2) w.rotation.y = this.steerAngle
    }
  }

  getTelemetry(): VehicleTelemetry {
    const gearLabel = this.gear === -1 ? 'R' : this.gear === 0 ? 'N' : String(this.gear)
    return {
      speedKmh: Math.round(Math.abs(this.forwardSpeed) * 3.6),
      speedMps: this.forwardSpeed,
      rpm: Math.round(this.rpm),
      gear: this.gear,
      gearLabel,
      transmission: this.transmission,
      handbrake: this.handbrakeActive,
      headlights: this.headlightsOn,
      surface: this.surface,
      gripPercent: Math.round(this.effectiveGrip * 100),
      elevationM: this.elevationM,
      slip: this.slip,
      throttle: this.throttle,
      braking: this.braking,
      steeringAngle: this.steerAngle,
    }
  }
}
