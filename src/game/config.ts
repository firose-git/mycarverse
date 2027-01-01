/**
 * All gameplay tuning in one place. Source defaults remain immutable for Tweak Reset and Save.
 */
export const DEFAULT_CONFIG = {
  vehicle: {
    /** Multiplier for per-vehicle engine torque (1.0 = blueprint spec). */
    engineScale: 1.0,
    /** Multiplier for braking deceleration. */
    brakeScale: 1.0,
    /** Multiplier for tyre grip across surfaces. */
    gripScale: 1.0,
    /** Multiplier for steering turn rate. */
    steeringScale: 1.0,
    /** Suspension visual travel responsiveness. */
    suspensionScale: 1.0,
  },
  camera: {
    distance: 6.8,
    height: 2.55,
    minPitch: 0.06,
    maxPitch: 0.85,
    follow: 9,
    fov: 62,
  },
  run: {
    /** Number of scenic route checkpoints placed around each loop. */
    waypoints: 10,
    /** Points awarded for clearing each route waypoint. */
    waypointPoints: 150,
    /** Bonus points for completing a full clean loop. */
    loopBonus: 1000,
  },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
