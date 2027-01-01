import type { SurfaceId } from '../game/catalog'

/**
 * Automotive Web Audio engine (FR-009):
 * - Independent gain buses: Master, Engine, Environment, Interface + Mute
 * - Continuous RPM & throttle-load responsive dual-oscillator engine synth
 * - Surface-aware filtered-noise tyre & water audio (asphalt, dirt, gravel, mud, rock, water)
 * - Dual-tone horn, gear shift click, handbrake ratchet, collision thud, waypoint chime & UI clicks
 */
export type Sfx = 'ui' | 'shift' | 'collision' | 'waypoint' | 'loop' | 'horn' | 'handbrake' | 'reset'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private engineBus: GainNode
  private envBus: GainNode
  private uiBus: GainNode
  private buffers = new Map<string, AudioBuffer>()

  // Continuous driving synth nodes
  private drivingActive = false
  private oscMain?: OscillatorNode
  private oscSub?: OscillatorNode
  private engineFilter?: BiquadFilterNode
  private engineGain?: GainNode
  private tyreNoise?: AudioBufferSourceNode
  private tyreFilter?: BiquadFilterNode
  private tyreGain?: GainNode
  private rainNoise?: AudioBufferSourceNode
  private rainFilter?: BiquadFilterNode
  private rainGain?: GainNode

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.engineBus = this.ctx.createGain()
    this.envBus = this.ctx.createGain()
    this.uiBus = this.ctx.createGain()
    this.engineBus.connect(this.master)
    this.envBus.connect(this.master)
    this.uiBus.connect(this.master)
    this.master.connect(this.ctx.destination)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  /** Set independent volumes in 0..1 (Master, Engine, Environment, Interface). */
  setVolumes(master: number, engine: number, environment: number, ui: number, muted = false): void {
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(muted ? 0 : master, t, 0.04)
    this.engineBus.gain.setTargetAtTime(engine * 0.55, t, 0.05)
    this.envBus.gain.setTargetAtTime(environment * 0.55, t, 0.05)
    this.uiBus.gain.setTargetAtTime(ui * 0.7, t, 0.05)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.connect(bus === 'music' ? this.envBus : this.uiBus)
    src.start()
    return src
  }

  private createNoiseBuffer(): AudioBuffer {
    const len = this.ctx.sampleRate * 2
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < len; i += 1) ch[i] = Math.random() * 2 - 1
    return buf
  }

  startDrivingSynth(): void {
    if (this.drivingActive) return
    this.drivingActive = true
    const t = this.ctx.currentTime

    // Engine fundamental + exhaust sub-harmonic
    this.oscMain = this.ctx.createOscillator()
    this.oscSub = this.ctx.createOscillator()
    this.engineFilter = this.ctx.createBiquadFilter()
    this.engineGain = this.ctx.createGain()

    this.oscMain.type = 'sawtooth'
    this.oscSub.type = 'triangle'
    this.oscMain.frequency.setValueAtTime(55, t)
    this.oscSub.frequency.setValueAtTime(27.5, t)

    this.engineFilter.type = 'lowpass'
    this.engineFilter.frequency.setValueAtTime(240, t)
    this.engineFilter.Q.setValueAtTime(2.2, t)

    this.engineGain.gain.setValueAtTime(0.0001, t)
    this.oscMain.connect(this.engineFilter)
    this.oscSub.connect(this.engineFilter)
    this.engineFilter.connect(this.engineGain).connect(this.engineBus)
    this.oscMain.start(t)
    this.oscSub.start(t)

    // Surface tyre noise
    const noise = this.createNoiseBuffer()
    this.tyreNoise = this.ctx.createBufferSource()
    this.tyreNoise.buffer = noise
    this.tyreNoise.loop = true
    this.tyreFilter = this.ctx.createBiquadFilter()
    this.tyreFilter.type = 'bandpass'
    this.tyreFilter.frequency.setValueAtTime(420, t)
    this.tyreFilter.Q.setValueAtTime(1.2, t)
    this.tyreGain = this.ctx.createGain()
    this.tyreGain.gain.setValueAtTime(0.0001, t)
    this.tyreNoise.connect(this.tyreFilter).connect(this.tyreGain).connect(this.envBus)
    this.tyreNoise.start(t)

    // Ambient breeze / rain bed
    this.rainNoise = this.ctx.createBufferSource()
    this.rainNoise.buffer = noise
    this.rainNoise.loop = true
    this.rainFilter = this.ctx.createBiquadFilter()
    this.rainFilter.type = 'lowpass'
    this.rainFilter.frequency.setValueAtTime(650, t)
    this.rainGain = this.ctx.createGain()
    this.rainGain.gain.setValueAtTime(0.0001, t)
    this.rainNoise.connect(this.rainFilter).connect(this.rainGain).connect(this.envBus)
    this.rainNoise.start(t)
  }

  stopDrivingSynth(): void {
    if (!this.drivingActive) return
    this.drivingActive = false
    const t = this.ctx.currentTime
    this.engineGain?.gain.setTargetAtTime(0.0001, t, 0.05)
    this.tyreGain?.gain.setTargetAtTime(0.0001, t, 0.05)
    this.rainGain?.gain.setTargetAtTime(0.0001, t, 0.05)
    const nodes = [this.oscMain, this.oscSub, this.tyreNoise, this.rainNoise]
    window.setTimeout(() => {
      for (const n of nodes) {
        try {
          n?.stop()
        } catch {
          // ignore already stopped
        }
      }
    }, 180)
    this.oscMain = undefined
    this.oscSub = undefined
    this.tyreNoise = undefined
    this.rainNoise = undefined
  }

  /** Update continuous engine & surface sound from live vehicle telemetry. */
  updateDriving(params: {
    active: boolean
    rpm: number
    throttle: number
    speedKmh: number
    slip: number
    surface: SurfaceId
    baseHz: number
    rainIntensity: number
  }): void {
    if (!this.drivingActive || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    if (!params.active) {
      this.engineGain?.gain.setTargetAtTime(0.0001, t, 0.08)
      this.tyreGain?.gain.setTargetAtTime(0.0001, t, 0.08)
      this.rainGain?.gain.setTargetAtTime(0.0001, t, 0.12)
      return
    }

    const rpmNorm = Math.max(0, Math.min(1, (params.rpm - 800) / 5800))
    const freq = params.baseHz * (0.85 + rpmNorm * 2.55)
    this.oscMain?.frequency.setTargetAtTime(freq, t, 0.04)
    this.oscSub?.frequency.setTargetAtTime(freq * 0.5, t, 0.04)
    this.engineFilter?.frequency.setTargetAtTime(190 + rpmNorm * 820 + params.throttle * 340, t, 0.05)
    const engLevel = 0.065 + rpmNorm * 0.12 + params.throttle * 0.09
    this.engineGain?.gain.setTargetAtTime(engLevel, t, 0.05)

    // Surface-specific tyre & road signature
    const spdNorm = Math.min(1, params.speedKmh / 90)
    let fHz = 360
    let q = 1.1
    let surfGain = 0.09
    switch (params.surface) {
      case 'asphalt': fHz = 320 + spdNorm * 260; q = 0.9; surfGain = 0.07; break
      case 'dirt': fHz = 520 + spdNorm * 350; q = 1.2; surfGain = 0.14; break
      case 'gravel': fHz = 1100 + spdNorm * 700; q = 1.8; surfGain = 0.20; break
      case 'mud': fHz = 240 + spdNorm * 160; q = 2.0; surfGain = 0.19; break
      case 'rock': fHz = 420 + spdNorm * 280; q = 1.6; surfGain = 0.16; break
      case 'water': fHz = 1650 + spdNorm * 950; q = 0.7; surfGain = 0.26; break
    }
    if (params.slip > 0.35 && params.surface === 'asphalt') {
      fHz = 1480
      q = 4.2
      surfGain = 0.18
    }
    this.tyreFilter?.frequency.setTargetAtTime(fHz, t, 0.06)
    this.tyreFilter?.Q.setTargetAtTime(q, t, 0.06)
    const tyreLevel = spdNorm > 0.02 || params.slip > 0.25 ? Math.min(0.32, (spdNorm * 0.7 + params.slip * 0.6) * surfGain) : 0.0001
    this.tyreGain?.gain.setTargetAtTime(tyreLevel, t, 0.06)

    // Ambient breeze or rain patter
    const ambFreq = params.rainIntensity > 0 ? 1500 : 380
    const ambGain = params.rainIntensity > 0 ? 0.095 : 0.022
    this.rainFilter?.frequency.setTargetAtTime(ambFreq, t, 0.15)
    this.rainGain?.gain.setTargetAtTime(ambGain, t, 0.15)
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const tone = (
      freq: number,
      end: number,
      dur: number,
      type: OscillatorType,
      vol: number,
      bus: GainNode,
      delay = 0,
    ) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(bus)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.04)
    }
    switch (name) {
      case 'ui':
        tone(680, 740, 0.055, 'triangle', 0.16, this.uiBus)
        break
      case 'shift':
        tone(220, 120, 0.065, 'square', 0.09, this.engineBus)
        break
      case 'handbrake':
        tone(340, 520, 0.07, 'sawtooth', 0.08, this.engineBus)
        break
      case 'collision':
        tone(135, 38, 0.22, 'sawtooth', 0.28, this.envBus)
        tone(85, 30, 0.18, 'sine', 0.30, this.envBus)
        break
      case 'horn':
        // Authentic dual-tone automotive horn (400 Hz + 500 Hz)
        tone(415, 412, 0.26, 'sawtooth', 0.13, this.envBus)
        tone(520, 517, 0.26, 'sawtooth', 0.11, this.envBus)
        break
      case 'waypoint':
        tone(660, 880, 0.11, 'triangle', 0.22, this.uiBus)
        tone(880, 1175, 0.14, 'sine', 0.18, this.uiBus, 0.06)
        break
      case 'loop':
        ;[523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.26, 'triangle', 0.22, this.uiBus, i * 0.09))
        break
      case 'reset':
        tone(440, 620, 0.12, 'sine', 0.16, this.uiBus)
        break
    }
  }

  startMusic(): void {
    this.startDrivingSynth()
  }

  stopMusic(): void {
    this.stopDrivingSynth()
  }
}
