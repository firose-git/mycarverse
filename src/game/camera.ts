import * as THREE from 'three'
import type { CameraModeId } from './catalog'
import { CONFIG } from './config'
import type { RouteWorld } from './route'
import type { Vehicle } from './vehicle'

/** Preserve horizontal visibility on portrait viewports without changing landscape or square FOV. */
export function effectiveFov(baseFov: number, aspect: number): number {
  if (!(aspect > 0) || aspect >= 1) return baseFov
  const vertical = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov * 0.5)) / aspect))
  const ceiling = baseFov >= 100 ? baseFov : baseFov + (100 - baseFov) * 0.8
  return Math.max(baseFov, Math.min(vertical, ceiling))
}

/**
 * Four-mode automotive camera system (M04):
 * - Chase / Exterior: collision/terrain-aware smooth follow camera with optional orbit look offset
 * - Cockpit / Interior: right-hand-drive eye position looking over steering wheel & dashboard
 * - Bonnet / Hood: forward-facing close road view
 * - Orbit / Inspection: smooth 360-degree showroom orbit for Garage & Title
 */
export class DrivingCamera {
  readonly camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.12, 650)
  mode: CameraModeId = 'chase'
  orbitYaw = 0.55
  orbitPitch = 0.24
  private chaseYaw = 0
  private lookOffsetYaw = 0
  private lookOffsetPitch = 0.22
  private readonly focus = new THREE.Vector3()
  private shake = 0

  addShake(amount: number): void {
    this.shake = Math.min(1, this.shake + amount)
  }

  reset(vehicle: Vehicle): void {
    this.chaseYaw = vehicle.yaw
    this.lookOffsetYaw = 0
    this.lookOffsetPitch = 0.22
    this.focus.copy(vehicle.position)
  }

  updateDriving(
    vehicle: Vehicle,
    world: RouteWorld,
    look: { x: number; y: number },
    dt: number,
    reducedMotion: boolean,
  ): void {
    const baseFov = this.mode === 'cockpit' ? Math.max(CONFIG.camera.fov, 68) : CONFIG.camera.fov
    const targetFov = effectiveFov(baseFov, this.camera.aspect)
    if (Math.abs(this.camera.fov - targetFov) > 1e-3) {
      this.camera.fov = targetFov
      this.camera.updateProjectionMatrix()
    }

    vehicle.setCameraView(this.mode)
    vehicle.root.updateMatrixWorld(true)

    if (this.mode === 'cockpit') {
      // Right-hand-drive driver eye position (+X = 0.36 m), zero roof/dashboard clipping
      const localEye = new THREE.Vector3(0.36, 1.24, -0.02)
      const localLook = new THREE.Vector3(0.30, 1.14, -14.0)
      const eyeWorld = localEye.applyMatrix4(reducedMotion ? vehicle.root.matrixWorld : vehicle.chassis.matrixWorld)
      const lookWorld = localLook.applyMatrix4(reducedMotion ? vehicle.root.matrixWorld : vehicle.chassis.matrixWorld)
      this.camera.position.copy(eyeWorld)
      this.camera.lookAt(lookWorld)
    } else if (this.mode === 'bonnet') {
      const h = vehicle.spec.height
      const l = vehicle.spec.length
      const localEye = new THREE.Vector3(0, h * 0.72, -l * 0.14)
      const localLook = new THREE.Vector3(0, h * 0.56, -18)
      const eyeWorld = localEye.applyMatrix4(vehicle.chassis.matrixWorld)
      const lookWorld = localLook.applyMatrix4(vehicle.chassis.matrixWorld)
      this.camera.position.copy(eyeWorld)
      this.camera.lookAt(lookWorld)
    } else {
      // Chase / Exterior camera
      this.lookOffsetYaw -= look.x
      this.lookOffsetPitch = THREE.MathUtils.clamp(this.lookOffsetPitch + look.y, CONFIG.camera.minPitch, CONFIG.camera.maxPitch)
      // Gently re-center manual look offset when driving forward without dragging
      if (Math.abs(look.x) < 1e-4 && Math.abs(vehicle.forwardSpeed) > 2) {
        this.lookOffsetYaw *= Math.exp(-2.2 * dt)
      }

      // Smoothly align chaseYaw behind the vehicle heading
      let diff = vehicle.yaw - this.chaseYaw
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      this.chaseYaw += diff * (1 - Math.exp(-CONFIG.camera.follow * 0.75 * dt))

      const totalYaw = this.chaseYaw + this.lookOffsetYaw
      const aim = vehicle.position.clone().add(new THREE.Vector3(0, Math.max(1.2, vehicle.spec.height * 0.78), 0))
      const k = 1 - Math.exp(-CONFIG.camera.follow * dt)
      this.focus.lerp(aim, k)

      const dist = CONFIG.camera.distance
      const pitch = this.lookOffsetPitch
      const backDir = new THREE.Vector3(
        Math.sin(totalYaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(totalYaw) * Math.cos(pitch),
      )

      const wantedPos = this.focus.clone().addScaledVector(backDir, dist)
      wantedPos.y = Math.max(wantedPos.y, vehicle.position.y + CONFIG.camera.height * 0.6)

      // Collision-aware terrain clamp so chase camera never clips beneath hills or cliffs
      const groundAtCam = world.sample(wantedPos.x, wantedPos.z).height + 1.15
      if (wantedPos.y < groundAtCam) wantedPos.y = groundAtCam

      this.camera.position.copy(wantedPos)
      this.camera.lookAt(this.focus)
    }

    if (this.shake > 0 && !reducedMotion) {
      const s = this.shake * this.shake * 0.28
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s))
    }
    this.shake = Math.max(0, this.shake - dt * 3.0)
  }

  /** Smooth 360-degree showroom orbit for Garage & Title screens. */
  updateOrbit(vehicle: Vehicle, look: { x: number; y: number }, dt: number, autoRotate = true, offsetLeft = false): void {
    const targetFov = effectiveFov(50, this.camera.aspect)
    if (Math.abs(this.camera.fov - targetFov) > 1e-3) {
      this.camera.fov = targetFov
      this.camera.updateProjectionMatrix()
    }
    vehicle.setCameraView('chase')

    if (Math.abs(look.x) > 1e-4 || Math.abs(look.y) > 1e-4) {
      this.orbitYaw -= look.x * 1.4
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + look.y * 0.9, 0.10, 0.65)
    } else if (autoRotate) {
      this.orbitYaw += dt * 0.24
    }

    const radius = Math.max(5.8, vehicle.spec.length * 1.55)
    const center = vehicle.position.clone().add(new THREE.Vector3(0, vehicle.spec.height * 0.45, 0))
    const camPos = new THREE.Vector3(
      center.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * radius,
      center.y + Math.sin(this.orbitPitch) * radius + 0.55,
      center.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * radius,
    )
    this.camera.position.copy(camPos)
    if (offsetLeft && this.camera.aspect > 1.15) {
      // Shift look target slightly so vehicle sits gracefully in the open right two-thirds on title screen
      const right = new THREE.Vector3(Math.cos(this.orbitYaw), 0, -Math.sin(this.orbitYaw))
      this.camera.lookAt(center.clone().addScaledVector(right, -1.65))
    } else {
      this.camera.lookAt(center)
    }
  }
}
