/**
 * Explicit asset table referencing stable Storage/CDN paths registered in `assets.lock.json`.
 * Partitioned into boot/title, route scenery, and garage vehicles for staged loading.
 */
export const ASSET_URLS = {
  favicon: '/manus-storage/public/game/sha256/7b872f996bca28a34d90bbe846016bc73804c0cba73536ae982b9a17bc1152df.png',
  vehicles: {
    kaveri_hatch: '/manus-storage/public/game/sha256/7f20a0c9d4722f1358936788074c54348d30392de65e997c31cbaabdf3ac9358.glb',
    nilgiri_4x4: '/manus-storage/public/game/sha256/17acafebbc55804f29398eb52ff31531e6fc4040cde151d2cd68207f5063d9e8.glb',
  },
  scenery: {
    temple_gopuram: '/manus-storage/public/game/sha256/ac37ffe41c07525eb3afa64afabf2cad5e5ee6e0702b6b6f780b171a2c15a127.glb',
    coconut_palm: '/manus-storage/public/game/sha256/ae5c068adf88addc68010301e30e13e1c141c7bf442e6f95da11b1a6bc01d51e.glb',
  },
} as const

export type VehicleAssetId = 'kaveri_hatch' | 'vaigai_suv' | 'nilgiri_4x4'

export function getVehicleAssetUrl(vehicleId: VehicleAssetId): string | undefined {
  if (vehicleId === 'vaigai_suv') return undefined
  return ASSET_URLS.vehicles[vehicleId]
}
