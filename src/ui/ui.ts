import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import {
  insertScore,
  type PersonalCarSubmission,
  type Quality,
  type SaveData,
  type SaveStore,
} from '../engine/save'
import {
  getRegionById,
  getRegionsByMode,
  getVehicleById,
  getPersonalCarProxyId,
  MODE_CARDS,
  PERSONAL_CAR_PHOTO_SLOTS,
  SURFACES,
  VEHICLES,
  WEATHER_PRESETS,
  type DrivingModeId,
  type TransmissionMode,
  type WeatherId,
} from '../game/catalog'
import { chooseGenerationSlot } from '../engine/hunyuan-client'
import type { Hint, HudSnapshot } from '../game/game'
import { formatClock, stars, type RunState } from '../game/rules'

export type Screen = 'boot' | 'title' | 'modes' | 'garage' | 'hud' | 'pause' | 'settings' | 'leaderboard' | 'results'

export type UiActions = {
  play(): void
  resume(): void
  restart(): void
  finishSession(): void
  quit(): void
  enterGarage(): void
  exitGarage(): void
  selectMode(mode: DrivingModeId): void
  selectRegion(regionId: string): void
  selectSpawn(spawnId: string): void
  selectVehicle(vehicleId: string): void
  setWeather(weather: WeatherId): void
  setTransmission(mode: TransmissionMode): void
  cycleCamera(): void
  toggleHeadlights(): void
  honkHorn(): void
  recoverVehicle(): void
  toggleInstallRegion(regionId: string): void
  submitPersonalCar(sub: Omit<PersonalCarSubmission, 'id' | 'status' | 'createdAt'>, photos: Record<string, File>): Promise<boolean>
  drivePersonalCar(id: string): void
  deletePersonalCar(id: string): void
  checkLocalModelService(): Promise<string>
  generatePersonalModel(id: string, apiKey: string, useEnvKey: boolean, onStatus: (message: string) => void): Promise<string>
  resetAllData(): void
  settings(patch: Partial<SaveData>): void
}

const ICON = {
  wheel:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M4.2 10.2h15.6M12 14.2V21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  camera:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 7Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="13" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  lights:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7a5 5 0 0 0 0 10h2V7H9Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 8h6M14 12h6M14 16h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  reset:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.8M4 4v4.8h4.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  horn:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h4l6-4v12l-6-4H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M18 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5" fill="currentColor"/><rect x="14" y="4" width="5" height="16" rx="1.5" fill="currentColor"/></svg>',
  star:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6Z" fill="currentColor"/></svg>',
}

const GLYPH = {
  keyboard: {
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>',
    hb: '<kbd class="wide">Space</kbd>',
    cam: '<kbd>C</kbd>',
    reset: '<kbd>R</kbd>',
    select: '<kbd>Enter</kbd>',
    back: '<kbd>Esc</kbd>',
  },
  gamepad: {
    stick: '<kbd class="round">L</kbd>',
    rt: '<kbd>RT</kbd>',
    lt: '<kbd>LT</kbd>',
    cam: '<kbd class="round y">Y</kbd>',
    reset: '<kbd class="round x">X</kbd>',
    select: '<kbd class="round a">A</kbd>',
    back: '<kbd class="round b">B</kbd>',
  },
}

/**
 * Full automotive DOM UI layered over the Three.js canvas:
 * Home, Modes/Maps/Offline Packages, 3D Garage + Personal Car Photo Workflow, Driving HUD + Minimap,
 * Pause, Settings, Session Results and Local Drive Records.
 */
