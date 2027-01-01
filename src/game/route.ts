import * as THREE from 'three'
import type { Assets } from '../engine/assets'
import { ASSET_URLS } from './assets-manifest'
import { getRegionById, SURFACES, WEATHER_PRESETS, type RegionSpec, type SurfaceId, type WeatherId } from './catalog'

export type RouteSample = {
  height: number
  normal: THREE.Vector3
  surface: SurfaceId
  distFromRoad: number
  roadPoint: THREE.Vector3
  roadTangent: THREE.Vector3
  progress: number
  elevationM: number
  nearestIdx: number
}

export type Obstacle = {
  x: number
  z: number
  radius: number
  label?: string
}

export type WaypointMarker = {
  index: number
  t: number
  position: THREE.Vector3
  tangent: THREE.Vector3
  mesh: THREE.Group
}

type SplineNode = {
  pos: THREE.Vector3
  tangent: THREE.Vector3
  right: THREE.Vector3
  t: number
  surface: SurfaceId
}

/** Generate a tiled canvas texture procedurally so roads and ground look tactile without big image downloads. */
function makeSurfaceTexture(kind: 'asphalt' | 'dirt' | 'hill_asphalt' | 'grass'): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  if (kind === 'asphalt' || kind === 'hill_asphalt') {
    ctx.fillStyle = kind === 'hill_asphalt' ? '#323842' : '#2d333d'
    ctx.fillRect(0, 0, 256, 256)
    // Subtle aggregate grain
    for (let i = 0; i < 2400; i += 1) {
      const v = 38 + Math.floor(Math.random() * 28)
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2)
    }
    // Edge white lines
    ctx.fillStyle = '#d7e2ea'
    ctx.fillRect(10, 0, 6, 256)
    ctx.fillRect(240, 0, 6, 256)
    // Centre dashed lane divider (yellow on hill routes, crisp white in town)
    ctx.fillStyle = kind === 'hill_asphalt' ? '#eab308' : '#e2e8f0'
    ctx.fillRect(125, 22, 6, 92)
    ctx.fillRect(125, 150, 6, 92)
  } else if (kind === 'dirt') {
    ctx.fillStyle = '#9a5436'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 2600; i += 1) {
      const r = 128 + Math.floor(Math.random() * 48)
      const g = 66 + Math.floor(Math.random() * 34)
      const b = 38 + Math.floor(Math.random() * 24)
      ctx.fillStyle = `rgb(${r},${g},${b})`
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3)
    }
    // Subtle wheel ruts
    ctx.fillStyle = 'rgba(72, 34, 18, 0.28)'
    ctx.fillRect(58, 0, 26, 256)
    ctx.fillRect(172, 0, 26, 256)
  } else {
    ctx.fillStyle = '#4e6b43'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 2400; i += 1) {
      const g = 88 + Math.floor(Math.random() * 44)
      ctx.fillStyle = `rgb(${Math.floor(g * 0.72)},${g},${Math.floor(g * 0.56)})`
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

/** Create a clean Tamil Nadu road sign canvas texture. */
function makeSignTexture(title: string, subtitle: string, bg = '#0f5c4d', fg = '#f8fafc'): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 256, 128)
  ctx.strokeStyle = fg
  ctx.lineWidth = 6
  ctx.strokeRect(8, 8, 240, 112)
  ctx.fillStyle = fg
  ctx.font = 'bold 28px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(title, 128, 56)
  ctx.font = '600 18px sans-serif'
  ctx.fillText(subtitle, 128, 92)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Create a crisp South Indian shophouse/civic building facade canvas texture. */
function makeBuildingFacadeTexture(wallHex: string, trimHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = wallHex
  ctx.fillRect(0, 0, 256, 256)
  // Subtle plaster texture
  for (let i = 0; i < 650; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(25,20,15,0.05)'
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3)
  }
  // Horizontal cornice band & plinth
  ctx.fillStyle = trimHex
  ctx.fillRect(0, 128, 256, 12)
  ctx.fillStyle = 'rgba(30,41,59,0.22)'
  ctx.fillRect(0, 234, 256, 22)
  // Upper floor shuttered windows
  for (let i = 0; i < 3; i += 1) {
    const wx = 26 + i * 76
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(wx - 4, 34, 52, 66)
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(wx, 38, 44, 58)
    ctx.fillStyle = '#334155'
    ctx.fillRect(wx + 20, 38, 4, 58)
    ctx.fillRect(wx, 65, 44, 4)
  }
  // Ground floor Tamil Nadu shop shutters & doorway
  for (let i = 0; i < 2; i += 1) {
    const sx = 24 + i * 116
    ctx.fillStyle = '#334155'
    ctx.fillRect(sx, 156, 92, 82)
    ctx.fillStyle = '#475569'
    for (let y = 164; y < 234; y += 10) ctx.fillRect(sx + 4, y, 84, 4)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Enforce restrained non-glare material rules on loaded GLB scenery. */
function sanitizeSceneryMaterials(root: THREE.Object3D): void {
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial
      if ('roughness' in std) std.roughness = Math.max(std.roughness ?? 0.75, 0.65)
      if ('metalness' in std) std.metalness = Math.min(std.metalness ?? 0.05, 0.12)
      if ('envMapIntensity' in std) std.envMapIntensity = 0.35
    }
  })
}

/**
 * Owns the Three.js scene, sky, lighting, rain, active region terrain/road/props,
 * analytical surface & elevation lookup, obstacles, and route waypoints.
 */
export class RouteWorld {
  readonly scene = new THREE.Scene()
  readonly sun = new THREE.DirectionalLight('#fff5e0', 2.1)
  readonly hemi = new THREE.HemisphereLight('#a5d8ff', '#6b4f3a', 0.72)
  readonly worldGroup = new THREE.Group()
  readonly obstacles: Obstacle[] = []
  readonly waypoints: WaypointMarker[] = []

