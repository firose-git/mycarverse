import type { VehicleAssetId } from './assets-manifest'

export type DrivingModeId = 'location' | 'hill' | 'offroad'
export type SurfaceId = 'asphalt' | 'dirt' | 'gravel' | 'mud' | 'rock' | 'water'
export type WeatherId = 'morning' | 'afternoon' | 'dusk' | 'rain'
export type TransmissionMode = 'auto' | 'manual'
export type CameraModeId = 'chase' | 'cockpit' | 'bonnet'
export type Suitability = 'optimal' | 'good' | 'caution'

export type SurfaceSpec = {
  id: SurfaceId
  label: string
  /** Lateral and longitudinal tyre grip multiplier (1.0 = dry asphalt). */
  grip: number
  /** Rolling / hydrodynamic drag coefficient. */
  rollingResistance: number
  /** Suspension vertical roughness amplitude in metres. */
  bumpAmplitude: number
  /** Particle colour hex when tyres kick up debris. */
  particleColor: string
}

export const SURFACES: Record<SurfaceId, SurfaceSpec> = {
  asphalt: { id: 'asphalt', label: 'Asphalt', grip: 1.0, rollingResistance: 0.015, bumpAmplitude: 0.005, particleColor: '#94a3b8' },
  dirt: { id: 'dirt', label: 'Red Dirt', grip: 0.80, rollingResistance: 0.032, bumpAmplitude: 0.032, particleColor: '#c26d42' },
  gravel: { id: 'gravel', label: 'Loose Gravel', grip: 0.68, rollingResistance: 0.044, bumpAmplitude: 0.046, particleColor: '#a8a29e' },
  mud: { id: 'mud', label: 'Deep Mud', grip: 0.44, rollingResistance: 0.115, bumpAmplitude: 0.058, particleColor: '#5c4033' },
  rock: { id: 'rock', label: 'Rock Crawl', grip: 0.74, rollingResistance: 0.040, bumpAmplitude: 0.088, particleColor: '#78716c' },
  water: { id: 'water', label: 'Shallow Water', grip: 0.54, rollingResistance: 0.135, bumpAmplitude: 0.022, particleColor: '#7dd3fc' },
}

export type VehicleSetup = {
  id: VehicleAssetId
  displayName: string
  category: string
  tagline: string
  accentColor: string
  bodyFallbackColor: string
  /** Physical dimensions in metres. */
  length: number
  width: number
  height: number
  wheelbase: number
  trackWidth: number
  groundClearance: number
  /** Mass in kg. */
  mass: number
  /** Peak engine torque in Nm. */
  peakTorqueNm: number
  /** Top speed on flat asphalt in km/h. */
  maxSpeedKmh: number
  /** 5 forward gear ratios (1..5). */
  gearRatios: [number, number, number, number, number]
  reverseRatio: number
  /** Base tyre grip factor. */
  baseGrip: number
  /** Multiplier applied on non-asphalt surfaces (dirt/gravel/mud/rock/water). */
  offroadFactor: number
  /** Steering turn rate (rad/s) and return-to-centre rate. */
  steeringRate: number
  steeringReturn: number
  maxSteerAngle: number
  /** Suspension travel (m) and visual roll/pitch softness. */
  suspensionTravel: number
  suspensionStiffness: number
  /** Brake deceleration (m/s^2). */
  brakeDecel: number
  /** Pitch base multiplier for procedural engine synthesis. */
  engineToneHz: number
  /** Orientation correction yaw in radians applied to loaded GLB so nose points along -Z (forward). */
  modelYawOffset: number
  suitability: Record<DrivingModeId, Suitability>
}

