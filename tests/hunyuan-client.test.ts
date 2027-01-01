import { describe, expect, it } from 'vitest'
import {
  chooseGenerationSlot,
  decodeGlbBase64,
  generationPayload,
  httpErrorMessage,
  isExteriorSlot,
  runHunyuanGeneration,
  validateApiKey,
} from '../src/engine/hunyuan-client'

const KEY = 'a'.repeat(32)

function glbBase64(): string {
  const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0])
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

describe('local Hunyuan3D personal-car client', () => {
  it('sends exactly one image and ignores interior reference photos', () => {
    expect(generationPayload('abc')).toEqual({ image: 'abc' })
    expect(Object.keys(generationPayload('abc'))).toEqual(['image'])
    expect(chooseGenerationSlot(['dashboard', 'steering', 'interior', 'rear'])).toBe('rear')
    expect(chooseGenerationSlot(['interior', 'front', 'left'])).toBe('front')
    expect(chooseGenerationSlot(['dashboard', 'steering'])).toBeNull()
    expect(isExteriorSlot('front')).toBe(true)
    expect(isExteriorSlot('dashboard')).toBe(false)
  })

  it('rejects short keys and never echoes a key in HTTP errors', () => {
    expect(validateApiKey('short')).toMatch(/not saved/)
    expect(validateApiKey(KEY)).toBeNull()
    const message = httpErrorMessage(401)
    expect(message).not.toContain(KEY)
    expect(message).not.toContain('Bearer')
  })

  it('polls until the service returns a GLB and keeps the bearer header off the body', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      if (url.endsWith('/send')) {
        return new Response(JSON.stringify({ uid: 'job-1' }), { status: 200 })
      }
      const polls = calls.filter(call => call.url.includes('/status/')).length
      if (polls === 1) return new Response(JSON.stringify({ status: 'processing' }), { status: 200 })
      if (polls === 2) return new Response(JSON.stringify({ status: 'texturing' }), { status: 200 })
      return new Response(JSON.stringify({ status: 'completed', model_base64: glbBase64() }), { status: 200 })
    }
    const notes: string[] = []
    const model = await runHunyuanGeneration({
      base: 'http://127.0.0.1:8081',
      apiKey: KEY,
      imageBase64: 'photo',
      fetchImpl,
      sleep: async () => undefined,
      pollMs: 0,
      onStatus: message => notes.push(message),
    })
    expect(model[0]).toBe(0x67)
    expect(String(calls[0].init?.body)).toBe(JSON.stringify({ image: 'photo' }))
    expect(new Headers(calls[0].init?.headers).get('Authorization')).toBe(`Bearer ${KEY}`)
    expect(notes.some(note => note.includes('Painting'))).toBe(true)
    expect(JSON.stringify(calls)).not.toContain('dashboard')
  })

  it('stops on auth failure without treating the body as a model', async () => {
    const fetchImpl = async () => new Response('nope', { status: 401 })
    await expect(runHunyuanGeneration({
      base: 'http://127.0.0.1:8081',
      apiKey: KEY,
      imageBase64: 'photo',
      fetchImpl,
      sleep: async () => undefined,
    })).rejects.toThrow(/rejected the API key/)
  })

  it('decodes a GLB and rejects a non-model payload', () => {
    expect(decodeGlbBase64(glbBase64())[0]).toBe(0x67)
    expect(() => decodeGlbBase64(btoa('not-a-glb!!'))).toThrow(/GLB/)
  })
})
