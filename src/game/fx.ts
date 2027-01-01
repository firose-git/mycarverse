import * as THREE from 'three'

type Particle = {
  life: number
  max: number
  pos: THREE.Vector3
  vel: THREE.Vector3
  size: number
  color: THREE.Color
  gravity: number
}

const MAX = 450

/**
 * Pooled particle effects on one InstancedMesh (single draw call for dust, mud, water spray and bursts).
 */
export class Effects {
  readonly mesh: THREE.InstancedMesh
  private particles: Particle[] = []
  private readonly dummy = new THREE.Object3D()

  constructor() {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.78, depthWrite: false })
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.14, 0), mat, MAX)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.setColorAt(0, new THREE.Color())
  }

  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 20, speed = 5.5): void {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i += 1) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize()
      this.spawn({
        life: 0,
        max: 0.45 + Math.random() * 0.35,
        pos: at.clone(),
        vel: dir.multiplyScalar(speed * (0.4 + Math.random() * 0.6)),
        size: 0.75 + Math.random() * 0.75,
        color: c,
        gravity: -10,
      })
    }
  }

  /** Kick up surface-coloured dust, gravel, mud or water spray behind tyres. */
  spray(at: THREE.Vector3, color: THREE.ColorRepresentation, backDir: THREE.Vector3, intensity = 1, isWater = false): void {
    const c = new THREE.Color(color)
    const n = Math.min(6, Math.max(1, Math.round(intensity * 3.5)))
    for (let i = 0; i < n; i += 1) {
      const vel = backDir
        .clone()
        .multiplyScalar(1.8 + intensity * 3.2)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.2, (isWater ? 2.4 : 1.1) + Math.random() * 1.6, (Math.random() - 0.5) * 2.2))
      this.spawn({
        life: 0,
        max: (isWater ? 0.42 : 0.55) + Math.random() * 0.25,
        pos: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.1, (Math.random() - 0.5) * 0.35)),
        vel,
        size: (isWater ? 0.9 : 1.15) + Math.random() * 0.8,
        color: c,
        gravity: isWater ? -9.5 : -2.6,
      })
    }
  }

  private spawn(p: Particle): void {
    if (this.particles.length >= MAX) this.particles.shift()
    this.particles.push(p)
  }

  update(dt: number): void {
    this.particles = this.particles.filter(p => (p.life += dt) < p.max)
    this.particles.forEach((p, i) => {
      p.vel.y += p.gravity * dt
      p.vel.multiplyScalar(Math.max(0, 1 - 2.0 * dt))
      p.pos.addScaledVector(p.vel, dt)
      const k = 1 - p.life / p.max
      this.dummy.position.copy(p.pos)
      this.dummy.scale.setScalar(p.size * (0.4 + k * 0.9))
      this.dummy.rotation.set(p.life * 4, p.life * 3, 0)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
      this.mesh.setColorAt(i, p.color)
    })
    this.mesh.count = this.particles.length
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  clear(): void {
    this.particles = []
    this.mesh.count = 0
  }
}
