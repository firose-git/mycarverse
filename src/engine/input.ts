/**
 * Unified driving input abstraction (M02): keyboard, gamepad and touch all feed one action state.
 * Gameplay reads `move` (x = steer right, y = throttle/brake), `look` and `held()/consume()`.
 */
export type Action =
  | 'handbrake'
  | 'gas'
  | 'brake'
  | 'shiftUp'
  | 'shiftDown'
  | 'camera'
  | 'reset'
  | 'lights'
  | 'horn'
  | 'pause'
  | 'confirm'
  | 'back'

export type InputMethod = 'keyboard' | 'gamepad' | 'touch'

const KEY_BINDINGS: Record<Action, string[]> = {
  handbrake: ['Space'],
  gas: [],
  brake: [],
  shiftUp: ['KeyE', 'ShiftLeft', 'ShiftRight'],
  shiftDown: ['KeyQ', 'ControlLeft'],
  camera: ['KeyC'],
  reset: ['KeyR'],
  lights: ['KeyL'],
  horn: ['KeyH'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  back: [],
}

const MOVE_KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
}

// Standard gamepad: A=0(handbrake/confirm), B=1(back), X=2(reset), Y=3(camera),
// LB=4(shiftDown), RB=5(shiftUp), LT=6(brake), RT=7(gas), Start=9(pause), L3=10(horn)
const PAD_BINDINGS: Record<Action, number[]> = {
  handbrake: [0],
  gas: [7],
  brake: [6],
  shiftUp: [5],
  shiftDown: [4],
  camera: [3],
  reset: [2],
  lights: [11],
  horn: [10],
  pause: [9],
  confirm: [0],
  back: [1],
}

export class Input {
  /** Driving intent in [-1, 1]: x = steer right, y = throttle (+) / brake-reverse (-). */
  readonly move = { x: 0, y: 0 }
  /** Camera look delta accumulated since last takeLook(). */
  readonly look = { x: 0, y: 0 }
  method: InputMethod = 'keyboard'
  /** Multiplies look deltas; settings screen writes it. */
  sensitivity = 1
  steeringSensitivity = 1
  invertY = false

  private keys = new Set<string>()
  private held_ = new Set<Action>()
  private pressed_ = new Set<Action>()
  private touchMove = { x: 0, y: 0 }
  private touchButtons = new Set<Action>()
  private padPrev: boolean[] = []
  private padIndex = -1
  private padId = ''
  private mouseDragging = false
  private lastMouse = { x: 0, y: 0 }
  private listeners: Array<() => void> = []