export const VEHICLES: VehicleSetup[] = [
  {
    id: 'kaveri_hatch',
    displayName: 'Kaveri Swiftline',
    category: 'Compact Hatchback',
    tagline: 'Agile everyday Tamil Nadu city car tuned for town junctions and narrow streets.',
    accentColor: '#14b8a6',
    bodyFallbackColor: '#5ea8a7',
    length: 3.92,
    width: 1.74,
    height: 1.52,
    wheelbase: 2.48,
    trackWidth: 1.52,
    groundClearance: 0.17,
    mass: 1080,
    peakTorqueNm: 152,
    maxSpeedKmh: 132,
    gearRatios: [3.45, 2.08, 1.38, 1.02, 0.82],
    reverseRatio: 3.25,
    baseGrip: 1.08,
    offroadFactor: 0.74,
    steeringRate: 2.95,
    steeringReturn: 5.6,
    maxSteerAngle: 0.58,
    suspensionTravel: 0.18,
    suspensionStiffness: 1.12,
    brakeDecel: 18.5,
    engineToneHz: 62,
    modelYawOffset: Math.PI / 2,
    suitability: { location: 'optimal', hill: 'good', offroad: 'caution' },
  },
  {
    id: 'vaigai_suv',
    displayName: 'Vaigai Tourer',
    category: 'Family SUV / Crossover',
    tagline: 'Balanced highway & hill tourer with confident torque and poised suspension.',
    accentColor: '#38bdf8',
    bodyFallbackColor: '#25436e',
    length: 4.48,
    width: 1.88,
    height: 1.74,
    wheelbase: 2.74,
    trackWidth: 1.66,
    groundClearance: 0.22,
    mass: 1640,
    peakTorqueNm: 265,
    maxSpeedKmh: 146,
    gearRatios: [3.75, 2.25, 1.50, 1.08, 0.84],
    reverseRatio: 3.4,
    baseGrip: 1.04,
    offroadFactor: 0.94,
    steeringRate: 2.55,
    steeringReturn: 4.9,
    maxSteerAngle: 0.54,
    suspensionTravel: 0.25,
    suspensionStiffness: 0.96,
    brakeDecel: 17.0,
    engineToneHz: 50,
    modelYawOffset: Math.PI,
    suitability: { location: 'good', hill: 'optimal', offroad: 'good' },
  },
  {
    id: 'nilgiri_4x4',
    displayName: 'Nilgiri Trail 4x4',
    category: 'Rugged 4x4 Off-Roader',
    tagline: 'High-clearance low-range crawler built for mud bogs, rock ridges and water fords.',
    accentColor: '#f97316',
    bodyFallbackColor: '#b54534',
    length: 4.26,
    width: 1.92,
    height: 1.92,
    wheelbase: 2.62,
    trackWidth: 1.70,
    groundClearance: 0.28,
    mass: 1890,
    peakTorqueNm: 345,
    maxSpeedKmh: 122,
    gearRatios: [4.25, 2.58, 1.68, 1.18, 0.90],
    reverseRatio: 3.85,
    baseGrip: 0.99,
    offroadFactor: 1.24,
    steeringRate: 2.40,
    steeringReturn: 4.4,
    maxSteerAngle: 0.56,
    suspensionTravel: 0.34,
    suspensionStiffness: 0.82,
    brakeDecel: 16.0,
    engineToneHz: 42,
    modelYawOffset: Math.PI / 2,
    suitability: { location: 'good', hill: 'good', offroad: 'optimal' },
  },
]

export function getVehicleById(id: string): VehicleSetup {
  return VEHICLES.find(v => v.id === id) ?? VEHICLES[0]
}

/** Map a personal-car request to the closest available playable vehicle archetype. */
export function getPersonalCarProxyId(category: string): VehicleAssetId {
  const normalized = category.toLowerCase()
  if (normalized.includes('4x4') || normalized.includes('off-road') || normalized.includes('offroad')) return 'nilgiri_4x4'
  if (normalized.includes('suv') || normalized.includes('crossover')) return 'vaigai_suv'
  return 'kaveri_hatch'
}

export type SpawnSpec = {
  id: string
  name: string
  description: string
  /** Normalized route spline progress in [0, 1). */
  t: number
}