  region: RegionSpec
  roadHalfWidth = 5.4
  corridorHalfWidth = 17
  baseElevationM = 104
  weather: WeatherId = 'morning'

  private nodes: SplineNode[] = []
  private spline!: THREE.CatmullRomCurve3
  private skyMat!: THREE.ShaderMaterial
  private skyMesh!: THREE.Mesh
  private rainMesh?: THREE.InstancedMesh
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = []
  private lampBulbs: THREE.MeshStandardMaterial[] = []
  private waterMeshes: THREE.Mesh[] = []
  private readonly dummy = new THREE.Object3D()
  private palmTemplate?: THREE.Object3D
  private templeTemplate?: THREE.Object3D
  private activeWaypointIndex = 0
  private routeMinimapPoints: Array<{ x: number; z: number }> = []
  private routeBounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }

  constructor(private readonly assets: Assets, shadowMapSize: number, initialRegionId = 'sivaganga_pilot') {
    this.region = getRegionById(initialRegionId)
    this.scene.add(this.worldGroup)

    // Lighting
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize)
    const d = 90
    this.sun.shadow.camera.left = -d
    this.sun.shadow.camera.right = d
    this.sun.shadow.camera.top = d
    this.sun.shadow.camera.bottom = -d
    this.sun.shadow.camera.near = 10
    this.sun.shadow.camera.far = 280
    this.sun.shadow.bias = -0.0005
    this.scene.add(this.sun, this.sun.target, this.hemi)

    this.buildSky()
    this.buildRain()
    this.loadRegion(this.region.id, 10)
    this.setWeather('morning')
    void this.loadSceneryModels()
  }

  private async loadSceneryModels(): Promise<void> {
    try {
      const [palmGltf, templeGltf] = await Promise.all([
        this.assets.gltf(ASSET_URLS.scenery.coconut_palm),
        this.assets.gltf(ASSET_URLS.scenery.temple_gopuram),
      ])
      this.palmTemplate = this.normalizeModel(palmGltf.scene, 10.5)
      this.templeTemplate = this.normalizeModel(templeGltf.scene, 20.5)
      this.attachLoadedScenery()
    } catch {
      // Procedural scenery remains active if model streaming fails offline.
    }
  }

  private normalizeModel(scene: THREE.Object3D, targetHeight: number): THREE.Object3D {
    const clone = scene.clone(true)
    sanitizeSceneryMaterials(clone)
    clone.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(clone)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const scale = targetHeight / Math.max(0.001, size.y)
    const wrap = new THREE.Group()
    clone.scale.setScalar(scale)
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    wrap.add(clone)
    return wrap
  }

  private buildSky(): void {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color('#2b6cb0') },
        uHorizon: { value: new THREE.Color('#bae6fd') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 1.15 + 0.08, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), this.skyMat)
    this.scene.add(this.skyMesh)
  }

  private buildRain(): void {
    const count = 320
    const geo = new THREE.BoxGeometry(0.03, 0.85, 0.03)
    const mat = new THREE.MeshBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.42, depthWrite: false })
    this.rainMesh = new THREE.InstancedMesh(geo, mat, count)
    this.rainMesh.frustumCulled = false
    this.rainMesh.visible = false
    for (let i = 0; i < count; i += 1) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 65,
        y: Math.random() * 28,
        z: (Math.random() - 0.5) * 65,
        speed: 22 + Math.random() * 10,
      })
    }
    this.scene.add(this.rainMesh)
  }

  setWeather(weather: WeatherId): void {
    this.weather = weather
    const p = WEATHER_PRESETS[weather]
    this.skyMat.uniforms.uTop.value.set(p.skyTop)
    this.skyMat.uniforms.uHorizon.value.set(p.skyHorizon)
    this.scene.fog = new THREE.Fog(p.fogColor, p.fogNear, p.fogFar)
    this.sun.color.set(p.sunColor)
    this.sun.intensity = p.sunIntensity
    this.hemi.color.set(p.hemiSky)
    this.hemi.groundColor.set(p.hemiGround)
    this.hemi.intensity = p.hemiIntensity
    if (this.rainMesh) this.rainMesh.visible = p.rainIntensity > 0
    for (const bulb of this.lampBulbs) {
      bulb.emissiveIntensity = p.headlightsRecommended ? 1.7 : 0.1
    }
  }

  /** Rebuild the entire 3D world for the chosen region & waypoint count. */
  loadRegion(regionId: string, waypointCount: number): void {
    this.region = getRegionById(regionId)
    // Clear previous world geometry cleanly
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0]
      this.worldGroup.remove(child)
    }
    this.obstacles.length = 0
    this.waypoints.length = 0
    this.lampBulbs.length = 0
    this.waterMeshes.length = 0
    this.activeWaypointIndex = 0

    // Route control points (closed loop) tailored per mode
    const pts = this.controlPointsFor(this.region.id)
    this.spline = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5)

    const sampleCount = 320
    this.nodes = []
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (let i = 0; i < sampleCount; i += 1) {
      const t = i / sampleCount
      const pos = this.spline.getPointAt(t)
      const tangent = this.spline.getTangentAt(t).normalize()
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const surface = this.surfaceAtProgress(this.region.id, t)
      this.nodes.push({ pos, tangent, right, t, surface })
      minX = Math.min(minX, pos.x)
      maxX = Math.max(maxX, pos.x)
      minZ = Math.min(minZ, pos.z)
      maxZ = Math.max(maxZ, pos.z)
    }
    this.routeBounds = { minX: minX - 24, maxX: maxX + 24, minZ: minZ - 24, maxZ: maxZ + 24 }
    this.routeMinimapPoints = this.nodes.filter((_, i) => i % 4 === 0).map(n => ({ x: n.pos.x, z: n.pos.z }))

    if (this.region.id === 'sivaganga_pilot') {
      this.roadHalfWidth = 5.4
      this.corridorHalfWidth = 17.5
      this.baseElevationM = 104
    } else if (this.region.id === 'western_ghats_hill') {
      this.roadHalfWidth = 4.9
      this.corridorHalfWidth = 12.5
      this.baseElevationM = 420
    } else {
      this.roadHalfWidth = 5.8
      this.corridorHalfWidth = 18.0
      this.baseElevationM = 210
    }

    this.buildTerrainMesh()
    this.buildRoadRibbon()
    if (this.region.id === 'sivaganga_pilot') this.buildSivagangaScenery()
    else if (this.region.id === 'western_ghats_hill') this.buildHillScenery()
    else this.buildOffroadScenery()

    this.buildWaypoints(waypointCount)
    this.attachLoadedScenery()
    this.setWeather(this.weather)
  }

  private controlPointsFor(regionId: string): THREE.Vector3[] {
    if (regionId === 'sivaganga_pilot') {
      // Recognizable Tamil Nadu town loop: broad straight avenues, town square bends, temple corner, palm bypass
      return [
        new THREE.Vector3(0, 0.2, 130),
        new THREE.Vector3(85, 0.4, 130),
        new THREE.Vector3(155, 0.8, 92),
        new THREE.Vector3(172, 1.0, 15),
        new THREE.Vector3(145, 0.6, -78),
        new THREE.Vector3(85, 0.3, -132),
        new THREE.Vector3(-12, 0.2, -136),
        new THREE.Vector3(-110, 0.7, -112),
        new THREE.Vector3(-165, 1.2, -45),
        new THREE.Vector3(-158, 0.9, 52),
        new THREE.Vector3(-92, 0.4, 122),
      ]
    }
    if (regionId === 'western_ghats_hill') {
      // Winding Western Ghats ascent with sweeping hairpins climbing +46 m vertically (displayed 420 -> 685 m ASL)
      return [
        new THREE.Vector3(-10, 0.5, 155),
        new THREE.Vector3(95, 4.5, 145),
        new THREE.Vector3(165, 11.0, 92),
        new THREE.Vector3(105, 17.5, 38),
        new THREE.Vector3(178, 24.5, -24),
        new THREE.Vector3(130, 32.0, -108),
        new THREE.Vector3(38, 39.5, -148),
        new THREE.Vector3(-55, 44.5, -115),
        new THREE.Vector3(-148, 38.0, -68),
        new THREE.Vector3(-168, 26.0, 18),
        new THREE.Vector3(-105, 15.0, 68),
        new THREE.Vector3(-145, 7.0, 128),
      ]
    }
    // Red-Earth Off-Road Trail: dips into mud basin & river ford, climbs gravel & rock ridges
    return [
      new THREE.Vector3(0, 1.0, 128),
      new THREE.Vector3(95, 3.8, 118),
      new THREE.Vector3(158, 7.2, 52),
      new THREE.Vector3(145, 2.2, -40),
      new THREE.Vector3(78, -1.4, -108), // Mud bog basin
      new THREE.Vector3(-18, -1.0, -124), // Mud exit
      new THREE.Vector3(-115, 6.5, -88), // Rock crawl ridge
      new THREE.Vector3(-154, 4.2, -8), // Descent to river
      new THREE.Vector3(-118, -1.6, 68), // Shallow water ford
      new THREE.Vector3(-68, 1.8, 116),
    ]
  }

  private surfaceAtProgress(regionId: string, t: number): SurfaceId {
    if (regionId === 'sivaganga_pilot' || regionId === 'western_ghats_hill') return 'asphalt'
    if (t < 0.16) return 'dirt'
    if (t < 0.32) return 'gravel'
    if (t < 0.50) return 'mud'
    if (t < 0.66) return 'rock'
    if (t < 0.82) return 'water'
    return 'dirt'
  }

  private nearestNode(x: number, z: number): { node: SplineNode; idx: number; distSq: number } {
    let bestIdx = 0
    let bestD = Infinity
    for (let i = 0; i < this.nodes.length; i += 1) {
      const p = this.nodes[i].pos
      const dx = x - p.x
      const dz = z - p.z
      const d = dx * dx + dz * dz
      if (d < bestD) {
        bestD = d
        bestIdx = i
      }
    }
    return { node: this.nodes[bestIdx], idx: bestIdx, distSq: bestD }
  }

  /** Exact analytical height & surface query at any (x, z) — guarantees zero road/terrain gaps. */
  sample(x: number, z: number): RouteSample {
    const { node, idx } = this.nearestNode(x, z)
    const next = this.nodes[(idx + 1) % this.nodes.length]
    const prev = this.nodes[(idx - 1 + this.nodes.length) % this.nodes.length]

    // Refine projection along local spline segment for butter-smooth slope transitions
    const seg = new THREE.Vector3().subVectors(next.pos, prev.pos)
    const segLenSq = Math.max(0.0001, seg.x * seg.x + seg.z * seg.z)
    const relX = x - node.pos.x
    const relZ = z - node.pos.z
    const along = Math.max(-0.5, Math.min(0.5, (relX * seg.x + relZ * seg.z) / segLenSq))
    const roadPoint = node.pos.clone().addScaledVector(seg, along * 0.5)
    const distFromRoad = Math.hypot(x - roadPoint.x, z - roadPoint.z)

    // Blend seamlessly from road height into surrounding landscape hills/valleys
    const blendStart = this.roadHalfWidth + 1.2
    const blendSpan = this.region.id === 'western_ghats_hill' ? 18 : 26
    const u = Math.max(0, Math.min(1, (distFromRoad - blendStart) / blendSpan))
    const smooth = u * u * (3 - 2 * u)

    const envHeight = this.outerTerrainOffset(x, z)
    const height = roadPoint.y + envHeight * smooth

    // Compute terrain normal via finite difference
    const eps = 0.6
    const hx = this.rawHeight(x + eps, z) - this.rawHeight(x - eps, z)
    const hz = this.rawHeight(x, z + eps) - this.rawHeight(x, z - eps)
    const normal = new THREE.Vector3(-hx, 2 * eps, -hz).normalize()

    let surface: SurfaceId = node.surface
    if (distFromRoad > this.roadHalfWidth + 0.5) {
      surface = this.region.id === 'western_ghats_hill' ? 'gravel' : 'dirt'
    }

    const elevationScale = this.region.id === 'western_ghats_hill' ? 5.8 : 1.0
    const elevationM = Math.round(this.baseElevationM + height * elevationScale)

    return {
      height,
      normal,
      surface,
      distFromRoad,
      roadPoint,
      roadTangent: node.tangent,
      progress: node.t,
      elevationM,
      nearestIdx: idx,
    }
  }

  private rawHeight(x: number, z: number): number {
    const { node, idx } = this.nearestNode(x, z)
    const next = this.nodes[(idx + 1) % this.nodes.length]
    const prev = this.nodes[(idx - 1 + this.nodes.length) % this.nodes.length]
    const segX = next.pos.x - prev.pos.x
    const segY = next.pos.y - prev.pos.y
    const segZ = next.pos.z - prev.pos.z
    const segLenSq = Math.max(0.0001, segX * segX + segZ * segZ)
    const along = Math.max(-0.5, Math.min(0.5, ((x - node.pos.x) * segX + (z - node.pos.z) * segZ) / segLenSq))
    const rx = node.pos.x + segX * along * 0.5
    const ry = node.pos.y + segY * along * 0.5
    const rz = node.pos.z + segZ * along * 0.5
    const dist = Math.hypot(x - rx, z - rz)
    const blendStart = this.roadHalfWidth + 1.2
    const blendSpan = this.region.id === 'western_ghats_hill' ? 18 : 26
    const u = Math.max(0, Math.min(1, (dist - blendStart) / blendSpan))
    const smooth = u * u * (3 - 2 * u)
    return ry + this.outerTerrainOffset(x, z) * smooth
  }

  private outerTerrainOffset(x: number, z: number): number {
    if (this.region.id === 'sivaganga_pilot') {
      return Math.sin(x * 0.022) * Math.cos(z * 0.022) * 2.2 + Math.sin((x + z) * 0.011) * 1.4
    }
    if (this.region.id === 'western_ghats_hill') {
      // Dramatic mountain peaks inside and deep valley drops outside
      const r = Math.hypot(x, z)
      const valley = r > 138 ? -16 * Math.min(1, (r - 138) / 85) : 14 * Math.max(0, 1 - r / 110)
      return valley + Math.sin(x * 0.03) * Math.cos(z * 0.028) * 6.5
    }
    return Math.sin(x * 0.032) * Math.cos(z * 0.029) * 5.2 + Math.sin(x * 0.016 - z * 0.014) * 3.0
  }

  getSpawnTransform(spawnId: string): { position: THREE.Vector3; yaw: number } {
    const sp = this.region.spawns.find(s => s.id === spawnId) ?? this.region.spawns[0]
    const t = sp ? sp.t : 0
    const idx = Math.floor(t * this.nodes.length) % this.nodes.length
    const n = this.nodes[idx]
    // Forward direction is -Z when yaw=0: forward = (-sin(yaw), 0, -cos(yaw))
    const yaw = Math.atan2(-n.tangent.x, -n.tangent.z)
    return { position: new THREE.Vector3(n.pos.x, n.pos.y + 0.05, n.pos.z), yaw }
  }

  getNearestSafeRecovery(pos: THREE.Vector3): { position: THREE.Vector3; yaw: number } {
    const { node } = this.nearestNode(pos.x, pos.z)
    const yaw = Math.atan2(-node.tangent.x, -node.tangent.z)
    return { position: new THREE.Vector3(node.pos.x, node.pos.y + 0.15, node.pos.z), yaw }
  }

  private buildTerrainMesh(): void {
    const span = 520
    const segs = 110
    const geo = new THREE.PlaneGeometry(span, span, segs, segs)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const col = new THREE.Color()

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = this.rawHeight(x, z)
      // Drop terrain slightly beneath the road surface so the road ribbon never z-fights!
      const { distSq } = this.nearestNode(x, z)
      const underRoad = distSq < (this.roadHalfWidth + 1.1) ** 2 ? -0.14 : 0
      pos.setY(i, h + underRoad)

      if (this.region.id === 'sivaganga_pilot') {
        // Warm Tamil Nadu red-earth & tropical greenery palette
        const n = 0.5 + 0.5 * Math.sin(x * 0.05) * Math.cos(z * 0.05)
        col.set(n > 0.45 ? '#9c5a3c' : '#577548')
      } else if (this.region.id === 'western_ghats_hill') {
        col.set(h > 28 ? '#3d6347' : h > 10 ? '#4d7348' : '#5b6e49')
      } else {
        col.set(h < -0.5 ? '#5c4637' : '#9c5638')
      }
      colors[i * 3] = col.r
      colors[i * 3 + 1] = col.g
      colors[i * 3 + 2] = col.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    this.worldGroup.add(mesh)
  }

  private buildRoadRibbon(): void {
    const n = this.nodes.length
    const hw = this.roadHalfWidth
    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const indices: number[] = []
    let accLen = 0

    const surfaceColor = (s: SurfaceId): THREE.Color => {
      switch (s) {
        case 'asphalt': return new THREE.Color('#ffffff')
        case 'dirt': return new THREE.Color('#c87950')
        case 'gravel': return new THREE.Color('#b5aea6')
        case 'mud': return new THREE.Color('#5a4032')
        case 'rock': return new THREE.Color('#8e8a84')
        case 'water': return new THREE.Color('#5fa7b8')
      }
    }

    for (let i = 0; i <= n; i += 1) {
      const node = this.nodes[i % n]
      if (i > 0) accLen += node.pos.distanceTo(this.nodes[(i - 1) % n].pos)
      const left = node.pos.clone().addScaledVector(node.right, -hw)
      const right = node.pos.clone().addScaledVector(node.right, hw)
      const c = surfaceColor(node.surface)

      positions.push(left.x, left.y + 0.08, left.z, right.x, right.y + 0.08, right.z)
      uvs.push(0, accLen * 0.09, 1, accLen * 0.09)
      colors.push(c.r, c.g, c.b, c.r, c.g, c.b)

      if (i < n) {
        const base = i * 2
        // Counter-clockwise winding viewed from +Y so road normals point straight UP (0, +1, 0)
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
      }
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()

    const texKind = this.region.id === 'sivaganga_pilot' ? 'asphalt' : this.region.id === 'western_ghats_hill' ? 'hill_asphalt' : 'dirt'
    const tex = makeSurfaceTexture(texKind)
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      vertexColors: true,
      roughness: this.region.id === 'pachamalai_offroad' ? 0.92 : 0.82,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const road = new THREE.Mesh(geo, mat)
    road.receiveShadow = true
    this.worldGroup.add(road)
  }

  private buildSivagangaScenery(): void {
    // 1. Town roadside shopfronts, civic buildings & compound walls
    const palette = ['#e6ccb2', '#e9c89b', '#d4e2f4', '#f2d398', '#dfa48d', '#dce4e8']
    const awningColors = ['#0f766e', '#b45309', '#1d4ed8', '#9f1239']
    const facadeMats = palette.map((p, idx) =>
      new THREE.MeshStandardMaterial({
        map: makeBuildingFacadeTexture(p, awningColors[idx % awningColors.length]),
        roughness: 0.88,
      }),
    )
    const poleMat = new THREE.MeshStandardMaterial({ color: '#8d99ae', roughness: 0.85 })
    const wallMat = new THREE.MeshStandardMaterial({ color: '#d8cbb8', roughness: 0.9 })
    const signPoleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.75 })

    // Place town shopfronts & civic buildings along outer & inner sides with safe clearance
    for (let i = 4; i < this.nodes.length; i += 10) {
      const node = this.nodes[i]
      // Skip the Temple Gopuram Plaza zone (around t = 0.34 -> i ≈ 108)
      if (i >= 96 && i <= 122) continue
      const side = i % 20 === 4 ? 1 : -1
      const offset = this.roadHalfWidth + 10.6 + (i % 3) * 1.8
      const pos = node.pos.clone().addScaledVector(node.right, side * offset)
      const h = this.rawHeight(pos.x, pos.z)
      const w = 6.5 + (i % 4) * 1.8
      const d = 5.4 + (i % 3) * 1.2
      const bh = 4.2 + (i % 3) * 2.2

      const building = new THREE.Group()
      building.position.set(pos.x, h, pos.z)
      building.rotation.y = Math.atan2(node.tangent.x, node.tangent.z)

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(d, bh, w),
        facadeMats[i % facadeMats.length],
      )
      body.position.y = bh * 0.5
      body.castShadow = true
      body.receiveShadow = true
      building.add(body)

      // Parapet trim
      const parapet = new THREE.Mesh(
        new THREE.BoxGeometry(d + 0.3, 0.55, w + 0.3),
        new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.85 }),
      )
      parapet.position.y = bh + 0.25
      building.add(parapet)

      // Shop awning facing the road
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.18, w * 0.82),
        new THREE.MeshStandardMaterial({ color: awningColors[i % awningColors.length], roughness: 0.8 }),
      )
      awning.position.set(-side * (d * 0.5 + 0.7), 2.55, 0)
      awning.rotation.z = side * 0.22
      building.add(awning)

      this.worldGroup.add(building)
      this.obstacles.push({ x: pos.x, z: pos.z, radius: Math.max(w, d) * 0.52 })
    }

    // 2. Streetlamps & utility poles along the avenue
    for (let i = 0; i < this.nodes.length; i += 14) {
      const node = this.nodes[i]
      const side = i % 28 === 0 ? 1 : -1
      const p = node.pos.clone().addScaledVector(node.right, side * (this.roadHalfWidth + 1.9))
      const h = this.rawHeight(p.x, p.z)

      const lamp = new THREE.Group()
      lamp.position.set(p.x, h, p.z)
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 6.4, 8), poleMat)
      mast.position.y = 3.2
      mast.castShadow = true
      lamp.add(mast)

      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), poleMat)
      arm.position.set(-side * 0.7, 6.2, 0)
      lamp.rotation.y = Math.atan2(node.tangent.x, node.tangent.z)
      lamp.add(arm)

      const bulbMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#fbbf24', emissiveIntensity: 0.1, roughness: 0.4 })
      this.lampBulbs.push(bulbMat)
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.25), bulbMat)
      bulb.position.set(-side * 1.25, 6.08, 0)
      lamp.add(bulb)

      this.worldGroup.add(lamp)
      this.obstacles.push({ x: p.x, z: p.z, radius: 0.45 })
    }

    // 3. Tamil Nadu directional road signboards (Sivaganga / Temple Square / Karaikudi Link)
    const signs = [
      { idx: 6, title: 'SIVAGANGA', sub: 'TOWN CENTRE · SH-33', side: 1 },
      { idx: 102, title: 'TEMPLE SQUARE', sub: 'SLOW · 30 KM/H', side: 1 },
      { idx: 215, title: 'KARAIKUDI LINK', sub: 'PILOT CORRIDOR', side: -1 },
    ]
    for (const s of signs) {
      const node = this.nodes[s.idx % this.nodes.length]
      const p = node.pos.clone().addScaledVector(node.right, s.side * (this.roadHalfWidth + 2.5))
      const h = this.rawHeight(p.x, p.z)
      const g = new THREE.Group()
      g.position.set(p.x, h, p.z)
      g.rotation.y = Math.atan2(-node.tangent.x, -node.tangent.z)
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 8), signPoleMat)
      post.position.y = 1.8
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.3, 0.12),
        new THREE.MeshStandardMaterial({ map: makeSignTexture(s.title, s.sub), roughness: 0.7 }),
      )
      board.position.y = 3.2
      g.add(post, board)
      this.worldGroup.add(g)
      this.obstacles.push({ x: p.x, z: p.z, radius: 0.45 })
    }

    // 4. Temple Square low perimeter wall around the Gopuram site (node ~109)
    const tNode = this.nodes[109]
    const plaza = tNode.pos.clone().addScaledVector(tNode.right, 16)
    const plazaY = this.rawHeight(plaza.x, plaza.z)
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 16), wallMat)
    basePlinth.position.set(plaza.x, plazaY + 0.35, plaza.z)
    basePlinth.receiveShadow = true
    this.worldGroup.add(basePlinth)
    this.obstacles.push({ x: plaza.x, z: plaza.z, radius: 7.2 })
  }

  private buildHillScenery(): void {
    const postMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.75 })
    const railMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.65, metalness: 0.25 })
    const rockMat = new THREE.MeshStandardMaterial({ color: '#5c5955', roughness: 0.94 })
    const treeTrunk = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 })
    const treeLeaf = new THREE.MeshStandardMaterial({ color: '#2d5a3c', roughness: 0.88 })

    // Continuous cliffside guardrail posts + beams along outer edge
    for (let i = 0; i < this.nodes.length; i += 3) {
      const node = this.nodes[i]
      const next = this.nodes[(i + 3) % this.nodes.length]
      const p1 = node.pos.clone().addScaledVector(node.right, -(this.roadHalfWidth + 0.95))
      const p2 = next.pos.clone().addScaledVector(next.right, -(this.roadHalfWidth + 0.95))

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 0.24), postMat)
      post.position.set(p1.x, p1.y + 0.45, p1.z)
      this.worldGroup.add(post)

      const mid = p1.clone().add(p2).multiplyScalar(0.5)
      const len = p1.distanceTo(p2)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, len + 0.1), railMat)
      rail.position.set(mid.x, mid.y + 0.72, mid.z)
      rail.lookAt(p2.x, p2.y + 0.72, p2.z)
      this.worldGroup.add(rail)
    }

    // Numbered Hairpin chevron signs
    const hairpins = [
      { idx: 44, title: 'HAIRPIN 1', sub: 'STEEP CLIMB · LOW GEAR' },
      { idx: 88, title: 'HAIRPIN 2', sub: 'GHAT SWITCHBACK' },
      { idx: 126, title: 'HAIRPIN 3', sub: 'VALLEY VIEWPOINT · 560M' },
      { idx: 174, title: 'SUMMIT RIDGE', sub: 'ELEVATION 685M' },
      { idx: 242, title: 'DESCENT', sub: 'USE ENGINE BRAKING' },
    ]
    for (const hp of hairpins) {
      const node = this.nodes[hp.idx % this.nodes.length]
      const p = node.pos.clone().addScaledVector(node.right, this.roadHalfWidth + 2.4)
      const g = new THREE.Group()
      g.position.set(p.x, this.rawHeight(p.x, p.z), p.z)
      g.rotation.y = Math.atan2(-node.tangent.x, -node.tangent.z)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.4, 8), postMat)
      pole.position.y = 1.7
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 1.3, 0.12),
        new THREE.MeshStandardMaterial({ map: makeSignTexture(hp.title, hp.sub, '#ca8a04', '#0f172a'), roughness: 0.7 }),
      )
      board.position.y = 3.0
      g.add(pole, board)
      this.worldGroup.add(g)
      this.obstacles.push({ x: p.x, z: p.z, radius: 0.5 })
    }

    // Hill pines & rocky cliffs along the inner mountain face
    for (let i = 0; i < this.nodes.length; i += 5) {
      const node = this.nodes[i]
      const side = i % 10 === 0 ? 1 : -1
      const dist = side > 0 ? this.roadHalfWidth + 6.5 + (i % 4) * 2.4 : -(this.roadHalfWidth + 7.5 + (i % 3) * 3)
      const p = node.pos.clone().addScaledVector(node.right, dist)
      const h = this.rawHeight(p.x, p.z)

      if (side > 0 && i % 15 === 0) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2 + (i % 3), 0), rockMat)
        rock.position.set(p.x, h + 1.4, p.z)
        rock.scale.set(1.3, 0.95, 1.1)
        rock.castShadow = true
        rock.receiveShadow = true
        this.worldGroup.add(rock)
        this.obstacles.push({ x: p.x, z: p.z, radius: 3.1 })
      } else {
        const tree = new THREE.Group()
        tree.position.set(p.x, h, p.z)
        const s = 0.85 + (i % 5) * 0.18
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.34 * s, 3.2 * s, 7), treeTrunk)
        trunk.position.y = 1.6 * s
        const cone1 = new THREE.Mesh(new THREE.ConeGeometry(2.1 * s, 5.2 * s, 8), treeLeaf)
        cone1.position.y = 4.6 * s
        const cone2 = new THREE.Mesh(new THREE.ConeGeometry(1.5 * s, 4.0 * s, 8), treeLeaf)
        cone2.position.y = 7.2 * s
        cone1.castShadow = true
        tree.add(trunk, cone1, cone2)
        this.worldGroup.add(tree)
        if (Math.abs(dist) < this.corridorHalfWidth) this.obstacles.push({ x: p.x, z: p.z, radius: 0.9 })
      }
    }
  }

  private buildOffroadScenery(): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: '#6b655e', roughness: 0.95 })
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6c4932', roughness: 0.92 })

    // Zone warning signs matching the exact physical surface transitions
    const zoneSigns = [
      { idx: 4, title: 'TRAILHEAD', sub: 'RED DIRT · 4X4 ADVISED', bg: '#7c2d12' },
      { idx: 52, title: 'LOOSE GRAVEL', sub: 'REDUCED TYRE GRIP', bg: '#475569' },
      { idx: 104, title: 'DEEP MUD BOG', sub: 'KEEP MOMENTUM · 44% GRIP', bg: '#451a03' },
      { idx: 162, title: 'ROCK CRAWL', sub: 'HIGH CLEARANCE · SLOW', bg: '#3f3f46' },
      { idx: 214, title: 'WATER FORD', sub: 'SHALLOW CROSSING · 54% GRIP', bg: '#0e7490' },
    ]
    for (const s of zoneSigns) {
      const node = this.nodes[s.idx % this.nodes.length]
      const p = node.pos.clone().addScaledVector(node.right, this.roadHalfWidth + 2.6)
      const g = new THREE.Group()
      g.position.set(p.x, this.rawHeight(p.x, p.z), p.z)
      g.rotation.y = Math.atan2(-node.tangent.x, -node.tangent.z)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.3, 7), woodMat)
      pole.position.y = 1.65
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 1.35, 0.14),
        new THREE.MeshStandardMaterial({ map: makeSignTexture(s.title, s.sub, s.bg, '#f8fafc'), roughness: 0.78 }),
      )
      board.position.y = 3.0
      g.add(pole, board)
      this.worldGroup.add(g)
      this.obstacles.push({ x: p.x, z: p.z, radius: 0.5 })
    }

    // Translucent shallow water plane spanning the Water Ford zone (t: 0.66..0.82 -> nodes 211..262)
    const waterCenterNode = this.nodes[236]
    const waterGeo = new THREE.PlaneGeometry(78, 56)
    waterGeo.rotateX(-Math.PI / 2)
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#22a6b3',
      transparent: true,
      opacity: 0.58,
      roughness: 0.25,
      metalness: 0.08,
    })
    const water = new THREE.Mesh(waterGeo, waterMat)
    water.position.set(waterCenterNode.pos.x, waterCenterNode.pos.y + 0.24, waterCenterNode.pos.z)
    this.worldGroup.add(water)
    this.waterMeshes.push(water)

    // Roadside boulders & trail marker flags
    for (let i = 0; i < this.nodes.length; i += 8) {
      const node = this.nodes[i]
      const side = i % 16 === 0 ? 1 : -1
      const dist = this.roadHalfWidth + 3.2 + (i % 5) * 1.6
      const p = node.pos.clone().addScaledVector(node.right, side * dist)
      const h = this.rawHeight(p.x, p.z)
      const r = 1.1 + (i % 4) * 0.65
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat)
      rock.position.set(p.x, h + r * 0.45, p.z)
      rock.scale.set(1.2, 0.72, 1.0)
      rock.castShadow = true
      rock.receiveShadow = true
      this.worldGroup.add(rock)
      this.obstacles.push({ x: p.x, z: p.z, radius: r * 0.95 })
    }
  }

  /** Attach loaded GLB landmarks (Temple Gopuram & Coconut Palms) into the active region. */
  private attachLoadedScenery(): void {
    if (this.region.id === 'sivaganga_pilot') {
      if (this.templeTemplate && !this.worldGroup.getObjectByName('landmark_temple_gopuram')) {
        const tNode = this.nodes[109]
        const plaza = tNode.pos.clone().addScaledVector(tNode.right, 16)
        const inst = this.templeTemplate.clone(true)
        inst.name = 'landmark_temple_gopuram'
        inst.position.set(plaza.x, this.rawHeight(plaza.x, plaza.z) + 0.7, plaza.z)
        inst.rotation.y = Math.atan2(-tNode.right.x, -tNode.right.z)
        this.worldGroup.add(inst)
      }
      if (this.palmTemplate && !this.worldGroup.getObjectByName('scenery_palms')) {
        const group = new THREE.Group()
        group.name = 'scenery_palms'
        for (let i = 2; i < this.nodes.length; i += 12) {
          const node = this.nodes[i]
          const side = i % 24 === 2 ? -1 : 1
          const p = node.pos.clone().addScaledVector(node.right, side * (this.roadHalfWidth + 4.4))
          const palm = this.palmTemplate.clone(true)
          const s = 0.88 + (i % 4) * 0.12
          palm.scale.setScalar(s)
          palm.position.set(p.x, this.rawHeight(p.x, p.z) - 0.15, p.z)
          palm.rotation.y = (i * 1.7) % (Math.PI * 2)
          group.add(palm)
        }
        this.worldGroup.add(group)
      }
    } else if (this.region.id === 'pachamalai_offroad') {
      if (this.palmTemplate && !this.worldGroup.getObjectByName('scenery_palms')) {
        const group = new THREE.Group()
        group.name = 'scenery_palms'
        for (let i = 5; i < this.nodes.length; i += 18) {
          const node = this.nodes[i]
          const side = i % 36 === 5 ? 1 : -1
          const p = node.pos.clone().addScaledVector(node.right, side * (this.roadHalfWidth + 7.5))
          const palm = this.palmTemplate.clone(true)
          palm.scale.setScalar(0.95)
          palm.position.set(p.x, this.rawHeight(p.x, p.z) - 0.15, p.z)
          palm.rotation.y = (i * 2.1) % (Math.PI * 2)
          group.add(palm)
        }
        this.worldGroup.add(group)
      }
    }
  }

  private buildWaypoints(count: number): void {
    const ringGeo = new THREE.TorusGeometry(2.6, 0.14, 10, 28)
    const pylonGeo = new THREE.CylinderGeometry(0.14, 0.18, 3.2, 8)
    for (let i = 0; i < count; i += 1) {
      const t = (i + 0.65) / count
      const idx = Math.floor(t * this.nodes.length) % this.nodes.length
      const n = this.nodes[idx]
      const g = new THREE.Group()
      g.position.copy(n.pos)
      g.rotation.y = Math.atan2(n.tangent.x, n.tangent.z)

      const ringMat = new THREE.MeshStandardMaterial({
        color: '#14b8a6',
        emissive: '#0d9488',
        emissiveIntensity: 0.75,
        roughness: 0.35,
        transparent: true,
        opacity: 0.85,
      })
      const ring = new THREE.Mesh(ringGeo, ringMat)
      ring.position.y = 3.1
      ring.name = 'ring'

      const pMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 })
      const leftP = new THREE.Mesh(pylonGeo, pMat)
      leftP.position.set(-this.roadHalfWidth + 0.25, 1.6, 0)
      const rightP = new THREE.Mesh(pylonGeo, pMat)
      rightP.position.set(this.roadHalfWidth - 0.25, 1.6, 0)

      g.add(ring, leftP, rightP)
      this.worldGroup.add(g)
      this.waypoints.push({ index: i, t, position: n.pos.clone(), tangent: n.tangent.clone(), mesh: g })
    }
    this.setActiveWaypoint(0)
  }

  setActiveWaypoint(index: number): void {
    this.activeWaypointIndex = ((index % this.waypoints.length) + this.waypoints.length) % this.waypoints.length
    for (const wp of this.waypoints) {
      const isNext = wp.index === this.activeWaypointIndex
      const ring = wp.mesh.getObjectByName('ring') as THREE.Mesh | undefined
      if (ring) {
        ring.visible = isNext
        const mat = ring.material as THREE.MeshStandardMaterial
        mat.emissiveIntensity = isNext ? 1.15 : 0.15
      }
    }
  }

  getActiveWaypoint(): WaypointMarker | undefined {
    return this.waypoints[this.activeWaypointIndex]
  }

  /** Advance active waypoint index when the player drives through it. */
  checkWaypoint(pos: THREE.Vector3): boolean {
    const wp = this.getActiveWaypoint()
    if (!wp) return false
    const dx = pos.x - wp.position.x
    const dz = pos.z - wp.position.z
    if (dx * dx + dz * dz <= (this.roadHalfWidth + 2.4) ** 2) {
      this.setActiveWaypoint(this.activeWaypointIndex + 1)
      return true
    }
    return false
  }

  /** Minimap data for the HUD radar. */
  getMinimapData(carPos: THREE.Vector3, carYaw: number): {
    points: Array<{ x: number; z: number }>
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
    car: { x: number; z: number; yaw: number }
    target: { x: number; z: number } | null
  } {
    const wp = this.getActiveWaypoint()
    return {
      points: this.routeMinimapPoints,
      bounds: this.routeBounds,
      car: { x: carPos.x, z: carPos.z, yaw: carYaw },
      target: wp ? { x: wp.position.x, z: wp.position.z } : null,
    }
  }

  update(dt: number, focus: THREE.Vector3, time: number): void {
    // Keep shadow frustum centered around the car for crisp close shadows across large maps
    const wp = WEATHER_PRESETS[this.weather]
    this.sun.position.set(focus.x + wp.sunPos[0] * 0.65, focus.y + wp.sunPos[1] * 0.8, focus.z + wp.sunPos[2] * 0.65)
    this.sun.target.position.copy(focus)
    this.skyMesh.position.copy(focus)

    // Gentle active waypoint ring pulse
    const activeWp = this.getActiveWaypoint()
    if (activeWp) {
      const ring = activeWp.mesh.getObjectByName('ring')
      if (ring) ring.position.y = 3.1 + Math.sin(time * 3.0) * 0.25
    }

    // Gentle shimmer on water ford
    for (const w of this.waterMeshes) {
      w.position.y = this.nodes[236].pos.y + 0.24 + Math.sin(time * 2.2) * 0.03
    }

    // Animate 3D rain drops around the vehicle when in Rain preset
    if (this.rainMesh && this.rainMesh.visible) {
      for (let i = 0; i < this.rainDrops.length; i += 1) {
        const drop = this.rainDrops[i]
        drop.y -= drop.speed * dt
        if (drop.y < -2) {
          drop.y = 22 + Math.random() * 8
          drop.x = (Math.random() - 0.5) * 60
          drop.z = (Math.random() - 0.5) * 60
        }
        this.dummy.position.set(focus.x + drop.x, focus.y + drop.y, focus.z + drop.z)
        this.dummy.rotation.set(0.08, 0, 0.06)
        this.dummy.scale.set(1, 1, 1)
        this.dummy.updateMatrix()
        this.rainMesh.setMatrixAt(i, this.dummy.matrix)
      }
      this.rainMesh.instanceMatrix.needsUpdate = true
    }
  }

  getSurfaceInfo(id: SurfaceId) {
    return SURFACES[id]
  }
}