  constructor(canvas: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(
      target: Window | HTMLElement,
      type: K,
      fn: (e: WindowEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      if (!target || typeof target.addEventListener !== 'function') return
      target.addEventListener(type, fn as EventListener, opts)
      this.listeners.push(() => target.removeEventListener(type, fn as EventListener, opts))
    }

    on(window, 'keydown', e => {
      const typing = (e.target as HTMLElement | null)?.matches?.('input, textarea, select')
      if (typing && e.code !== 'Escape') return
      if (e.repeat) return
      this.keys.add(e.code)
      this.method = 'keyboard'
      for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
        if (codes.includes(e.code)) this.pressed_.add(action)
      }
      if (!typing && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault()
    })
    on(window, 'keyup', e => this.keys.delete(e.code))
    on(window, 'blur', () => {
      this.keys.clear()
      this.touchButtons.clear()
      this.touchMove.x = 0
      this.touchMove.y = 0
      this.mouseDragging = false
    })
    on(window, 'gamepaddisconnected', e => {
      if (e.gamepad.index === this.padIndex) this.resetPad()
    })
    // Allow smooth mouse-drag camera look in Chase & Garage Orbit modes without forcing pointer lock!
    on(canvas, 'mousedown', e => {
      if (e.button === 0 || e.button === 2) {
        this.mouseDragging = true
        this.lastMouse = { x: e.clientX, y: e.clientY }
      }
    })
    on(window, 'mouseup', () => {
      this.mouseDragging = false
    })
    on(window, 'mousemove', e => {
      if (document.pointerLockElement === canvas) {
        this.look.x += e.movementX * 0.0022
        this.look.y += e.movementY * 0.0022
      } else if (this.mouseDragging) {
        const dx = e.clientX - this.lastMouse.x
        const dy = e.clientY - this.lastMouse.y
        this.lastMouse = { x: e.clientX, y: e.clientY }
        this.look.x += dx * 0.0045
        this.look.y += dy * 0.0035
      }
    })
  }

  lockPointer(): void {
    // Driving simulator works best without trapping the mouse cursor so HUD quick buttons stay clickable.
  }

  unlockPointer(): void {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  setTouchMove(x: number, y: number): void {
    this.method = 'touch'
    this.touchMove.x = x
    this.touchMove.y = y
  }

  addTouchLook(dx: number, dy: number): void {
    this.method = 'touch'
    this.look.x += dx * 0.006
    this.look.y += dy * 0.005
  }

  setTouchButton(action: Action, down: boolean): void {
    this.method = 'touch'
    if (down && !this.touchButtons.has(action)) this.pressed_.add(action)
    if (down) this.touchButtons.add(action)
    else this.touchButtons.delete(action)
  }

  triggerAction(action: Action): void {
    this.pressed_.add(action)
  }

  private resetPad(): void {
    this.padPrev = []
    this.padIndex = -1
    this.padId = ''
  }

  update(frameSeconds = 1 / 60): void {
    const k = (codes: string[]) => codes.some(code => this.keys.has(code))
    let x = (k(MOVE_KEYS.right) ? 1 : 0) - (k(MOVE_KEYS.left) ? 1 : 0)
    let y = (k(MOVE_KEYS.up) ? 1 : 0) - (k(MOVE_KEYS.down) ? 1 : 0)

    this.held_.clear()
    for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
      if (k(codes)) this.held_.add(action)
    }
    for (const action of this.touchButtons) this.held_.add(action)

    // Touch pedals & floating joystick combine smoothly
    if (this.touchMove.x !== 0 || this.touchMove.y !== 0) {
      x = this.touchMove.x
      if (Math.abs(this.touchMove.y) > 0.12) y = this.touchMove.y
    }
    if (this.touchButtons.has('gas')) y = Math.max(y, 1)
    if (this.touchButtons.has('brake')) y = Math.min(y, -1)

    const pad = navigator.getGamepads?.().find(p => p && p.connected)
    if (pad) {
      if (pad.index !== this.padIndex || pad.id !== this.padId) this.padPrev = []
      this.padIndex = pad.index
      this.padId = pad.id
      const dead = (v: number) => (Math.abs(v) < 0.15 ? 0 : v)
      const lx = dead(pad.axes[0] ?? 0)
      const ly = dead(pad.axes[1] ?? 0)
      const rx = dead(pad.axes[2] ?? 0)
      const ry = dead(pad.axes[3] ?? 0)
      const rt = pad.buttons[7]?.value ?? 0
      const lt = pad.buttons[6]?.value ?? 0
      const padActive = lx !== 0 || ly !== 0 || rx !== 0 || ry !== 0 || rt > 0.05 || lt > 0.05 || pad.buttons.some(b => b.pressed)
      if (padActive) this.method = 'gamepad'
      const dx = (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0)
      const dy = (pad.buttons[12]?.pressed ? 1 : 0) - (pad.buttons[13]?.pressed ? 1 : 0)
      if (lx !== 0 || dx !== 0) x = dx || lx
      if (rt > 0.05 || lt > 0.05) y = rt - lt
      else if (ly !== 0 || dy !== 0) y = dy || -ly

      this.look.x += rx * 2.5 * frameSeconds
      this.look.y += ry * 2.2 * frameSeconds
      for (const [action, buttons] of Object.entries(PAD_BINDINGS) as [Action, number[]][]) {
        if (buttons.some(i => pad.buttons[i]?.pressed)) this.held_.add(action)
        if (buttons.some(i => pad.buttons[i]?.pressed && !this.padPrev[i])) this.pressed_.add(action)
      }
      this.padPrev = pad.buttons.map(b => b.pressed)
    } else {
      this.resetPad()
    }

    this.move.x = Math.max(-1, Math.min(1, x))
    this.move.y = Math.max(-1, Math.min(1, y))
  }

  held(action: Action): boolean {
    return this.held_.has(action)
  }

  pressed(action: Action): boolean {
    return this.pressed_.has(action)
  }

  consume(action: Action): boolean {
    return this.pressed_.delete(action)
  }

  takeLook(): { x: number; y: number } {
    const out = {
      x: this.look.x * this.sensitivity,
      y: this.look.y * this.sensitivity * (this.invertY ? -1 : 1),
    }
    this.look.x = 0
    this.look.y = 0
    return out
  }

  endFrame(): void {
    this.pressed_.clear()
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners = []
  }
}