export type RegionSpec = {
  id: string
  mode: DrivingModeId
  name: string
  district: string
  summary: string
  status: 'playable' | 'planned'
  qualityLevel: 'L1 — Playable' | 'Planned'
  lengthKm: number
  difficulty: 'Relaxed' | 'Moderate' | 'Challenging'
  surfaceProfile: string
  packageVersion: string
  packageSizeMb: number
  checksum: string
  defaultInstalled: boolean
  spawns: SpawnSpec[]
}

export const REGIONS: RegionSpec[] = [
  // Location Driving
  {
    id: 'sivaganga_pilot',
    mode: 'location',
    name: 'Sivaganga Pilot Loop',
    district: 'Sivaganga District, Tamil Nadu',
    summary: 'Drivable pilot town loop inspired by Sivaganga with avenues, junctions, Dravidian temple gopuram landmark, roadside shopfronts, palms and red-earth surrounds.',
    status: 'playable',
    qualityLevel: 'L1 — Playable',
    lengthKm: 1.38,
    difficulty: 'Relaxed',
    surfaceProfile: 'Asphalt avenues, town junctions, red-earth shoulders',
    packageVersion: '1.0.0',
    packageSizeMb: 18.4,
    checksum: 'sha256:svg10-94c8a1',
    defaultInstalled: true,
    spawns: [
      { id: 'svg_town', name: 'Town Centre Avenue', description: 'Broad civic avenue approaching the central cross-junction.', t: 0.0 },
      { id: 'svg_temple', name: 'Temple Gopuram Arch', description: 'Cultural square beside the stepped Dravidian gopuram landmark.', t: 0.34 },
      { id: 'svg_link', name: 'Karaikudi Link Road', description: 'Sweeping palm-lined outer corridor with open sightlines.', t: 0.68 },
    ],
  },
  {
    id: 'karaikudi_planned',
    mode: 'location',
    name: 'Karaikudi Heritage Town',
    district: 'Sivaganga District, Tamil Nadu',
    summary: 'Future expansion package featuring Chettinad architecture corridors and local bypass roads.',
    status: 'planned',
    qualityLevel: 'Planned',
    lengthKm: 2.6,
    difficulty: 'Relaxed',
    surfaceProfile: 'Town asphalt & heritage lanes',
    packageVersion: '0.0.0',
    packageSizeMb: 28.0,
    checksum: 'pending',
    defaultInstalled: false,
    spawns: [],
  },
  {
    id: 'madurai_planned',
    mode: 'location',
    name: 'Madurai Outer Ring',
    district: 'Madurai District, Tamil Nadu',
    summary: 'Future district expansion package linking Sivaganga State Highway approaches.',
    status: 'planned',
    qualityLevel: 'Planned',
    lengthKm: 4.2,
    difficulty: 'Moderate',
    surfaceProfile: 'State highway & ring junctions',
    packageVersion: '0.0.0',
    packageSizeMb: 36.5,
    checksum: 'pending',
    defaultInstalled: false,
    spawns: [],
  },

  // Hill Driving
  {
    id: 'western_ghats_hill',
    mode: 'hill',
    name: 'Western Ghats Ascent',
    district: 'Tamil Nadu Ghat Corridor (Kodaikanal / Yercaud style)',
    summary: 'Prepared mountain ascent and descent featuring steep gradients, numbered hairpin bends, chevron guardrails, cliff drops and a summit ridge lookout.',
    status: 'playable',
    qualityLevel: 'L1 — Playable',
    lengthKm: 1.48,
    difficulty: 'Moderate',
    surfaceProfile: 'Mountain asphalt, steep inclines, hairpins (420 m – 685 m)',
    packageVersion: '1.0.0',
    packageSizeMb: 16.2,
    checksum: 'sha256:wgh10-31f7d2',
    defaultInstalled: true,
    spawns: [
      { id: 'hill_base', name: 'Foothill Checkpost', description: 'Steady approach before Hairpin 1 on the lower ghat climb.', t: 0.0 },
      { id: 'hill_mid', name: 'Hairpin 3 Viewpoint', description: 'Mid-ascent switchback terrace overlooking the valley.', t: 0.36 },
      { id: 'hill_summit', name: 'Summit Ridge Lookout', description: 'High elevation plateau before the technical descent.', t: 0.65 },
    ],
  },
  {
    id: 'valparai_planned',
    mode: 'hill',
    name: 'Valparai 40-Hairpin Ghat',
    district: 'Coimbatore District, Tamil Nadu',
    summary: 'Planned high-elevation tea estate switchback route for future release.',
    status: 'planned',
    qualityLevel: 'Planned',
    lengthKm: 5.4,
    difficulty: 'Challenging',
    surfaceProfile: 'Mountain asphalt & misty hairpins',
    packageVersion: '0.0.0',
    packageSizeMb: 42.0,
    checksum: 'pending',
    defaultInstalled: false,
    spawns: [],
  },

  // Mountain / Off-road Driving
  {
    id: 'pachamalai_offroad',
    mode: 'offroad',
    name: 'Red-Earth Off-Road Trail',
    district: 'Prepared Tamil Nadu Terrain Course',
    summary: 'Rugged obstacle loop with physically simulated red dirt, loose gravel, deep mud bog, rock crawl slabs, steep slopes and a shallow river ford.',
    status: 'playable',
    qualityLevel: 'L1 — Playable',
    lengthKm: 1.24,
    difficulty: 'Challenging',
    surfaceProfile: 'Dirt, Gravel, Deep Mud, Rock Crawl & Shallow Water Ford',
    packageVersion: '1.0.0',
    packageSizeMb: 15.8,
    checksum: 'sha256:off10-77a2e9',
    defaultInstalled: true,
    spawns: [
      { id: 'off_camp', name: 'Trailhead Basecamp', description: 'Compacted red dirt launch straight into the gravel climb.', t: 0.0 },
      { id: 'off_mud', name: 'Mud Bog Approach', description: 'Low-grip wet mud section testing momentum and 4x4 traction.', t: 0.38 },
      { id: 'off_ford', name: 'River Ford Crossing', description: 'Shallow rocky water crossing leading to the boulder ridge.', t: 0.72 },
    ],
  },
  {
    id: 'kolli_planned',
    mode: 'offroad',
    name: 'Kolli Quarry Ridge',
    district: 'Namakkal District, Tamil Nadu',
    summary: 'Planned rocky quarry and forest mud-track package for future expansion.',
    status: 'planned',
    qualityLevel: 'Planned',
    lengthKm: 3.1,
    difficulty: 'Challenging',
    surfaceProfile: 'Quarry rock, ruts & stream beds',
    packageVersion: '0.0.0',
    packageSizeMb: 29.5,
    checksum: 'pending',
    defaultInstalled: false,
    spawns: [],
  },
]

