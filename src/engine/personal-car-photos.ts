export type PersonalCarPhoto = { name: string; type: string; blob: Blob }

type StoredPhotoSet = { id: string; photos: Record<string, PersonalCarPhoto> }

const DB_NAME = 'mycarsim-personal-car-photos'
const DB_VERSION = 2
const STORE = 'submissions'
const MODELS = 'models'

/** Stores actual user-selected image bytes outside localStorage, which is too small for photos. */
export class PersonalCarPhotoStore {
  private database?: Promise<IDBDatabase>

  private open(): Promise<IDBDatabase> {
    if (this.database) return this.database
    this.database = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('This browser does not support local photo storage.'))
        return
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(MODELS)) db.createObjectStore(MODELS, { keyPath: 'id' })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Could not open local photo storage.'))
    })
    return this.database
  }

  async save(id: string, files: Record<string, File>): Promise<void> {
    const db = await this.open()
    const photos: Record<string, PersonalCarPhoto> = {}
    for (const [slot, file] of Object.entries(files)) photos[slot] = { name: file.name, type: file.type, blob: file }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put({ id, photos } satisfies StoredPhotoSet)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Could not save the car photos.'))
      tx.onabort = () => reject(tx.error ?? new Error('Photo save was interrupted.'))
    })
  }

  async get(id: string): Promise<Record<string, PersonalCarPhoto> | null> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(id)
      request.onsuccess = () => resolve((request.result as StoredPhotoSet | undefined)?.photos ?? null)
      request.onerror = () => reject(request.error ?? new Error('Could not read saved car photos.'))
    })
  }

  async saveModel(id: string, glb: ArrayBuffer): Promise<void> {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MODELS, 'readwrite')
      tx.objectStore(MODELS).put({ id, glb })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Could not save the generated model on this device.'))
    })
  }

  async getModel(id: string): Promise<ArrayBuffer | null> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const request = db.transaction(MODELS, 'readonly').objectStore(MODELS).get(id)
      request.onsuccess = () => {
        const glb = (request.result as { glb?: ArrayBuffer } | undefined)?.glb
        resolve(glb ?? null)
      }
      request.onerror = () => reject(request.error ?? new Error('Could not read the generated model.'))
    })
  }

  async delete(id: string): Promise<void> {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      const stores = [STORE, ...(db.objectStoreNames.contains(MODELS) ? [MODELS] : [])]
      const tx = db.transaction(stores, 'readwrite')
      tx.objectStore(STORE).delete(id)
      if (stores.includes(MODELS)) tx.objectStore(MODELS).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Could not remove saved car photos.'))
    })
  }
}
