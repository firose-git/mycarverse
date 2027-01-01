/** Browser client for a self-hosted Hunyuan3D-2.1 API. The bearer key is never written here. */

export const DEFAULT_HUNYUAN_ORIGIN = 'http://127.0.0.1:8081'

const EXTERIOR_SLOT_PRIORITY = ['front', 'left', 'right', 'rear', 'wheels'] as const
const KEY_PATTERN = /^[A-Za-z0-9._~-]{32,}$/

export type HunyuanJobState = 'processing' | 'texturing' | 'completed' | 'error'

export function hunyuanOrigin(): string {
  const configured = import.meta.env.VITE_HUNYUAN_API_BASE
  if (typeof configured === 'string' && configured.trim()) return configured.trim().replace(/\/$/, '')
  return DEFAULT_HUNYUAN_ORIGIN
}

/** Dev play calls the Vite proxy so the page origin does not need a CORS exception. */
export function hunyuanApiBase(): string {
  if (import.meta.env.DEV) return '/hunyuan-api'
  return hunyuanOrigin()
}

export function validateApiKey(key: string): string | null {
  if (!KEY_PATTERN.test(key.trim())) {
    return 'The local API key must be at least 32 URL-safe characters. It stays in this page until you reload and is not saved.'
  }
  return null
}

/** One image only. The released 2.1 worker does not accept a set of views. */
export function generationPayload(imageBase64: string): { image: string } {
  return { image: imageBase64 }
}

/** Pick the single exterior photo that may be sent. Interior slots are references only. */
export function chooseGenerationSlot(attached: Iterable<string>): string | null {
  const have = new Set(attached)
  for (const id of EXTERIOR_SLOT_PRIORITY) {
    if (have.has(id)) return id
  }
  return null
}

export function isExteriorSlot(slot: string): boolean {
  return (EXTERIOR_SLOT_PRIORITY as readonly string[]).includes(slot)
}

export function httpErrorMessage(status: number): string {
  switch (status) {
    case 401:
      return 'The local service rejected the API key.'
    case 404:
      return 'That generation job is not visible to this API key.'
    case 413:
      return 'That photo is too large for the local service. Use a smaller exterior image.'
    case 422:
      return 'The local service could not read that image. Use a JPEG, PNG, or WebP photo.'
    case 429:
      return 'The local queue is full. Wait a moment, then retry.'
    default:
      return `The local service returned HTTP ${status}.`
  }
}

export function jobStatusMessage(status: string | undefined): string {
  switch (status) {
    case 'processing':
      return 'Shape generation is running on your computer.'
    case 'texturing':
      return 'Painting the mesh on your computer.'
    case 'completed':
      return 'Model file received. Saving it on this device.'
    case 'error':
      return 'The local service reported a generation error. You can retry. Your photos are still on this device.'
    default:
      return 'Unexpected status from the local service.'
  }
}

export function decodeGlbBase64(modelBase64: string): Uint8Array {
  const cleaned = modelBase64.replace(/\s/g, '')
  let binary = ''
  try {
    binary = atob(cleaned)
  } catch {
    throw new Error('The local service returned a model that could not be read.')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i) & 0xff
  const isGlb = bytes.length >= 12 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46
  if (!isGlb) throw new Error('The local service did not return a GLB file.')
  return bytes
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type GenerationRequest = {
  base: string
  imageBase64: string
  apiKey?: string
  /** Dev proxy only: the server reads HUNYUAN_API_KEY and the page never receives it. */
  useEnvKey?: boolean
  fetchImpl?: FetchLike
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  deadlineMs?: number
  pollMs?: number
  onStatus?: (message: string) => void
}

function authHeaders(req: GenerationRequest): Record<string, string> {
  const key = req.apiKey?.trim()
  if (key) return { Authorization: `Bearer ${key}` }
  if (req.useEnvKey) return { 'X-Hunyuan-Use-Env-Key': '1' }
  return {}
}

async function readError(response: Response): Promise<string> {
  return httpErrorMessage(response.status)
}

export async function checkHunyuanHealth(base: string, fetchImpl: FetchLike = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl(`${base}/health`)
    if (!response.ok) return false
    const body = (await response.json()) as { status?: string }
    return body?.status === 'healthy'
  } catch {
    return false
  }
}

export async function runHunyuanGeneration(req: GenerationRequest): Promise<Uint8Array> {
  const fetchImpl = req.fetchImpl ?? fetch
  const sleep = req.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))
  const now = req.now ?? (() => Date.now())
  const deadline = now() + (req.deadlineMs ?? 30 * 60 * 1000)
  const pollMs = req.pollMs ?? 3000
  const headers: Record<string, string> = { ...authHeaders(req), 'Content-Type': 'application/json' }
  if (!headers.Authorization && !headers['X-Hunyuan-Use-Env-Key']) {
    throw new Error('Enter the local API key. It is kept in memory only and is not saved.')
  }

  req.onStatus?.('Sending one exterior photo to your local Hunyuan3D-2.1 service.')
  const submitted = await fetchImpl(`${req.base}/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify(generationPayload(req.imageBase64)),
  })
  if (!submitted.ok) throw new Error(await readError(submitted))
  const started = (await submitted.json()) as { uid?: string }
  if (!started.uid) throw new Error('The local service did not return a job id.')

  while (now() <= deadline) {
    const statusResponse = await fetchImpl(`${req.base}/status/${encodeURIComponent(started.uid)}`, {
      headers: authHeaders(req),
    })
    if (!statusResponse.ok) throw new Error(await readError(statusResponse))
    const body = (await statusResponse.json()) as { status?: string; model_base64?: string }
    req.onStatus?.(jobStatusMessage(body.status))
    if (body.status === 'completed') {
      if (!body.model_base64) throw new Error('The local service finished without a model file.')
      return decodeGlbBase64(body.model_base64)
    }
    if (body.status === 'error') throw new Error(jobStatusMessage('error'))
    if (body.status !== 'processing' && body.status !== 'texturing') {
      throw new Error(jobStatusMessage(body.status))
    }
    await sleep(pollMs)
  }
  throw new Error('Generation is still running. Leave the local service open and retry with the same key. The photo was not stored on a cloud server by this game.')
}