export function getRegionById(id: string): RegionSpec {
  return REGIONS.find(r => r.id === id && r.status === 'playable') ?? REGIONS[0]
}

export function getRegionsByMode(mode: DrivingModeId): RegionSpec[] {
  return REGIONS.filter(r => r.mode === mode)
}

export type WeatherPreset = {
  id: WeatherId
  label: string
  skyTop: string
  skyHorizon: string
  fogColor: string
  fogNear: number
  fogFar: number
  sunColor: string
  sunIntensity: number
  sunPos: [number, number, number]
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  wetGripFactor: number
  headlightsRecommended: boolean
  rainIntensity: number
}

export const WEATHER_PRESETS: Record<WeatherId, WeatherPreset> = {
  morning: {
    id: 'morning',
    label: 'Bright Morning',
    skyTop: '#2b6cb0',
    skyHorizon: '#bae6fd',
    fogColor: '#cfe8f7',
    fogNear: 95,
    fogFar: 360,
    sunColor: '#fff5e0',
    sunIntensity: 2.1,
    sunPos: [85, 95, 55],
    hemiSky: '#a5d8ff',
    hemiGround: '#6b4f3a',
    hemiIntensity: 0.72,
    wetGripFactor: 1.0,
    headlightsRecommended: false,
    rainIntensity: 0,
  },
  afternoon: {
    id: 'afternoon',
    label: 'Golden Afternoon',
    skyTop: '#1e3a5f',
    skyHorizon: '#f6b26b',
    fogColor: '#e8b98a',
    fogNear: 80,
    fogFar: 320,
    sunColor: '#ffbe76',
    sunIntensity: 2.25,
    sunPos: [-110, 48, 70],
    hemiSky: '#ffd8a8',
    hemiGround: '#593d2b',
    hemiIntensity: 0.65,
    wetGripFactor: 1.0,
    headlightsRecommended: false,
    rainIntensity: 0,
  },
  dusk: {
    id: 'dusk',
    label: 'Evening Dusk',
    skyTop: '#0b132b',
    skyHorizon: '#3a506b',
    fogColor: '#1c2541',
    fogNear: 55,
    fogFar: 220,
    sunColor: '#8ecae6',
    sunIntensity: 0.68,
    sunPos: [-70, 26, -60],
    hemiSky: '#3b5178',
    hemiGround: '#1b2030',
    hemiIntensity: 0.45,
    wetGripFactor: 1.0,
    headlightsRecommended: true,
    rainIntensity: 0,
  },
  rain: {
    id: 'rain',
    label: 'Light Rain',
    skyTop: '#2a3749',
    skyHorizon: '#64748b',
    fogColor: '#5b6b7e',
    fogNear: 48,
    fogFar: 210,
    sunColor: '#cbd5e1',
    sunIntensity: 1.15,
    sunPos: [40, 80, 40],
    hemiSky: '#94a3b8',
    hemiGround: '#3d4248',
    hemiIntensity: 0.62,
    wetGripFactor: 0.84,
    headlightsRecommended: true,
    rainIntensity: 1,
  },
}

