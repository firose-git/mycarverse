import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Input } from '../src/engine/input'

let listeners: Map<string, Set<(event: any) => void>>
let pads: Array<Gamepad | null>
let input: Input
const canvas = {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
} as unknown as HTMLCanvasElement

function pad(index = 0): Gamepad {
  return {
    index,
    id: `pad-${index}`,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  } as unknown as Gamepad
}
function button(p: Gamepad, index: number, down: boolean, value = down ? 1 : 0): void {
  ;(p.buttons as GamepadButton[])[index] = { pressed: down, touched: down, value }
}
function emit(type: string, event: any = {}): void {
  for (const listener of listeners.get(type) ?? []) listener(event)
}
function key(type: string, code: string, typing = false): void {
  emit(type, { code, repeat: false, target: { matches: () => typing }, preventDefault: vi.fn() })
}

beforeEach(() => {
  listeners = new Map()
  pads = [pad()]
  vi.stubGlobal('window', {
    addEventListener(type: string, listener: (event: any) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(listener)
    },
    removeEventListener(type: string, listener: (event: any) => void) {
      listeners.get(type)?.delete(listener)
    },
  })
  vi.stubGlobal('document', { pointerLockElement: null })
  vi.stubGlobal('navigator', { getGamepads: () => pads })
  input = new Input(canvas)
})
afterEach(() => {
  input.dispose()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('driving input abstraction', () => {
  it('maps WASD and arrow keys for throttle, brake and steering', () => {
    key('keydown', 'KeyW')
    key('keydown', 'KeyD')
    input.update()
    expect(input.move.y).toBe(1)
    expect(input.move.x).toBe(1)
    key('keyup', 'KeyW')
    key('keydown', 'KeyS')
    input.update()
    expect(input.move.y).toBe(-1)
  })

  it('buffers camera, reset, horn and gear shift presses until consumed', () => {
    key('keydown', 'KeyC')
    key('keydown', 'KeyR')
    key('keydown', 'KeyE')
    input.update()
    expect(input.consume('camera')).toBe(true)
    expect(input.consume('camera')).toBe(false)
    expect(input.consume('reset')).toBe(true)
    expect(input.consume('shiftUp')).toBe(true)
  })

  it('reads gamepad RT/LT analog triggers and steering stick', () => {
    const p = pads[0]!
    ;(p.axes as number[])[0] = 0.65
    button(p, 7, true, 0.8)
    button(p, 6, false, 0.1)
    input.update()
    expect(input.method).toBe('gamepad')
    expect(input.move.x).toBeCloseTo(0.65)
    expect(input.move.y).toBeCloseTo(0.7)
  })

  it('combines touch steering stick with touch gas and brake pedals', () => {
    input.setTouchMove(-0.5, 0)
    input.setTouchButton('gas', true)
    input.update()
    expect(input.method).toBe('touch')
    expect(input.move.x).toBeCloseTo(-0.5)
    expect(input.move.y).toBe(1)
    input.setTouchButton('gas', false)
    input.setTouchButton('brake', true)
    input.update()
    expect(input.move.y).toBe(-1)
  })
})