export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private readonly stack: Screen[] = []
  private hudCache = new Map<string, string>()
  private hintKey: Hint | null = null
  private navRepeat = 0
  private lastRun?: RunState
  private savedRank = -1
  private lastMethod = ''
  private garageTab: 'vehicles' | 'personal' = 'vehicles'
  private draftPhotos = new Map<string, File>()
  /** Bearer key for the local model service. Never written to save data or IndexedDB. */
  private apiKeyMemory = ''

  constructor(
    private readonly i18n: I18n,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly input: Input,
    private readonly actions: UiActions,
  ) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.root.addEventListener('click', e => this.onClick(e))
    this.root.addEventListener('input', e => this.onInput(e))
    this.root.addEventListener('change', e => this.onChange(e))
    this.root.addEventListener('focusin', e => {
      if ((e.target as HTMLElement).matches('.btn, .seg button, .toggle')) this.audio.play('ui')
    })
    window.addEventListener('keydown', e => this.onKey(e))
    i18n.onChange(() => this.translate())
    this.translate()
    this.refreshSettings()
    this.renderTitleSummary()
  }

  // ─── screens ────────────────────────────────────────────────────────────

  show(screen: Screen): void {
    const leavingGarage = this.screen === 'garage' && screen !== 'garage'
    this.stack.length = 0
    this.setScreen(screen)
    if (leavingGarage) this.actions.exitGarage()
  }

  push(screen: Screen): void {
    this.stack.push(this.screen)
    this.setScreen(screen)
  }

  back(): void {
    const prev = this.stack.pop()
    const leavingGarage = this.screen === 'garage' && prev !== 'garage'
    if (prev) this.setScreen(prev)
    else if (this.screen === 'pause') this.actions.resume()
    else if (this.screen !== 'title') this.setScreen('title')
    if (leavingGarage) this.actions.exitGarage()
  }

  private setScreen(screen: Screen): void {
    this.screen = screen
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-screen]')) {
      const keepHudBehind =
        el.dataset.screen === 'hud' &&
        (screen === 'pause' ||
          screen === 'results' ||
          ((screen === 'settings' || screen === 'modes') && this.stack.includes('pause')))
      const active = el.dataset.screen === screen || keepHudBehind
      el.classList.toggle('is-active', active)
      el.setAttribute('aria-hidden', String(!active))
    }
    this.root.dataset.activeScreen = screen

    if (screen === 'title') this.renderTitleSummary()
    if (screen === 'modes') this.renderModesScreen()
    if (screen === 'garage') {
      this.actions.enterGarage()
      this.renderGarageScreen()
    }
    if (screen === 'pause') this.renderPauseWeather()
    if (screen === 'settings') this.refreshSettings()
    if (screen === 'leaderboard') this.renderLeaderboard()

    requestAnimationFrame(() => {
      const first = this.navItems()[0]
      if (first && this.input.method !== 'touch') first.focus({ preventScroll: true })
      else (document.activeElement as HTMLElement | null)?.blur?.()
    })
  }

  setBootProgress(progress: number): void {
    const bar = this.q<HTMLElement>('.boot-bar i')
    bar.style.transform = `scaleX(${Math.max(0.06, Math.min(1, progress))})`
  }

  // ─── Title Summary ──────────────────────────────────────────────────────

  renderTitleSummary(): void {
    const d = this.save.data
    const reg = getRegionById(d.selectedRegionId)
    const personal = d.personalSubmissions.find(s => s.id === d.selectedPersonalCarId)
    const veh = getVehicleById(personal ? getPersonalCarProxyId(personal.category) : d.selectedVehicleId)
    const w = WEATHER_PRESETS[d.weather]
    this.q('.title-loadout').innerHTML = `
      <span><b>Vehicle</b> ${personal ? `${personal.nickname} (proxy)` : veh.displayName}</span>
      <span><b>Route</b> ${reg.name}</span>
      <span><b>Sky</b> ${w.label}</span>
      <span class="chip-offline">Offline Ready</span>
    `
    const best = d.leaderboard[0]?.score ?? 0
    const el = this.q('.title-best')
    el.classList.toggle('is-hidden', best <= 0)
    el.textContent = this.i18n.t('menu.best', { score: best.toLocaleString('en-US') })
  }

  // ─── Modes & Regions Selector ───────────────────────────────────────────

  renderModesScreen(): void {
    const d = this.save.data
    const modeTabs = this.q('.mode-tabs')
    modeTabs.innerHTML = MODE_CARDS.map(
      m => `
      <button data-nav class="mode-tab ${d.selectedMode === m.id ? 'is-selected' : ''}" data-action="select-mode" data-value="${m.id}">
        <span class="mode-tab-badge">${m.badge}</span>
        <strong>${m.title}</strong>
        <small>${m.subtitle}</small>
      </button>`,
    ).join('')

    const regions = getRegionsByMode(d.selectedMode)
    const list = this.q('.region-list')
    list.innerHTML = regions
      .map(r => {
        const installed = d.installedRegions.includes(r.id)
        const selected = d.selectedRegionId === r.id
        const playable = r.status === 'playable'
        return `
        <div class="region-card ${selected ? 'is-selected' : ''} ${!playable ? 'is-planned' : ''}">
          <div class="region-head">
            <div>
              <h3>${r.name}</h3>
              <p class="region-dist">${r.district}</p>
            </div>
            <span class="status-pill ${playable ? 'is-playable' : 'is-planned'}">${r.qualityLevel}</span>
          </div>
          <p class="region-summary">${r.summary}</p>
          <div class="region-meta">
            <span>${r.lengthKm.toFixed(2)} km</span>
            <span>${r.difficulty}</span>
            <span>v${r.packageVersion} · ${r.packageSizeMb.toFixed(1)} MB</span>
          </div>
          <div class="region-actions">
            ${
              playable
                ? `<button data-nav class="chip-btn ${selected ? 'is-active' : ''}" data-action="select-region" data-value="${r.id}">${selected ? 'Selected Route' : 'Select Route'}</button>
                   <button class="chip-btn chip-subtle ${installed ? 'is-installed' : ''}" data-action="toggle-install" data-value="${r.id}">${installed ? 'Installed Offline' : 'Install Offline'}</button>`
                : `<span class="planned-note">Planned expansion — not yet playable in v1.0</span>`
            }
          </div>
        </div>`
      })
      .join('')

    const activeRegion = getRegionById(d.selectedRegionId)
    const spawnWrap = this.q('.spawn-chips')
    spawnWrap.innerHTML = activeRegion.spawns
      .map(
        sp => `
        <button class="chip-btn ${d.selectedSpawnId === sp.id ? 'is-active' : ''}" data-action="select-spawn" data-value="${sp.id}" title="${sp.description}">
          ${sp.name}
        </button>`,
      )
      .join('')

    const weatherWrap = this.q('.weather-chips')
    weatherWrap.innerHTML = (Object.values(WEATHER_PRESETS) as Array<typeof WEATHER_PRESETS[WeatherId]>)
      .map(
        w => `
        <button class="chip-btn ${d.weather === w.id ? 'is-active' : ''}" data-action="set-weather" data-value="${w.id}">
          ${w.label}
        </button>`,
      )
      .join('')
  }

  // ─── Garage & Personal Car Workflow ─────────────────────────────────────

  renderGarageScreen(): void {
    const d = this.save.data
    for (const b of this.qa<HTMLButtonElement>('.garage-tabs button')) {
      b.setAttribute('aria-pressed', String(b.dataset.tab === this.garageTab))
    }
    this.q('.garage-panel-vehicles').classList.toggle('is-hidden', this.garageTab !== 'vehicles')
    this.q('.garage-panel-personal').classList.toggle('is-hidden', this.garageTab !== 'personal')

    if (this.garageTab === 'vehicles') {
      const container = this.q('.vehicle-cards')
      container.innerHTML = VEHICLES.map(v => {
        const active = d.selectedVehicleId === v.id
        const bar = (pct: number) => `<div class="spec-bar"><i style="width:${Math.min(100, Math.round(pct))}%"></i></div>`
        const fitBadge = (m: DrivingModeId, label: string) =>
          `<span class="fit-pill fit-${v.suitability[m]}">${label}: ${v.suitability[m]}</span>`
        return `
        <article class="veh-card ${active ? 'is-selected' : ''}" data-action="select-vehicle" data-value="${v.id}">
          <div class="veh-head">
            <div>
              <h3>${v.displayName}</h3>
              <small>${v.category} · ${v.mass} kg</small>
            </div>
            <span class="veh-dot" style="background:${v.accentColor}"></span>
          </div>
          <p class="veh-tag">${v.tagline}</p>
          <div class="veh-fits">
            ${fitBadge('location', 'Town')}
            ${fitBadge('hill', 'Hill')}
            ${fitBadge('offroad', 'Off-Road')}
          </div>
          <div class="veh-specs">
            <div><span>Torque</span>${bar((v.peakTorqueNm / 360) * 100)}<b>${v.peakTorqueNm} Nm</b></div>
            <div><span>Top Speed</span>${bar((v.maxSpeedKmh / 155) * 100)}<b>${v.maxSpeedKmh} km/h</b></div>
            <div><span>Off-Road</span>${bar((v.offroadFactor / 1.3) * 100)}<b>${Math.round(v.offroadFactor * 100)}%</b></div>
            <div><span>Clearance</span>${bar((v.groundClearance / 0.3) * 100)}<b>${Math.round(v.groundClearance * 1000)} mm</b></div>
          </div>
          <button data-nav class="chip-btn ${active ? 'is-active' : ''}" data-action="select-vehicle" data-value="${v.id}">
            ${active ? 'Active Vehicle' : 'Select Vehicle'}
          </button>
        </article>`
      }).join('')
    } else {
      this.renderPersonalCarPanel()
    }
  }

  private fillGenerationSlots(): void {
    const select = this.q<HTMLSelectElement>('[name="generationSlot"]')
    const previous = select.value
    const exterior = PERSONAL_CAR_PHOTO_SLOTS.filter(s => ['front', 'rear', 'left', 'right', 'wheels'].includes(s.id))
    select.innerHTML = exterior.map(slot => {
      const file = this.draftPhotos.get(slot.id)
      const label = `${slot.label}${file ? '' : ' (not selected)'}`
      return `<option value="${slot.id}" ${file ? '' : 'disabled'}>${label}</option>`
    }).join('')
    const preferred = this.draftPhotos.has(previous) ? previous : (chooseGenerationSlot(this.draftPhotos.keys()) ?? 'front')
    select.value = preferred
  }

  private async checkLocalService(): Promise<void> {
    const feedback = this.q('.personal-feedback')
    feedback.className = 'personal-feedback'
    feedback.textContent = 'Checking the local Hunyuan3D-2.1 service…'
    const message = await this.actions.checkLocalModelService()
    const ok = message.startsWith('Connected')
    feedback.textContent = message
    feedback.className = ok ? 'personal-feedback is-ok' : 'personal-feedback is-error'
  }

  private async generatePersonal(id: string): Promise<void> {
    const feedback = this.q('.personal-feedback')
    const useEnv = this.q<HTMLInputElement>('[name="useEnvKey"]').checked
    const consent = this.q<HTMLInputElement>('[name="apiConsent"]').checked
    this.apiKeyMemory = this.q<HTMLInputElement>('[name="hunyuanKey"]').value
    if (!consent) {
      feedback.textContent = 'Confirm that this one exterior photo may be sent to your local Hunyuan3D-2.1 service. The other photos stay on this device.'
      feedback.className = 'personal-feedback is-error'
      return
    }
    feedback.className = 'personal-feedback'
    feedback.textContent = 'Starting local generation…'
    const message = await this.actions.generatePersonalModel(id, this.apiKeyMemory, useEnv, text => {
      feedback.textContent = text
    })
    if (message) {
      feedback.textContent = message
      feedback.className = 'personal-feedback is-error'
    } else {
      feedback.textContent = 'Generated model saved on this device. It is an approximation of the exterior only. Physics and the cockpit still use the body category you chose.'
      feedback.className = 'personal-feedback is-ok'
      this.audio.play('waypoint')
    }
    this.renderPersonalCarPanel()
  }

  private renderPersonalCarPanel(): void {
    const requiredSlots = PERSONAL_CAR_PHOTO_SLOTS.filter(s => s.required)
    const attachedReq = requiredSlots.filter(s => this.draftPhotos.has(s.id)).length
    this.q('.personal-checklist-title').textContent = this.i18n.t('personal.checklist', { count: attachedReq })

    this.fillGenerationSlots()

    const slotList = this.q('.photo-slots')
    slotList.innerHTML = PERSONAL_CAR_PHOTO_SLOTS.map(slot => {
      const file = this.draftPhotos.get(slot.id)
      return `
      <div class="photo-slot ${file ? 'is-done' : ''}">
        <div class="photo-slot-info">
          <strong>${slot.label} ${slot.required ? '<em>*</em>' : '<small>(optional)</small>'}</strong>
          <span>${file ? `Photo selected: ${file.name}` : slot.tip}</span>
        </div>
        <div class="photo-slot-actions">
          <label class="slot-upload-btn">
            ${file ? 'Replace' : 'Photo'}
            <input type="file" accept="image/*" data-photo-slot="${slot.id}" hidden />
          </label>
        </div>
      </div>`
    }).join('')

    const subs = this.save.data.personalSubmissions
    const savedEl = this.q('.personal-saved-list')
    if (subs.length === 0) {
      savedEl.innerHTML = `<li class="board-empty">${this.i18n.t('personal.empty')}</li>`
    } else {
      savedEl.innerHTML = subs
        .map(
          s => `
          <li class="sub-item">
            <div>
              <strong class="sub-name"></strong>
              <small>${s.category} · ${s.transmission.toUpperCase()} · ${s.color} · ${s.photosAttached.length}/8 saved · send ${s.generationSlot ?? 'none'}</small>
              <span class="sub-status">${s.status}${s.modelReady ? ' · generated exterior ready' : ' · generate the exterior before driving'}</span>
            </div>
            <div class="sub-actions">
              <button class="chip-btn" data-action="drive-personal" data-value="${s.id}" ${s.modelReady ? '' : 'disabled'} title="${s.modelReady ? 'Drive the generated exterior. Physics and cockpit still use the selected category.' : 'Generate and save this car model before driving it.'}">${s.modelReady ? this.i18n.t('personal.drive.generated') : this.i18n.t('personal.drive.required')}</button>
              <button class="chip-btn" data-action="generate-personal" data-value="${s.id}">${s.modelReady ? this.i18n.t('personal.regenerate') : this.i18n.t('personal.generate')}</button>
              <button class="chip-btn chip-subtle" data-action="delete-submission" data-value="${s.id}">Remove</button>
            </div>
          </li>`,
        )
        .join('')
      savedEl.querySelectorAll('.sub-name').forEach((el, i) => {
        el.textContent = subs[i].nickname
      })
    }
  }

  private async handlePersonalCarSubmit(): Promise<void> {
    const nickname = this.q<HTMLInputElement>('[name="carNickname"]').value.trim()
    const category = this.q<HTMLSelectElement>('[name="carCategory"]').value
    const transmission = this.q<HTMLSelectElement>('[name="carTransmission"]').value as TransmissionMode
    const color = this.q<HTMLInputElement>('[name="carColor"]').value.trim() || 'Silver'
    const consent = this.q<HTMLInputElement>('[name="carConsent"]').checked
    const feedback = this.q('.personal-feedback')

    const reqCount = PERSONAL_CAR_PHOTO_SLOTS.filter(s => s.required && this.draftPhotos.has(s.id)).length
    if (!nickname) {
      feedback.textContent = 'Please enter a vehicle nickname first.'
      feedback.className = 'personal-feedback is-error'
      return
    }
    if (reqCount < 7) {
      feedback.textContent = `Choose real image files for all 7 required reference angles (${reqCount}/7 selected).`
      feedback.className = 'personal-feedback is-error'
      return
    }
    if (!consent) {
      feedback.textContent = 'Please confirm ownership & licence-plate privacy consent.'
      feedback.className = 'personal-feedback is-error'
      return
    }

    feedback.textContent = 'Saving your actual photo files on this device…'
    feedback.className = 'personal-feedback'
    const saved = await this.actions.submitPersonalCar({
      nickname,
      category,
      transmission,
      color,
      photosAttached: [...this.draftPhotos.keys()],
      generationSlot: this.q<HTMLSelectElement>('[name="generationSlot"]').value || chooseGenerationSlot(this.draftPhotos.keys()),
      modelReady: false,
      consentConfirmed: true,
    }, Object.fromEntries(this.draftPhotos))
    if (!saved) {
      feedback.textContent = 'Photos could not be saved on this device. Please try smaller images or another browser.'
      feedback.className = 'personal-feedback is-error'
      return
    }
    this.draftPhotos.clear()
    this.q<HTMLInputElement>('[name="carNickname"]').value = ''
    this.q<HTMLInputElement>('[name="carConsent"]').checked = false
    feedback.textContent = 'Photos are saved on this device. Other angles stay here as references. Use Generate from One Photo only if you want to send the selected exterior shot to your local Hunyuan service.'
    feedback.className = 'personal-feedback is-ok'
    this.audio.play('waypoint')
    this.renderPersonalCarPanel()
  }

  // ─── Driving HUD ────────────────────────────────────────────────────────

  updateHud(snap: HudSnapshot): void {
    const { telemetry: t, run, region, minimap, nextWaypointDist } = snap
    const surf = SURFACES[t.surface]

    this.set('region', region.name)
    this.set('surface', `${surf.label} · ${t.gripPercent}% GRIP`)
    this.set('elev', `${t.elevationM} m`)
    this.set('cp', `${run.waypointsCleared}/${run.waypointsTotal} · LAP ${run.laps} · ${nextWaypointDist}m`)

    this.set('speed', String(t.speedKmh))
    this.set('gear', t.gearLabel)
    this.set('trans', t.transmission === 'auto' ? 'AUTO' : 'MAN')
    this.set('rpmText', `${t.rpm}`)

    const rpmNorm = Math.max(0.04, Math.min(1, (t.rpm - 800) / 5800))
    const rpmFill = this.q<HTMLElement>('.rpm-bar i')
    rpmFill.style.transform = `scaleX(${rpmNorm})`
    rpmFill.classList.toggle('is-redline', t.rpm > 5600)

    this.q('.hud-hb-badge').classList.toggle('is-on', t.handbrake)
    this.q('.hud-btn-lights').classList.toggle('is-on', t.headlights)
    this.q('.hud-surface-pill').dataset.surface = t.surface
    this.q('.touch-shift-wrap').classList.toggle('is-hidden', t.transmission !== 'manual')

    // Update live SVG minimap
    this.renderMinimap(minimap)
  }

  private renderMinimap(m: HudSnapshot['minimap']): void {
    const svg = this.root.querySelector<SVGSVGElement>('.minimap-svg')!
    const w = Math.max(1, m.bounds.maxX - m.bounds.minX)
    const h = Math.max(1, m.bounds.maxZ - m.bounds.minZ)
    const sx = (x: number) => 8 + ((x - m.bounds.minX) / w) * 84
    const sy = (z: number) => 8 + ((z - m.bounds.minZ) / h) * 84

    const pathKey = `${m.points.length}:${m.bounds.minX.toFixed(0)}:${m.bounds.minZ.toFixed(0)}`
    if (this.hudCache.get('minimapPath') !== pathKey) {
      this.hudCache.set('minimapPath', pathKey)
      const pts = m.points.map(p => `${sx(p.x).toFixed(1)},${sy(p.z).toFixed(1)}`).join(' ')
      svg.querySelector<SVGPolygonElement>('.mm-track')!.setAttribute('points', pts)
    }

    const carEl = svg.querySelector<SVGGElement>('.mm-car')!
    const cx = sx(m.car.x)
    const cy = sy(m.car.z)
    // Forward is (-sin(yaw), -cos(yaw)); SVG up is (0, -1) => rotate(-yaw rad)
    const deg = (-m.car.yaw * 180) / Math.PI
    carEl.setAttribute('transform', `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${deg.toFixed(0)})`)

    const wpEl = svg.querySelector<SVGCircleElement>('.mm-target')!
    if (m.target) {
      wpEl.setAttribute('cx', sx(m.target.x).toFixed(1))
      wpEl.setAttribute('cy', sy(m.target.z).toFixed(1))
      wpEl.style.display = ''
    } else {
      wpEl.style.display = 'none'
    }
  }

  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'hurt'): void {
    const el = document.createElement('div')
    el.className = `popup popup-${kind}`
    el.textContent = text
    el.style.left = `${at.x}px`
    el.style.top = `${at.y}px`
    this.q('.popups').append(el)
    el.addEventListener('animationend', () => el.remove())
  }

  hurt(): void {
    const v = this.q('.hurt-vignette')
    v.classList.remove('flash')
    void (v as HTMLElement).offsetWidth
    v.classList.add('flash')
  }

  hint(hint: Hint | null): void {
    this.hintKey = hint
    this.renderHint()
  }

  private renderHint(): void {
    const el = this.q('.hint')
    if (!this.hintKey) {
      el.classList.remove('is-active')
      return
    }
    const method = this.input.method
    const key = `hint.${this.hintKey}.${method}`
    const vars: Record<string, string | number> =
      method === 'gamepad'
        ? { stick: GLYPH.gamepad.stick, rt: GLYPH.gamepad.rt, lt: GLYPH.gamepad.lt, cam: GLYPH.gamepad.cam, reset: GLYPH.gamepad.reset }
        : { keys: GLYPH.keyboard.keys, hb: GLYPH.keyboard.hb, cam: GLYPH.keyboard.cam, reset: GLYPH.keyboard.reset }
    el.querySelector('span')!.innerHTML = this.i18n.t(key, vars)
    el.classList.add('is-active')
  }

  banner(text: string): void {
    const el = this.q('.banner')
    el.textContent = text
    el.classList.remove('show')
    void (el as HTMLElement).offsetWidth
    el.classList.add('show')
  }

  // ─── Pause Quick Weather ────────────────────────────────────────────────

  private renderPauseWeather(): void {
    const d = this.save.data
    this.q('.pause-weather').innerHTML = (Object.values(WEATHER_PRESETS) as Array<typeof WEATHER_PRESETS[WeatherId]>)
      .map(
        w => `
        <button class="chip-btn ${d.weather === w.id ? 'is-active' : ''}" data-action="set-weather" data-value="${w.id}">
          ${w.label}
        </button>`,
      )
      .join('')
  }

  // ─── Results & Local Drive Records ──────────────────────────────────────

  showResults(run: RunState): void {
    this.lastRun = run
    this.savedRank = -1
    const n = stars(run)
    for (const [i, s] of this.qa('.results-stars .star').entries()) {
      s.classList.toggle('is-on', i < n)
      ;(s as HTMLElement).style.animationDelay = `${0.25 + i * 0.2}s`
    }
    const km = (run.distanceM / 1000).toFixed(2)
    this.q('.r-distance').textContent = `${km} km`
    this.q('.r-time').textContent = formatClock(run.elapsed)
    this.q('.r-top-speed').textContent = `${Math.round(run.topSpeedKmh)} km/h`
    this.q('.r-loops').textContent = `${run.laps} (${run.waypointsCleared}/${run.waypointsTotal} CP)`
    this.q('.r-collisions').textContent = String(run.collisions)
    const displayScore = run.score > 0 ? run.score : Math.round(run.distanceM * 0.5)
    this.q('.r-total').textContent = displayScore.toLocaleString('en-US')

    const best = this.save.data.leaderboard[0]?.score ?? 0
    this.q('.results-best').classList.toggle('is-active', !run.unranked && displayScore > best && displayScore > 0)
    const form = this.q('.results-save')
    form.classList.toggle('is-hidden', run.unranked || displayScore <= 0)
    form.classList.remove('is-saved')
    this.q<HTMLInputElement>('.results-name').value = this.save.data.playerName
    this.q('.results-rank').textContent = ''
    this.show('results')
  }

  private saveScore(): void {
    if (!this.lastRun || this.lastRun.unranked || this.savedRank >= 0) return
    const displayScore = this.lastRun.score > 0 ? this.lastRun.score : Math.round(this.lastRun.distanceM * 0.5)
    const name = this.q<HTMLInputElement>('.results-name').value.trim().slice(0, 16) || this.save.data.playerName
    const entry = {
      name,
      score: displayScore,
      seconds: Math.round(this.lastRun.elapsed),
      regionId: this.lastRun.regionId,
      vehicleId: this.lastRun.vehicleId,
      at: Date.now(),
    }
    const { board, rank } = insertScore(this.save.data.leaderboard, entry)
    this.save.update({ leaderboard: board, playerName: name })
    this.savedRank = rank
    this.q('.results-save').classList.add('is-saved')
    this.q('.results-rank').textContent = rank >= 0 ? this.i18n.t('results.rank', { rank: rank + 1 }) : ''
    this.audio.play('ui')
  }

  private renderLeaderboard(): void {
    const list = this.q('.board')
    const board = this.save.data.leaderboard
    if (board.length === 0) {
      list.innerHTML = `<li class="board-empty">${this.i18n.t('leaderboard.empty')}</li>`
      return
    }
    list.innerHTML = board
      .map((e, i) => {
        const reg = getRegionById(e.regionId).name.split(' ')[0]
        const veh = getVehicleById(e.vehicleId).displayName.split(' ')[0]
        return `<li class="${i === this.savedRank ? 'is-me' : ''}">
          <b>${i + 1}</b>
          <span class="board-name"></span>
          <small class="board-meta">${reg} · ${veh}</small>
          <span>${formatClock(e.seconds)}</span>
          <em>${e.score.toLocaleString('en-US')}</em>
        </li>`
      })
      .join('')
    list.querySelectorAll('.board-name').forEach((el, i) => {
      el.textContent = board[i].name
    })
  }

  // ─── Settings ───────────────────────────────────────────────────────────

  refreshSettings(): void {
    const d = this.save.data
    this.q<HTMLInputElement>('[name="masterVolume"]').value = String(d.masterVolume)
    this.q<HTMLInputElement>('[name="engineVolume"]').value = String(d.engineVolume)
    this.q<HTMLInputElement>('[name="environmentVolume"]').value = String(d.environmentVolume)
    this.q<HTMLInputElement>('[name="uiVolume"]').value = String(d.uiVolume)
    this.q<HTMLInputElement>('[name="steeringSensitivity"]').value = String(d.steeringSensitivity)
    this.q<HTMLInputElement>('[name="sensitivity"]').value = String(d.sensitivity)

    for (const t of this.qa<HTMLButtonElement>('.toggle')) {
      const on = d[t.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'] === true
      t.setAttribute('aria-pressed', String(on))
      t.querySelector('span')!.setAttribute('data-i18n', on ? 'settings.on' : 'settings.off')
    }
    for (const b of this.qa<HTMLButtonElement>('.seg button')) {
      const key = b.parentElement!.dataset.setting as 'quality' | 'transmission' | 'weather'
      const current = d[key]
      b.setAttribute('aria-pressed', String(b.dataset.value === current))
    }
    for (const r of this.qa<HTMLInputElement>('input[type="range"]')) {
      r.style.setProperty('--fill', `${((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100}%`)
    }
    this.q('.storage-summary').textContent = `Offline Storage Active · ${d.installedRegions.length} region packages installed · ${d.totalDistanceKm.toFixed(1)} km total driven · ${d.personalSubmissions.length} saved car requests`
    this.translate()
  }

  // ─── Events ─────────────────────────────────────────────────────────────

  private onClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], [data-tab], .toggle, .seg button')
    if (!target) return
    this.audio.unlock()

    if (target.dataset.tab) {
      this.garageTab = target.dataset.tab as 'vehicles' | 'personal'
      this.audio.play('ui')
      this.renderGarageScreen()
      return
    }
    if (target.matches('.toggle')) {
      const key = target.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'
      this.actions.settings({ [key]: !this.save.data[key] })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    if (target.matches('.seg button')) {
      const key = target.parentElement!.dataset.setting
      const val = target.dataset.value!
      if (key === 'quality') this.actions.settings({ quality: val as Quality })
      if (key === 'transmission') this.actions.setTransmission(val as TransmissionMode)
      if (key === 'weather') this.actions.setWeather(val as WeatherId)
      this.refreshSettings()
      this.audio.play('ui')
      return
    }

    const action = target.dataset.action
    const value = target.dataset.value ?? ''
    switch (action) {
      case 'play': this.actions.play(); break
      case 'modes': this.push('modes'); break
      case 'garage': this.push('garage'); break
      case 'resume': this.actions.resume(); break
      case 'restart': this.actions.restart(); break
      case 'finish': this.actions.finishSession(); break
      case 'quit': this.actions.quit(); break
      case 'settings': this.push('settings'); break
      case 'leaderboard': this.push('leaderboard'); break
      case 'back': this.back(); break
      case 'save-score': this.saveScore(); break
      case 'pause': window.dispatchEvent(new CustomEvent('game:pause')); break
      case 'hud-camera': this.actions.cycleCamera(); break
      case 'hud-lights': this.actions.toggleHeadlights(); break
      case 'hud-reset': this.actions.recoverVehicle(); break
      case 'hud-horn': this.actions.honkHorn(); break
      case 'hud-trans': {
        const next: TransmissionMode = this.save.data.transmission === 'auto' ? 'manual' : 'auto'
        this.actions.setTransmission(next)
        this.audio.play('ui')
        this.banner(`Transmission: ${next === 'auto' ? 'Automatic' : 'Manual (Q / E)'}`)
        break
      }
      case 'select-mode':
        this.actions.selectMode(value as DrivingModeId)
        this.renderModesScreen()
        this.audio.play('ui')
        break
      case 'select-region':
        this.actions.selectRegion(value)
        this.renderModesScreen()
        this.audio.play('ui')
        break
      case 'select-spawn':
        this.actions.selectSpawn(value)
        this.renderModesScreen()
        this.audio.play('ui')
        break
      case 'toggle-install':
        this.actions.toggleInstallRegion(value)
        this.renderModesScreen()
        this.audio.play('ui')
        break
      case 'set-weather':
        this.actions.setWeather(value as WeatherId)
        if (this.screen === 'modes') this.renderModesScreen()
        if (this.screen === 'pause') this.renderPauseWeather()
        this.audio.play('ui')
        break
      case 'select-vehicle':
        this.actions.selectVehicle(value)
        this.renderGarageScreen()
        this.audio.play('ui')
        break
      case 'drive-personal':
        this.actions.drivePersonalCar(value)
        break
      case 'submit-personal':
        void this.handlePersonalCarSubmit()
        break
      case 'check-hunyuan':
        void this.checkLocalService()
        break
      case 'generate-personal':
        void this.generatePersonal(value)
        break
      case 'delete-submission':
        this.actions.deletePersonalCar(value)
        this.audio.play('ui')
        this.renderPersonalCarPanel()
        break
      case 'reset-data':
        this.actions.resetAllData()
        this.refreshSettings()
        this.audio.play('reset')
        break
    }
  }

  private onInput(e: Event): void {
    const el = e.target as HTMLInputElement
    if (el.name === 'hunyuanKey') {
      this.apiKeyMemory = el.value
      return
    }
    if (el.type !== 'range') return
    el.style.setProperty('--fill', `${((Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100}%`)
    this.actions.settings({ [el.name]: Number(el.value) } as Partial<SaveData>)
  }

  private onChange(e: Event): void {
    const el = e.target as HTMLInputElement
    const slot = el.dataset.photoSlot
    if (!slot || !el.files || el.files.length === 0) return
    const file = el.files[0]
    if (!file.type.startsWith('image/')) {
      this.banner('Please select an image file.')
      return
    }
    if (file.size > 12 * 1024 * 1024) {
      this.banner('Each reference photo must be 12 MB or smaller.')
      return
    }
    this.draftPhotos.set(slot, file)
    this.audio.play('ui')
    this.renderPersonalCarPanel()
  }

  private onKey(e: KeyboardEvent): void {
    if (this.screen === 'hud' || this.screen === 'boot') return
    const typing = (e.target as HTMLElement).matches?.('input, textarea, select')
    if ((e.code === 'Escape' || (e.code === 'Backspace' && !typing)) && this.screen !== 'title') {
      if (this.screen !== 'pause' && this.screen !== 'results') {
        e.preventDefault()
        this.input.consume('pause')
        this.back()
      }
      return
    }
    if (!typing && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
      e.preventDefault()
      this.moveFocus(e.code === 'ArrowDown' ? 1 : -1)
    }
  }

  frame(frameSeconds: number): void {
    if (this.input.method !== this.lastMethod) {
      this.lastMethod = this.input.method
      this.renderPrompts()
      this.renderHint()
    }
    if (this.screen === 'hud' || this.screen === 'boot') return
    if (this.input.method !== 'gamepad') {
      this.input.consume('confirm')
      this.input.consume('back')
      return
    }
    const y = this.input.move.y
    const x = this.input.move.x
    this.navRepeat = Math.max(0, this.navRepeat - frameSeconds)
    const active = document.activeElement as HTMLElement | null
    if (Math.abs(y) > 0.6 && this.navRepeat <= 0) {
      this.moveFocus(y < 0 ? 1 : -1)
      this.navRepeat = 0.22
    } else if (Math.abs(x) > 0.6 && this.navRepeat <= 0 && active?.matches('input[type="range"]')) {
      const r = active as HTMLInputElement
      r.value = String(Number(r.value) + Math.sign(x) * Number(r.step || 0.1))
      r.dispatchEvent(new Event('input', { bubbles: true }))
      this.navRepeat = 0.12
    } else if (Math.abs(x) > 0.6 && this.navRepeat <= 0 && active?.parentElement?.matches('.seg')) {
      const sib = (Math.sign(x) > 0 ? active.nextElementSibling : active.previousElementSibling) as HTMLElement | null
      sib?.focus()
      this.navRepeat = 0.22
    } else if (Math.abs(y) < 0.3 && Math.abs(x) < 0.3) {
      this.navRepeat = 0
    }
    if (this.input.consume('confirm')) (document.activeElement as HTMLElement | null)?.click()
    if (this.input.consume('back') && this.screen !== 'title') this.back()
  }

  private navItems(): HTMLElement[] {
    const screen = this.q(`[data-screen="${this.screen}"]`)
    return [...screen.querySelectorAll<HTMLElement>('[data-nav]')].filter(el => el.offsetParent !== null && !el.closest('.is-hidden'))
  }

  private moveFocus(dir: 1 | -1): void {
    const items = this.navItems()
    if (items.length === 0) return
    const rows: HTMLElement[][] = []
    for (const el of items) {
      const seg = el.parentElement?.matches('.seg') ? el.parentElement : null
      const last = rows[rows.length - 1]
      if (seg && last && last[0].parentElement === seg) last.push(el)
      else rows.push([el])
    }
    const current = rows.findIndex(r => r.includes(document.activeElement as HTMLElement))
    const next = rows[(current + dir + rows.length) % rows.length]
    ;(next.find(el => el.getAttribute('aria-pressed') === 'true') ?? next[0]).focus()
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private translate(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = this.i18n.t(el.dataset.i18n!)
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n-label]')) el.setAttribute('aria-label', this.i18n.t(el.dataset.i18nLabel!))
    for (const el of this.root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) el.placeholder = this.i18n.t(el.dataset.i18nPlaceholder!)
    this.renderPrompts()
    this.renderHint()
    if (this.screen === 'title') this.renderTitleSummary()
    if (this.screen === 'leaderboard') this.renderLeaderboard()
    this.hudCache.clear()
    document.title = this.i18n.t('game.title')
  }

  renderPrompts(): void {
    const g = this.input.method === 'gamepad' ? GLYPH.gamepad : GLYPH.keyboard
    const html = this.input.method === 'touch' ? '' : `<span>${g.select} ${this.i18n.t('prompt.select')}</span><span>${g.back} ${this.i18n.t('prompt.back')}</span>`
    for (const el of this.qa('.prompts')) el.innerHTML = html
  }

  private set(slot: string, html: string): boolean {
    if (this.hudCache.get(slot) === html) return false
    this.hudCache.set(slot, html)
    this.q(`[data-slot="${slot}"]`).innerHTML = html
    return true
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!
  }

  private qa<T extends HTMLElement = HTMLElement>(sel: string): T[] {
    return [...this.root.querySelectorAll<T>(sel)]
  }

  private template(): string {
    const range = (name: string, label: string, min: number, max: number, step: number) =>
      `<label class="row"><span data-i18n="${label}"></span><input data-nav type="range" name="${name}" min="${min}" max="${max}" step="${step}"></label>`
    const toggle = (setting: string, label: string) =>
      `<div class="row"><span data-i18n="${label}"></span><button data-nav class="toggle" data-setting="${setting}" aria-pressed="false"><i></i><span></span></button></div>`
    return /* html */ `
<section class="screen screen-boot is-active" data-screen="boot">
  <div class="boot-badge">${ICON.wheel}</div>
  <div class="boot-logo" data-i18n="game.title"></div>
  <div class="boot-bar"><i></i></div>
  <div class="boot-label" data-i18n="boot.loading"></div>
</section>

<section class="screen screen-title" data-screen="title">
  <div class="title-vignette"></div>
  <div class="title-best is-hidden"></div>
  <div class="title-block">
    <div class="logo">
      <span class="logo-mark">${ICON.wheel}</span>
      <div>
        <span class="logo-eyebrow">TAMIL NADU PILOT · v1.0</span>
        <h1 class="logo-text" data-i18n="game.title"></h1>
      </div>
    </div>
    <p class="tagline" data-i18n="game.tagline"></p>
    <div class="title-loadout"></div>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="play"><span data-i18n="menu.play"></span></button>
      <button data-nav class="btn" data-action="modes"><span data-i18n="menu.modes"></span></button>
      <button data-nav class="btn" data-action="garage"><span data-i18n="menu.garage"></span></button>
      <button data-nav class="btn" data-action="settings"><span data-i18n="menu.settings"></span></button>
      <button data-nav class="btn btn-ghost" data-action="leaderboard"><span data-i18n="menu.leaderboard"></span></button>
    </nav>
  </div>
  <footer class="bottom-bar">
    <div class="prompts"></div>
    <small class="safety-note" data-i18n="game.disclaimer"></small>
  </footer>
</section>

<section class="screen screen-modes screen-modal" data-screen="modes">
  <div class="modal modal-xl">
    <h2 class="modal-title" data-i18n="modes.title"></h2>
    <div class="mode-tabs"></div>
    <div class="region-list"></div>
    <div class="modes-footer-grid">
      <div class="modes-group">
        <span class="group-label" data-i18n="modes.spawns"></span>
        <div class="spawn-chips"></div>
      </div>
      <div class="modes-group">
        <span class="group-label" data-i18n="modes.weather"></span>
        <div class="weather-chips"></div>
      </div>
    </div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-primary" data-action="play"><span data-i18n="menu.launch"></span></button>
      <button data-nav class="btn" data-action="back"><span data-i18n="menu.back"></span></button>
    </nav>
  </div>
</section>

<section class="screen screen-garage" data-screen="garage">
  <div class="garage-drawer">
    <div class="garage-top">
      <h2 class="garage-title" data-i18n="garage.title"></h2>
      <div class="garage-tabs">
        <button data-tab="vehicles" aria-pressed="true" data-i18n="garage.tab.vehicles"></button>
        <button data-tab="personal" aria-pressed="false" data-i18n="garage.tab.personal"></button>
      </div>
    </div>

    <div class="garage-panel-vehicles">
      <div class="vehicle-cards"></div>
    </div>

    <div class="garage-panel-personal is-hidden">
      <div class="personal-notice" data-i18n="personal.notice"></div>
      <div class="personal-form">
        <label class="field">
          <span data-i18n="personal.nickname"></span>
          <input type="text" name="carNickname" maxlength="32" data-i18n-placeholder="personal.nicknamePlaceholder" />
        </label>
        <div class="field-row">
          <label class="field">
            <span data-i18n="personal.category"></span>
            <select name="carCategory">
              <option value="Hatchback">Hatchback</option>
              <option value="Sedan">Sedan</option>
              <option value="SUV / Crossover">SUV / Crossover</option>
              <option value="4x4 Off-Roader">4x4 Off-Roader</option>
            </select>
          </label>
          <label class="field">
            <span data-i18n="personal.transmission"></span>
            <select name="carTransmission">
              <option value="auto">Automatic</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <label class="field">
            <span data-i18n="personal.color"></span>
            <input type="text" name="carColor" maxlength="20" value="Pearl Silver" />
          </label>
        </div>
        <div class="personal-checklist-title"></div>
        <div class="photo-slots"></div>
        <label class="consent-row">
          <input type="checkbox" name="carConsent" />
          <span data-i18n="personal.consent"></span>
        </label>
        <div class="personal-api">
          <p class="personal-limit" data-i18n="personal.api.limits"></p>
          <label class="field">
            <span data-i18n="personal.api.photo"></span>
            <select name="generationSlot"></select>
          </label>
          <label class="field">
            <span data-i18n="personal.api.key"></span>
            <input type="password" name="hunyuanKey" autocomplete="off" spellcheck="false" />
          </label>
          <p class="personal-key-note" data-i18n="personal.api.keyNote"></p>
          <label class="consent-row">
            <input type="checkbox" name="useEnvKey" />
            <span data-i18n="personal.api.useEnv"></span>
          </label>
          <label class="consent-row">
            <input type="checkbox" name="apiConsent" />
            <span data-i18n="personal.api.consent"></span>
          </label>
          <button type="button" class="btn btn-small" data-action="check-hunyuan"><span data-i18n="personal.api.check"></span></button>
        </div>
        <div class="personal-feedback"></div>
        <button type="button" class="btn btn-primary btn-small" data-action="submit-personal"><span data-i18n="personal.submit"></span></button>
      </div>
      <h4 class="personal-saved-heading" data-i18n="personal.savedTitle"></h4>
      <ul class="personal-saved-list"></ul>
    </div>

    <div class="garage-actions">
      <button data-nav class="btn btn-primary btn-small" data-action="play"><span data-i18n="menu.launch"></span></button>
      <button data-nav class="btn btn-small" data-action="back"><span data-i18n="menu.back"></span></button>
    </div>
  </div>
  <div class="garage-orbit-hint" data-i18n="garage.dragHint"></div>
</section>

<section class="screen screen-hud" data-screen="hud">
  <div class="hurt-vignette"></div>
  <div class="popups"></div>

  <div class="hud-top-left">
    <div class="hud-route-badge">
      <strong data-slot="region"></strong>
      <div class="hud-route-sub">
        <span class="hud-surface-pill" data-surface="asphalt" data-slot="surface"></span>
        <span class="hud-elev-pill" data-slot="elev"></span>
      </div>
      <div class="hud-cp-line" data-slot="cp"></div>
    </div>
  </div>

  <div class="hud-top-center">
    <div class="hud-minimap" aria-hidden="true">
      <svg class="minimap-svg" viewBox="0 0 100 100">
        <polygon class="mm-track" points="" />
        <circle class="mm-target" cx="50" cy="50" r="4.5" />
        <g class="mm-car" transform="translate(50 50)">
          <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" />
        </g>
      </svg>
    </div>
  </div>

  <div class="hud-top-right">
    <div class="hud-quick">
      <button class="hud-icon-btn" data-action="hud-camera" title="Cycle Camera (C)">${ICON.camera}<span>CAM</span></button>
      <button class="hud-icon-btn hud-btn-lights" data-action="hud-lights" title="Headlights (L)">${ICON.lights}<span>LGT</span></button>
      <button class="hud-icon-btn" data-action="hud-reset" title="Recover to Road (R)">${ICON.reset}<span>RST</span></button>
      <button class="hud-icon-btn hud-btn-horn" data-action="hud-horn" title="Horn (H)">${ICON.horn}<span>HRN</span></button>
      <button class="hud-pause" data-action="pause" data-i18n-label="touch.pause">${ICON.pause}</button>
    </div>
  </div>

  <div class="hud-cluster">
    <div class="cluster-top">
      <div class="speed-box">
        <b data-slot="speed">0</b>
        <span data-i18n="hud.kmh"></span>
      </div>
      <div class="gear-box">
        <button class="trans-pill" data-action="hud-trans" title="Toggle Auto / Manual" data-slot="trans">AUTO</button>
        <strong class="gear-num" data-slot="gear">1</strong>
        <span class="hud-hb-badge" data-i18n="hud.park">HB</span>
      </div>
    </div>
    <div class="rpm-row">
      <div class="rpm-bar"><i></i></div>
      <small><em data-slot="rpmText">900</em> RPM</small>
    </div>
  </div>

  <div class="banner"></div>
  <div class="hint"><span></span></div>

  <div class="touch">
    <div class="touch-stick"><i></i></div>
    <div class="touch-shift-wrap is-hidden">
      <button class="touch-shift" data-touch="shiftDown">-</button>
      <button class="touch-shift" data-touch="shiftUp">+</button>
    </div>
    <button class="touch-btn touch-hb" data-touch="handbrake"><span data-i18n="touch.hb"></span></button>
    <button class="touch-btn touch-brake" data-touch="brake"><span data-i18n="touch.brake"></span></button>
    <button class="touch-btn touch-gas" data-touch="gas"><span data-i18n="touch.gas"></span></button>
  </div>
</section>

<section class="screen screen-pause screen-modal" data-screen="pause">
  <div class="modal">
    <h2 class="modal-title" data-i18n="pause.title"></h2>
    <div class="pause-weather"></div>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="resume"><span data-i18n="menu.continue"></span></button>
      <button data-nav class="btn" data-action="restart"><span data-i18n="menu.restart"></span></button>
      <button data-nav class="btn" data-action="garage"><span data-i18n="menu.garage"></span></button>
      <button data-nav class="btn" data-action="modes"><span data-i18n="menu.modes"></span></button>
      <button data-nav class="btn" data-action="settings"><span data-i18n="menu.settings"></span></button>
      <button data-nav class="btn" data-action="finish"><span data-i18n="menu.finish"></span></button>
      <button data-nav class="btn btn-ghost" data-action="quit"><span data-i18n="menu.quit"></span></button>
    </nav>
  </div>
</section>

<section class="screen screen-settings screen-modal" data-screen="settings">
  <div class="modal modal-wide">
    <h2 class="modal-title" data-i18n="settings.title"></h2>
    <div class="settings-grid">
      <fieldset><legend data-i18n="settings.audio"></legend>
        ${range('masterVolume', 'settings.master', 0, 1, 0.05)}
        ${range('engineVolume', 'settings.engine', 0, 1, 0.05)}
        ${range('environmentVolume', 'settings.environment', 0, 1, 0.05)}
        ${range('uiVolume', 'settings.ui', 0, 1, 0.05)}
        ${toggle('muted', 'settings.mute')}
      </fieldset>
      <fieldset><legend data-i18n="settings.controls"></legend>
        <div class="row"><span data-i18n="settings.transmission"></span><div class="seg" data-setting="transmission">
          <button data-nav data-value="auto">Auto</button><button data-nav data-value="manual">Manual</button>
        </div></div>
        ${range('steeringSensitivity', 'settings.steering', 0.4, 2.0, 0.1)}
        ${range('sensitivity', 'settings.sensitivity', 0.2, 3.0, 0.1)}
        ${toggle('invertY', 'settings.invertY')}
      </fieldset>
      <fieldset><legend data-i18n="settings.display"></legend>
        <div class="row"><span data-i18n="settings.quality"></span><div class="seg" data-setting="quality">
          <button data-nav data-value="low" data-i18n="settings.quality.low"></button><button data-nav data-value="medium" data-i18n="settings.quality.medium"></button><button data-nav data-value="high" data-i18n="settings.quality.high"></button>
        </div></div>
        <div class="row"><span data-i18n="modes.weather"></span><div class="seg" data-setting="weather">
          <button data-nav data-value="morning">Morn</button><button data-nav data-value="afternoon">Gold</button><button data-nav data-value="dusk">Dusk</button><button data-nav data-value="rain">Rain</button>
        </div></div>
        ${toggle('reducedMotion', 'settings.reducedMotion')}
      </fieldset>
      <fieldset><legend data-i18n="settings.storage"></legend>
        <p class="storage-summary"></p>
        <button data-nav class="chip-btn chip-danger" data-action="reset-data" data-i18n="settings.resetData"></button>
      </fieldset>
    </div>
    <nav class="menu menu-row"><button data-nav class="btn" data-action="back"><span data-i18n="menu.back"></span></button></nav>
  </div>
</section>

<section class="screen screen-leaderboard screen-modal" data-screen="leaderboard">
  <div class="modal modal-wide">
    <h2 class="modal-title" data-i18n="leaderboard.title"></h2>
    <div class="board-head"><b>#</b><span>Driver</span><span>Route · Car</span><span data-i18n="leaderboard.time"></span><em data-i18n="leaderboard.score"></em></div>
    <ol class="board"></ol>
    <nav class="menu menu-row"><button data-nav class="btn" data-action="back"><span data-i18n="menu.back"></span></button></nav>
  </div>
</section>

<section class="screen screen-results screen-modal" data-screen="results">
  <div class="modal modal-results">
    <div class="results-stars">${`<span class="star">${ICON.star}</span>`.repeat(3)}</div>
    <h2 class="results-title modal-title" data-i18n="results.title"></h2>
    <div class="results-best" data-i18n="results.newBest"></div>
    <dl class="results-table">
      <div><dt data-i18n="results.distance"></dt><dd class="r-distance"></dd></div>
      <div><dt data-i18n="results.time"></dt><dd class="r-time"></dd></div>
      <div><dt data-i18n="results.topSpeed"></dt><dd class="r-top-speed"></dd></div>
      <div><dt data-i18n="results.loops"></dt><dd class="r-loops"></dd></div>
      <div><dt data-i18n="results.collisions"></dt><dd class="r-collisions"></dd></div>
      <div class="r-total-row"><dt data-i18n="results.total"></dt><dd class="r-total"></dd></div>
    </dl>
    <div class="results-save">
      <input data-nav class="results-name" type="text" maxlength="16" autocomplete="off" spellcheck="false" data-i18n-placeholder="results.name">
      <button data-nav class="btn btn-small" data-action="save-score"><span data-i18n="results.save"></span></button>
      <span class="results-saved" data-i18n="results.saved"></span>
      <span class="results-rank"></span>
    </div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-primary" data-action="restart"><span data-i18n="results.retry"></span></button>
      <button data-nav class="btn" data-action="quit"><span data-i18n="results.home"></span></button>
    </nav>
  </div>
</section>`
  }
}