export type PhotoSlot = {
  id: string
  label: string
  required: boolean
  tip: string
}

export const PERSONAL_CAR_PHOTO_SLOTS: PhotoSlot[] = [
  { id: 'front', label: 'Front View', required: true, tip: 'Full front centred in good daylight' },
  { id: 'rear', label: 'Rear View', required: true, tip: 'Full rear; avoid legible private plates' },
  { id: 'left', label: 'Left Side', required: true, tip: 'Full left profile, level camera' },
  { id: 'right', label: 'Right Side', required: true, tip: 'Full right profile, level camera' },
  { id: 'dashboard', label: 'Dashboard', required: true, tip: 'Clear instrument cluster & console' },
  { id: 'steering', label: 'Steering Wheel', required: true, tip: 'Wheel, stalks & centre boss' },
  { id: 'interior', label: 'Interior Overview', required: true, tip: 'Front seats & cabin layout' },
  { id: 'wheels', label: 'Wheels & Details', required: false, tip: 'Optional alloy, tyre & trim close-ups' },
]

export const MODE_CARDS: Array<{ id: DrivingModeId; title: string; subtitle: string; summary: string; badge: string }> = [
  {
    id: 'location',
    title: 'Location Driving',
    subtitle: 'Sivaganga Pilot Region · Tamil Nadu',
    summary: 'Drive real-world-inspired Tamil Nadu town avenues, junctions, temple landmarks and roadside shops.',
    badge: '1 PLAYABLE · 2 PLANNED',
  },
  {
    id: 'hill',
    title: 'Hill Driving',
    subtitle: 'Western Ghats Mountain Ascent',
    summary: 'Climb steep ghat gradients, navigate numbered hairpin bends, cliff barriers and summit lookouts.',
    badge: '1 PLAYABLE · 1 PLANNED',
  },
  {
    id: 'offroad',
    title: 'Mountain / Off-Road',
    subtitle: 'Prepared Multi-Surface Terrain',
    summary: 'Test traction across red dirt, loose gravel, deep mud bogs, rock ridges and a shallow river ford.',
    badge: '1 PLAYABLE · 1 PLANNED',
  },
]
